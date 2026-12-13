// Receives payment events from Paddle and switches Premium on or off.
// Deploy with JWT verification OFF (Paddle cannot log in): see SETUP.md.
// Secrets needed: PADDLE_WEBHOOK_SECRET (SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are provided automatically).
import { createClient } from "npm:@supabase/supabase-js@2";

const WEBHOOK_SECRET = Deno.env.get("PADDLE_WEBHOOK_SECRET") ?? "";
const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
  auth: { persistSession: false },
});
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function sameText(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

// Paddle-Signature: ts=1671552777;h1=<hex HMAC-SHA256 of "ts:rawBody">
export async function verifyPaddleSignature(raw: string, header: string | null, secret: string): Promise<boolean> {
  if (!header || !secret) return false;
  const parts: Record<string, string[]> = {};
  for (const p of header.split(";")) {
    const i = p.indexOf("=");
    if (i > 0) (parts[p.slice(0, i).trim()] ??= []).push(p.slice(i + 1).trim());
  }
  const ts = parts.ts?.[0];
  const signatures = parts.h1 ?? [];
  if (!ts || !signatures.length) return false;
  if (Math.abs(Date.now() / 1000 - Number(ts)) > 300) return false; // older than 5 minutes: refuse
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${ts}:${raw}`));
  const hex = [...new Uint8Array(mac)].map((b) => b.toString(16).padStart(2, "0")).join("");
  return signatures.some((s) => sameText(hex, s));
}

Deno.serve(async (req) => {
  if (req.method !== "POST") return new Response("Method not allowed", { status: 405 });
  const raw = await req.text();
  if (!(await verifyPaddleSignature(raw, req.headers.get("paddle-signature"), WEBHOOK_SECRET))) {
    return new Response("Invalid signature", { status: 401 });
  }

  let event: any;
  try { event = JSON.parse(raw); } catch { return new Response("Bad JSON", { status: 400 }); }

  const type: string = event?.event_type ?? "";
  if (!type.startsWith("subscription.")) return new Response("Ignored", { status: 200 });

  const s = event.data ?? {};
  const userId: string | undefined = s.custom_data?.user_id;
  if (!userId || !UUID.test(userId)) {
    console.warn("Subscription without a valid user_id", s.id);
    return new Response("No user", { status: 200 }); // 200 so Paddle does not keep retrying
  }

  const occurredAt: string = event.occurred_at ?? new Date().toISOString();

  // Ignore events that arrive out of order (an older event after a newer one).
  const { data: existing } = await admin.from("subscriptions")
    .select("last_event_at, paddle_subscription_id, status").eq("user_id", userId).maybeSingle();
  if (existing?.last_event_at && new Date(existing.last_event_at) > new Date(occurredAt)) {
    return new Response("Stale event", { status: 200 });
  }

  // A subscription that already belongs to another account is never moved.
  if (s.id) {
    const { data: owner } = await admin.from("subscriptions").select("user_id").eq("paddle_subscription_id", s.id).maybeSingle();
    if (owner && owner.user_id !== userId) {
      console.warn("Subscription belongs to another account; ignored", s.id);
      return new Response("Ignored", { status: 200 });
    }
  }

  // A second, inactive subscription (for example one someone else bought and cancelled for this account)
  // must never switch off this person's active Premium.
  const ACTIVE = ["active", "trialing", "past_due"];
  if (existing?.paddle_subscription_id && existing.paddle_subscription_id !== s.id &&
      ACTIVE.includes(existing.status) && !ACTIVE.includes(s.status)) {
    console.warn("Inactive event for a different subscription; Premium kept", s.id);
    return new Response("Ignored", { status: 200 });
  }

  const interval = s.items?.[0]?.price?.billing_cycle?.interval;
  const row = {
    user_id: userId,
    paddle_subscription_id: s.id ?? null,
    paddle_customer_id: s.customer_id ?? null,
    status: s.status ?? "canceled",
    plan: interval === "year" ? "yearly" : "monthly",
    current_period_end: s.current_billing_period?.ends_at ?? null,
    cancel_at: s.scheduled_change?.action === "cancel" ? s.scheduled_change.effective_at : null,
    last_event_at: occurredAt,
    updated_at: new Date().toISOString(),
  };

  const { error } = await admin.from("subscriptions").upsert(row, { onConflict: "user_id" });
  if (error?.code === "23503") { // that account no longer exists (deleted): nothing to switch on
    console.warn("Subscription for an unknown account; ignored", s.id);
    return new Response("No user", { status: 200 }); // 200 so Paddle does not keep retrying
  }
  if (error) {
    console.error("Could not save subscription", error);
    return new Response("Database error", { status: 500 }); // Paddle will retry
  }
  return new Response("OK", { status: 200 });
});
