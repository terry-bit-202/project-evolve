# Project Evolve

A personal finance and borrowing tracker. Plain web files (no build step), logins and data on Supabase, Premium payments through Paddle.

- Full first-time setup, step by step: [SETUP.md](SETUP.md)
- Free plan vs Premium: see the table at the end of SETUP.md

## Paddle: exactly what to paste, and where

Premium costs **€2.99 a month** or **€29.99 a year**. Do everything below in the **sandbox** first (fake money), at https://sandbox-vendors.paddle.com. When it works, repeat it in your live account (see "Going live" below).

### 1. Create the product and its two prices in Paddle

Paddle → **Catalog → Products → New product**, name it `Project Evolve Premium`, tax category *Standard digital goods*. Then add two prices to it:

| Price | Amount | Billing period | Trial |
|---|---|---|---|
| Monthly | 2.99 EUR | Every 1 month | none |
| Yearly | 29.99 EUR | Every 1 year | none |

(The app already gives every new account 15 free days without a card, so leave Paddle's trial empty.)

### 2. Copy 3 values from Paddle into `config.js`

These are safe to be public (anyone can see them in the browser anyway). Open `config.js` on GitHub, click the pencil, paste, and commit.

| Paste into `config.js` | Where to find it in Paddle | Looks like |
|---|---|---|
| `paddleClientToken` | Developer tools → Authentication → **Client-side tokens** → New token | `test_...` (sandbox) or `live_...` (real) |
| `priceMonthly` | Catalog → Products → Project Evolve Premium → the **Monthly** price → its ID | `pri_01...` |
| `priceYearly` | Same product → the **Yearly** price → its ID | `pri_01...` |

`paddleEnvironment` does not need changing: a `test_` token always uses the sandbox and a `live_` token always takes real payments.

### 3. Tell Paddle where to send payment news

Paddle → **Developer tools → Notifications → New destination**:

| Field | What to put |
|---|---|
| URL | `https://wlhvbqrwnvgrbuuhdtlk.supabase.co/functions/v1/paddle-webhook` |
| Events | tick every **subscription.\*** event (created, updated, activated, canceled, past_due, paused, resumed, trialing) |

Save, then copy the destination's **secret key** (starts with `pdl_ntfset_`). You need it in step 4.

Also: Paddle → **Checkout → Checkout settings** → *Default payment link*: your website address (for example `https://project-evolve.netlify.app`).

### 4. Paste 4 secrets into Supabase (never into GitHub)

Supabase → **Edge Functions → Secrets** → add one row each. These are secret: they only ever go here.

| Name (type exactly) | Value |
|---|---|
| `PADDLE_WEBHOOK_SECRET` | the secret key from step 3 (`pdl_ntfset_...`) |
| `PADDLE_API_KEY` | Paddle → Developer tools → Authentication → **API keys** → New key, with *Customers*, *Customer portal sessions* and *Subscriptions* allowed (`pdl_sdbx_apikey_...` in sandbox) |
| `PADDLE_ENV` | `sandbox` (later `production`) |
| `SITE_URL` | your website address, with `https://` and no `/` at the end |

The server functions read these with `Deno.env.get(...)`. Supabase adds `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` by itself: do not add them.

### 5. Deploy the two server functions

Supabase → **Edge Functions → Deploy a new function → Via Editor**:

1. Name `paddle-webhook`, paste all of `supabase/functions/paddle-webhook/index.ts`, deploy. Then in its settings turn **"Enforce JWT verification" OFF** (Paddle cannot log in; the function checks Paddle's signature instead).
2. Name `account`, paste all of `supabase/functions/account/index.ts`, deploy. Leave JWT verification **ON**.

If you have not yet run `supabase/schema.sql` (Supabase → SQL Editor → paste → Run), do that too. It is safe to run again.

### 6. Test a sandbox payment

1. Open your site, log in, click **Upgrade to Premium**, choose Monthly or Yearly, **Continue to secure payment**.
2. Pay with Paddle's test card **4242 4242 4242 4242**, any future expiry date, CVC **100**, any name.
3. Within a few seconds the top-right label changes to **Premium**.
4. **Your account → Manage subscription** opens Paddle's page where you can cancel. Premium stays on until the paid period ends.

Not switching on? Paddle → Notifications → your destination → **Logs** shows what Supabase answered (`OK` is good, `Invalid signature` means `PADDLE_WEBHOOK_SECRET` is wrong). Supabase → Edge Functions → paddle-webhook → **Logs** shows the details.

### Going live

Repeat steps 1 to 4 in your **live** Paddle account (https://vendors.paddle.com, after Paddle approves your website): new product and prices, a `live_` client token, new price IDs, a new notification destination and secret, a live API key, and `PADDLE_ENV` = `production`. Paste the new values over the sandbox ones.

## How Premium is switched on

1. **Go Premium** opens Paddle's checkout for the chosen price, with the person's account id attached (`customData.user_id`).
2. Paddle sends `subscription.*` events to the `paddle-webhook` function. It checks Paddle's signature (`Paddle-Signature` header, HMAC-SHA256 with `PADDLE_WEBHOOK_SECRET`) and refuses anything unsigned, tampered with or older than 5 minutes.
3. It writes the subscription to the `subscriptions` table. Only the server can write there; people can only read their own row.
4. The app and the database both treat `active`, `trialing` and `past_due` as Premium. `canceled` or `paused` returns the account to Free (data is kept).

## Tests

```bash
deno test tests/                      # webhook: signatures, switching on/off, out-of-order and forged events
node tests/checkout.browser.mjs       # Go Premium button opens the right sandbox checkout (needs Playwright)
```
