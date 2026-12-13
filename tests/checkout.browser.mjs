// Browser test of the Go Premium flow with Paddle.js and Supabase replaced by stand-ins.
// Run from the repository folder: node tests/checkout.browser.mjs   (needs Playwright + Chromium)
// Checks: the right price opens in sandbox checkout with the person's user id attached,
// and Premium shows only once the (simulated) webhook has written the subscription row.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(process.argv[2] || '.');
const USER = { id: '6f1c2c5e-6b7a-4c1e-9a55-1d2f3e4a5b6c', email: 'buyer@example.com', aud: 'authenticated', role: 'authenticated',
  created_at: '2026-01-01T00:00:00Z' }; // trial long over, so the account starts on Free
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.webmanifest': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2' };
const server = http.createServer((q, r) => {
  let f = path.join(root, decodeURIComponent(new URL(q.url, 'http://x').pathname));
  if (!f.startsWith(root)) { r.writeHead(403); return r.end(); }
  if (fs.existsSync(f) && fs.statSync(f).isDirectory()) f = path.join(f, 'index.html');
  if (!fs.existsSync(f)) { r.writeHead(404); return r.end(); }
  let body = fs.readFileSync(f);
  if (f.endsWith('config.js')) body = body.toString()
    .replace("paddleClientToken: ''", "paddleClientToken: 'test_0123456789abcdef'")
    .replace("priceMonthly: ''", "priceMonthly: 'pri_monthly_test'")
    .replace("priceYearly: ''", "priceYearly: 'pri_yearly_test'");
  r.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' }); r.end(body);
}).listen(0);
const base = `http://localhost:${server.address().port}/`;

let subscription = null; // what the webhook would have written
const fail = (m) => { console.error('FAIL:', m); process.exitCode = 1; };
const browser = await chromium.launch();
const ctx = await browser.newContext({ serviceWorkers: 'block' });
await ctx.addInitScript(([u]) => {
  const now = Math.floor(Date.now() / 1000);
  localStorage.setItem('sb-wlhvbqrwnvgrbuuhdtlk-auth-token', JSON.stringify({ access_token: 'x', refresh_token: 'y', token_type: 'bearer',
    expires_in: 3600, expires_at: now + 3600, user: u }));
}, [USER]);
await ctx.route('https://wlhvbqrwnvgrbuuhdtlk.supabase.co/**', (route) => {
  const u = new URL(route.request().url());
  const json = (b, s = 200) => route.fulfill({ status: s, contentType: 'application/json', body: JSON.stringify(b) });
  if (u.pathname.startsWith('/auth/v1/user')) return json(USER);
  if (u.pathname === '/rest/v1/user_data') return route.request().method() === 'GET' ? json(null, 200) : json([], 201);
  if (u.pathname === '/rest/v1/subscriptions') return json(subscription);
  return json({});
});
let opened = null, sandbox = false;
await ctx.route('https://cdn.paddle.com/paddle/v2/paddle.js', (route) => route.fulfill({ contentType: 'text/javascript', body: `
  window.Paddle = { Environment: { set: (e) => { window.__env = e } },
    Initialize: (o) => { window.__paddle = o },
    PricePreview: async () => ({ data: { details: { lineItems: [
      { price: { id: 'pri_monthly_test' }, formattedTotals: { total: '€2.99' } },
      { price: { id: 'pri_yearly_test' }, formattedTotals: { total: '€29.99' } }] } } }),
    Checkout: { open: (o) => { window.__opened = o }, close: () => {} } };` }));

const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
await page.goto(base + '#overview');
await page.waitForFunction(() => document.querySelector('#planTag')?.textContent.includes('Free plan'), null, { timeout: 15000 });

for (const plan of ['monthly', 'yearly']) {
  await page.evaluate(() => document.querySelector('#menuUpgrade').click());
  await page.waitForSelector('#dPay[open]');
  await page.check(`input[name=plan][value=${plan}]`);
  await page.click('#payGo');
  await page.waitForFunction(() => window.__opened);
  ({ opened, sandbox } = await page.evaluate(() => { const o = window.__opened; window.__opened = null; return { opened: o, sandbox: window.__env === 'sandbox' }; }));
  const want = plan === 'yearly' ? 'pri_yearly_test' : 'pri_monthly_test';
  if (opened.items?.[0]?.priceId !== want) fail(`${plan}: opened ${opened.items?.[0]?.priceId}, expected ${want}`);
  if (opened.customData?.user_id !== USER.id) fail(`${plan}: user id not attached to checkout`);
  if (opened.customer?.email !== USER.email) fail(`${plan}: email not prefilled`);
  if (!sandbox) fail('Paddle was not put in sandbox mode for a test_ token');
  console.log(`ok: ${plan} opens sandbox checkout for ${want} with the user id attached`);
}

// Paddle reports the checkout complete; Premium must wait for the webhook's database row.
await page.evaluate(() => window.__paddle.eventCallback({ name: 'checkout.completed' }));
await page.waitForTimeout(2500);
if (!(await page.textContent('#planTag')).includes('Free plan')) fail('Premium switched on before the webhook confirmed the payment');
subscription = { status: 'active', plan: 'yearly', current_period_end: '2027-12-13T00:00:00Z', cancel_at: null };
await page.waitForFunction(() => document.querySelector('#planTag')?.textContent.includes('Premium'), null, { timeout: 8000 })
  .then(() => console.log('ok: Premium turns on once the webhook has saved the subscription'))
  .catch(() => fail('Premium did not turn on after the subscription row appeared'));
if (errors.length) fail('page errors: ' + errors.join(' | '));

await browser.close(); server.close();
console.log(process.exitCode ? 'FAILED' : 'All checkout checks passed');
