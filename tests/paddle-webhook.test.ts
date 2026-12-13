// Tests for supabase/functions/paddle-webhook. Run: deno test tests/
// Uses payloads shaped like Paddle Billing sandbox events and an in-memory database.
import { assertEquals } from "jsr:@std/assert@1";

// Stop the function from starting a real server when it is imported.
// deno-lint-ignore no-explicit-any
(Deno as any).serve = () => {};
const { handle, hmacHex, verifyPaddleSignature } = await import("../supabase/functions/paddle-webhook/index.ts");
type Row = import("../supabase/functions/paddle-webhook/index.ts").SubscriptionRow;
type SaveResult = import("../supabase/functions/paddle-webhook/index.ts").SaveResult;

const SECRET = "pdl_ntfset_test_secret";
const USER = "6f1c2c5e-6b7a-4c1e-9a55-1d2f3e4a5b6c";
const OTHER = "0b9d1c3e-2f4a-4b5c-8d6e-7f8091a2b3c4";

function memoryStore() {
  const rows = new Map<string, Row>();
  return {
    rows,
    byUser: (u: string) => Promise.resolve(rows.get(u) ?? null),
    ownerOf: (id: string) => Promise.resolve([...rows.values()].find((r) => r.paddle_subscription_id === id)?.user_id ?? null),
    save: (r: Row) => { rows.set(r.user_id, r); return Promise.resolve("ok" as SaveResult); },
  };
}

function subEvent(type: string, o: { id?: string; status?: string; user?: string; interval?: string; at?: string; cancelAt?: string } = {}) {
  return {
    event_id: "evt_01" + crypto.randomUUID().replaceAll("-", "").slice(0, 24),
    event_type: type,
    occurred_at: o.at ?? new Date().toISOString(),
    notification_id: "ntf_01test",
    data: {
      id: o.id ?? "sub_01hv8x29kz0t586xy6zn1a62ny",
      status: o.status ?? "active",
      customer_id: "ctm_01hv6y1jedq4p1n0yqn5ba3ky4",
      custom_data: { user_id: o.user ?? USER },
      items: [{ price: { id: "pri_01monthly", billing_cycle: { interval: o.interval ?? "month", frequency: 1 } }, quantity: 1 }],
      current_billing_period: { starts_at: "2026-12-13T00:00:00Z", ends_at: "2027-01-13T00:00:00Z" },
      scheduled_change: o.cancelAt ? { action: "cancel", effective_at: o.cancelAt, resume_at: null } : null,
    },
  };
}

async function send(store: ReturnType<typeof memoryStore>, body: unknown, opts: { secret?: string; ts?: number; tamper?: boolean } = {}) {
  const raw = JSON.stringify(body);
  const ts = opts.ts ?? Math.floor(Date.now() / 1000);
  const h1 = await hmacHex(opts.secret ?? SECRET, `${ts}:${raw}`);
  const req = new Request("http://localhost/functions/v1/paddle-webhook", {
    method: "POST",
    headers: { "Paddle-Signature": `ts=${ts};h1=${h1}`, "Content-Type": "application/json" },
    body: opts.tamper ? raw.replace('"active"', '"trialing"') : raw,
  });
  const res = await handle(req, store, SECRET);
  return { status: res.status, text: await res.text() };
}

Deno.test("signature: accepts a correct one, refuses wrong, old, missing", async () => {
  const ts = Math.floor(Date.now() / 1000);
  const good = await hmacHex(SECRET, `${ts}:{}`);
  assertEquals(await verifyPaddleSignature("{}", `ts=${ts};h1=${good}`, SECRET), true);
  assertEquals(await verifyPaddleSignature("{}", `ts=${ts};h1=deadbeef;h1=${good}`, SECRET), true); // secret rotation
  assertEquals(await verifyPaddleSignature("{}", `ts=${ts};h1=${good}`, "other"), false);
  assertEquals(await verifyPaddleSignature("{ }", `ts=${ts};h1=${good}`, SECRET), false);
  assertEquals(await verifyPaddleSignature("{}", `ts=${ts - 600};h1=${await hmacHex(SECRET, `${ts - 600}:{}`)}`, SECRET), false);
  assertEquals(await verifyPaddleSignature("{}", null, SECRET), false);
  assertEquals(await verifyPaddleSignature("{}", `ts=${ts};h1=${good}`, ""), false);
});

