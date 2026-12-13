// Receives payment events from Paddle and switches Premium on or off.
// Deploy with JWT verification OFF (Paddle cannot log in): see SETUP.md.
// Secrets needed: PADDLE_WEBHOOK_SECRET (SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are provided automatically).
// Tests: deno test supabase/functions/paddle-webhook/
import { createClient } from "npm:@supabase/supabase-js@2";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ACTIVE = ["active", "trialing", "past_due"];

export type SubscriptionRow = {
  user_id: string;
  paddle_subscription_id: string | null;
  paddle_customer_id: string | null;
  status: string;
  plan: string;
  current_period_end: string | null;
  cancel_at: string | null;
  last_event_at: string;
  updated_at: string;
};

// The three database steps the webhook needs (the real one uses Supabase; tests use a fake).
export type SaveResult = "ok" | "no-user" | "error";

export interface Store {
  byUser(userId: string): Promise<{ last_event_at: string | null; paddle_subscription_id: string | null; status: string } | null>;
  ownerOf(subscriptionId: string): Promise<string | null>;
  // "ok", "no-user" (that account no longer exists) or "error"
  save(row: SubscriptionRow): Promise<SaveResult>;
}

export function supabaseStore(): Store {
  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false },
  });
  return {
    async byUser(userId) {
      const { data, error } = await admin.from("subscriptions")
        .select("last_event_at, paddle_subscription_id, status").eq("user_id", userId).maybeSingle();
      if (error) throw error;
      return data;
    },
    async ownerOf(subscriptionId) {
      const { data, error } = await admin.from("subscriptions").select("user_id").eq("paddle_subscription_id", subscriptionId).maybeSingle();
      if (error) throw error;
      return data?.user_id ?? null;
    },
    async save(row) {
      const { error } = await admin.from("subscriptions").upsert(row, { onConflict: "user_id" });
      if (error?.code === "23503") return "no-user"; // that account was deleted
      if (error) console.error("Could not save subscription", error);
      return error ? "error" : "ok";
    },
  };
}

function sameText(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

export async function hmacHex(secret: string, text: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(text));
  return [...new Uint8Array(mac)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

// Paddle-Signature: ts=1671552777;h1=<hex HMAC-SHA256 of "ts:rawBody">
export async function verifyPaddleSignature(raw: string, header: string | null, secret: string, now = Date.now()): Promise<boolean> {
  if (!header || !secret) return false;
  const parts: Record<string, string[]> = {};
  for (const p of header.split(";")) {
    const i = p.indexOf("=");
    if (i > 0) (parts[p.slice(0, i).trim()] ??= []).push(p.slice(i + 1).trim());
  }
  const ts = parts.ts?.[0];
  const signatures = parts.h1 ?? [];
  if (!ts || !/^\d+$/.test(ts) || !signatures.length) return false;
  if (Math.abs(now / 1000 - Number(ts)) > 300) return false; // older than 5 minutes: refuse
  const hex = await hmacHex(secret, `${ts}:${raw}`);
  return signatures.some((s) => sameText(hex, s));
}

export async function handle(req: Request, store: Store, secret: string): Promise<Response> {
  if (req.method !== "POST") return new Response("Method not allowed", { status: 405 });
  if (!secret) {
    console.error("PADDLE_WEBHOOK_SECRET is not set in Supabase → Edge Functions → Secrets");
    return new Response("Not configured", { status: 500 });
  }
  const raw = await req.text();
  if (!(await verifyPaddleSignature(raw, req.headers.get("paddle-signature"), secret))) {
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

  try {
    // Ignore events that arrive out of order (an older event after a newer one).
    const existing = await store.byUser(userId);
    if (existing?.last_event_at && new Date(existing.last_event_at) > new Date(occurredAt)) {
      return new Response("Stale event", { status: 200 });
    }

    // A subscription that already belongs to another account is never moved.
    if (s.id) {
      const owner = await store.ownerOf(s.id);
      if (owner && owner !== userId) {
        console.warn("Subscription belongs to another account; ignored", s.id);
        return new Response("Ignored", { status: 200 });
      }
    }

    // A second, inactive subscription (for example one someone else bought and cancelled for this account)
    // must never switch off this person's active Premium.
    if (existing?.paddle_subscription_id && existing.paddle_subscription_id !== s.id &&
        ACTIVE.includes(existing.status) && !ACTIVE.includes(s.status)) {
      console.warn("Inactive event for a different subscription; Premium kept", s.id);
      return new Response("Ignored", { status: 200 });
    }

    const interval = s.items?.[0]?.price?.billing_cycle?.interval;
    const row: SubscriptionRow = {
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

    const saved = await store.save(row);
    if (saved === "no-user") { // that account no longer exists (deleted): nothing to switch on
      console.warn("Subscription for an unknown account; ignored", s.id);
      return new Response("No user", { status: 200 }); // 200 so Paddle does not keep retrying
    }
    if (saved === "error") return new Response("Database error", { status: 500 }); // Paddle will retry
  } catch (e) {
    console.error("Database error", e);
    return new Response("Database error", { status: 500 }); // Paddle will retry
  }
  return new Response("OK", { status: 200 });
}

let store: Store | null = null;
Deno.serve((req) => handle(req, store ??= supabaseStore(), Deno.env.get("PADDLE_WEBHOOK_SECRET") ?? ""));
