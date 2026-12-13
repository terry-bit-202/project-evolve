// Account actions for a logged-in person:
//   { action: "portal" } -> link to Paddle's page to change card, switch plan or cancel
//   { action: "delete", password } -> after checking the password again, cancel Premium straight away
//                                     and delete the account and all its data
// Secrets needed: PADDLE_API_KEY, PADDLE_ENV ("sandbox" or "production"), SITE_URL (e.g. https://project-evolve.netlify.app).
import { createClient } from "npm:@supabase/supabase-js@2";

const PADDLE_API = Deno.env.get("PADDLE_ENV") === "production" ? "https://api.paddle.com" : "https://sandbox-api.paddle.com";
const PADDLE_KEY = Deno.env.get("PADDLE_API_KEY") ?? "";
const SITE = Deno.env.get("SITE_URL") ?? "*";
const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
  auth: { persistSession: false },
});

const cors = {
  "Access-Control-Allow-Origin": SITE,
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Vary": "Origin",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });

async function paddle(path: string, body: unknown) {
  const r = await fetch(PADDLE_API + path, {
    method: "POST",
    headers: { Authorization: `Bearer ${PADDLE_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await r.json().catch(() => ({}));
  return { ok: r.ok, status: r.status, data };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  // Who is asking? Check their login token.
  const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  const { data: auth, error: authError } = await admin.auth.getUser(token);
  const user = auth?.user;
  if (authError || !user) return json({ error: "Please log in again." }, 401);

  let body: any = {};
  try { body = await req.json(); } catch { /* empty body */ }

  const { data: sub } = await admin.from("subscriptions")
    .select("paddle_subscription_id, paddle_customer_id, status")
    .eq("user_id", user.id).maybeSingle();

  if (body.action === "portal") {
    if (!sub?.paddle_customer_id) return json({ error: "No subscription found." }, 404);
    const r = await paddle(`/customers/${sub.paddle_customer_id}/portal-sessions`, {
      subscription_ids: sub.paddle_subscription_id ? [sub.paddle_subscription_id] : [],
    });
    if (!r.ok) { console.error("Portal error", r.status, r.data); return json({ error: "Could not open the portal." }, 502); }
    const url = r.data?.data?.urls?.general?.overview;
    if (!url) return json({ error: "Could not open the portal." }, 502);
    return json({ url });
  }

  if (body.action === "delete") {
    // Ask for the password again, so a stolen or forgotten-open session cannot delete the account.
    const password = typeof body.password === "string" ? body.password : "";
    if (!password || !user.email) return json({ error: "Please enter your password." }, 400);
    const check = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { error: wrong } = await check.auth.signInWithPassword({ email: user.email, password });
    if (wrong) return json({ error: "That password is not correct." }, 403);
    await check.auth.signOut({ scope: "local" }).catch(() => {}); // close the extra login the check just opened

    // Stop future payments first, so nobody is charged after deleting their account.
    if (sub?.paddle_subscription_id && ["active", "trialing", "past_due", "paused"].includes(sub.status)) {
      const r = await paddle(`/subscriptions/${sub.paddle_subscription_id}/cancel`, { effective_from: "immediately" });
      if (!r.ok && r.status !== 400) { // 400 = already cancelled
        console.error("Cancel error", r.status, r.data);
        return json({ error: "Could not cancel the subscription. Nothing was deleted." }, 502);
      }
    }
    const { error } = await admin.auth.admin.deleteUser(user.id); // also deletes user_data and subscriptions rows
    if (error) { console.error("Delete error", error); return json({ error: "Could not delete the account." }, 500); }
    return json({ ok: true });
  }

  return json({ error: "Unknown action." }, 400);
});