Deno.test("refuses forged or tampered requests and changes nothing", async () => {
  const db = memoryStore();
  assertEquals((await send(db, subEvent("subscription.created"), { secret: "wrong" })).status, 401);
  assertEquals((await send(db, subEvent("subscription.created"), { tamper: true })).status, 401);
  assertEquals(db.rows.size, 0);
});

Deno.test("monthly checkout switches Premium on", async () => {
  const db = memoryStore();
  const r = await send(db, subEvent("subscription.created"));
  assertEquals(r, { status: 200, text: "OK" });
  const row = db.rows.get(USER)!;
  assertEquals([row.status, row.plan, row.paddle_customer_id], ["active", "monthly", "ctm_01hv6y1jedq4p1n0yqn5ba3ky4"]);
  assertEquals(row.current_period_end, "2027-01-13T00:00:00Z");
});

Deno.test("yearly plan is recorded as yearly", async () => {
  const db = memoryStore();
  await send(db, subEvent("subscription.activated", { interval: "year" }));
  assertEquals(db.rows.get(USER)!.plan, "yearly");
});

Deno.test("cancel: stays on until period end, then switches off", async () => {
  const db = memoryStore();
  const t = Date.now();
  await send(db, subEvent("subscription.created", { at: new Date(t - 3000).toISOString() }));
  await send(db, subEvent("subscription.updated", { cancelAt: "2027-01-13T00:00:00Z", at: new Date(t - 2000).toISOString() }));
  assertEquals([db.rows.get(USER)!.status, db.rows.get(USER)!.cancel_at], ["active", "2027-01-13T00:00:00Z"]);
  await send(db, subEvent("subscription.canceled", { status: "canceled", at: new Date(t - 1000).toISOString() }));
  assertEquals(db.rows.get(USER)!.status, "canceled");
});

Deno.test("an older event arriving late does not undo a newer one", async () => {
  const db = memoryStore();
  const t = Date.now();
  await send(db, subEvent("subscription.canceled", { status: "canceled", at: new Date(t).toISOString() }));
  assertEquals((await send(db, subEvent("subscription.activated", { at: new Date(t - 60000).toISOString() }))).text, "Stale event");
  assertEquals(db.rows.get(USER)!.status, "canceled");
});

Deno.test("a subscription cannot be moved to another account", async () => {
  const db = memoryStore();
  await send(db, subEvent("subscription.created"));
  assertEquals((await send(db, subEvent("subscription.updated", { user: OTHER }))).text, "Ignored");
  assertEquals(db.rows.has(OTHER), false);
});

Deno.test("an inactive second subscription does not switch off active Premium", async () => {
  const db = memoryStore();
  await send(db, subEvent("subscription.created", { id: "sub_A" }));
  await send(db, subEvent("subscription.canceled", { id: "sub_B", status: "canceled" }));
  assertEquals([db.rows.get(USER)!.paddle_subscription_id, db.rows.get(USER)!.status], ["sub_A", "active"]);
});

Deno.test("events without our user id, or not about subscriptions, are acknowledged and ignored", async () => {
  const db = memoryStore();
  const noUser = subEvent("subscription.created");
  noUser.data.custom_data = {} as { user_id: string };
  assertEquals((await send(db, noUser)).status, 200);
  assertEquals((await send(db, { event_type: "transaction.completed", occurred_at: new Date().toISOString(), data: {} })).text, "Ignored");
  assertEquals(db.rows.size, 0);
});

Deno.test("database trouble answers 500 so Paddle retries", async () => {
  const db = memoryStore();
  db.save = () => Promise.resolve("error" as SaveResult);
  assertEquals((await send(db, subEvent("subscription.created"))).status, 500);
  db.byUser = () => Promise.reject(new Error("down"));
  assertEquals((await send(db, subEvent("subscription.created"))).status, 500);
});

Deno.test("a deleted account is acknowledged so Paddle stops retrying", async () => {
  const db = memoryStore();
  db.save = () => Promise.resolve("no-user" as SaveResult);
  assertEquals(await send(db, subEvent("subscription.created")), { status: 200, text: "No user" });
});

Deno.test("missing secret is reported, not silently accepted", async () => {
  const res = await handle(new Request("http://x", { method: "POST", body: "{}" }), memoryStore(), "");
  assertEquals(res.status, 500);
});
