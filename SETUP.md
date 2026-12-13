# Project Evolve: how to switch on accounts and subscriptions

> Just need the Paddle values? The short list of exactly what to paste, and where, is in [README.md](README.md#paddle-exactly-what-to-paste-and-where).

You will set up 3 free accounts. It takes about 1 hour the first time. Test everything with **fake payments first** (Paddle "sandbox"), then switch to real payments.

| Service | What it does | Cost |
|---|---|---|
| **Netlify** | Puts the app online at an https address | Free |
| **Supabase** | Logins (email + password) and saving each person's data | Free up to 50,000 monthly users |
| **Paddle** | Takes payments worldwide, handles VAT/sales tax, pays you | No monthly fee: about 5% + 0.50 per sale |

> Keep secret keys secret. Only the keys listed in `config.js` may go in that file. The **service role key**, **Paddle API key** and **webhook secret** go only into Supabase "Edge Function secrets" (step 3).

---

> **Security:** read `SECURITY-REVIEW.md`. After any update of `supabase/schema.sql`, run it again in the SQL Editor (it never deletes data). If you change `freeCreditLimit` in `config.js`, change the same number in `supabase/schema.sql`.

## Step 1: Put the app online (Netlify)

1. Go to **https://app.netlify.com/drop** and create a free account.
2. Drag the whole `project-evolve` folder onto the page.
3. You get an address such as `https://shiny-name-123.netlify.app`. In *Site configuration → Change site name* you can rename it to e.g. `project-evolve` → `https://project-evolve.netlify.app`.
4. Write down this address: it is your **SITE URL**.

(Later you can buy a domain such as `projectevolve.app` and connect it in Netlify → *Domain management*. Paddle prefers a real domain.)

## Step 2: Logins and data (Supabase)

1. Go to **https://supabase.com** → *Start your project* → create a project called `project-evolve`. Choose the region closest to most of your users and save the database password somewhere safe.
2. Left menu **SQL Editor** → *New query* → paste everything from `supabase/schema.sql` → **Run**. You should see "Success".
3. Left menu **Authentication → Sign In / Providers → Email**: make sure *Email* is on and *Confirm email* is on.
4. **Authentication → URL Configuration**: set *Site URL* to your SITE URL, and add the same address to *Redirect URLs*.
5. **Project Settings → API**: copy the *Project URL* and the *anon public* key. Put them into `config.js`:
   ```js
   supabaseUrl: 'https://abcdefghijkl.supabase.co',
   supabaseAnonKey: 'eyJhbGciOi...',
   ```
6. (Recommended before launch) **Authentication → Emails → SMTP Settings**: connect a real email sender (for example Resend or Brevo, both free to start). Supabase's built-in email only sends a few emails per hour.

## Step 3: Payments (Paddle)

Start in the **sandbox** (test mode): https://sandbox-login.paddle.com/signup

1. **Catalog → Products → New product**: name `Project Evolve Premium`, tax category *Standard digital goods*.
2. Inside the product, **add two prices**:
   - `Monthly`: 2.99 (choose your main currency), billing period **every 1 month**
   - `Yearly`: 29.99, billing period **every 1 year**
   Copy each price ID (starts with `pri_`) into `config.js` as `priceMonthly` and `priceYearly`.
3. **Developer tools → Authentication → Client-side tokens → New**: copy it (starts with `test_`) into `config.js` as `paddleClientToken`.
4. **Developer tools → Authentication → API keys → New API key**: allow *Customers: read/write*, *Customer portal sessions: write*, *Subscriptions: read/write*. Copy it: this is your **PADDLE_API_KEY** (secret).
5. **Checkout → Checkout settings**: set *Default payment link* to your SITE URL.
6. **Developer tools → Notifications → New destination**:
   - URL: `https://<your-project>.supabase.co/functions/v1/paddle-webhook`
   - Events: tick all **subscription.*** events (created, updated, activated, canceled, past_due, paused, resumed, trialing).
   - Save, then copy the **secret key**: this is your **PADDLE_WEBHOOK_SECRET**.

## Step 4: The two server functions (Supabase)

**Easiest way (in the browser):**
1. Supabase → **Edge Functions → Secrets** → add:
   - `PADDLE_WEBHOOK_SECRET` = the secret from step 3.6
   - `PADDLE_API_KEY` = the key from step 3.4
   - `PADDLE_ENV` = `sandbox`
   - `SITE_URL` = your SITE URL (no slash at the end)
2. **Edge Functions → Deploy a new function → Via Editor**:
   - Name `paddle-webhook`, paste `supabase/functions/paddle-webhook/index.ts`, deploy. Then open its **Details/Settings** and turn **"Enforce JWT verification" OFF** (Paddle cannot log in).
   - Name `account`, paste `supabase/functions/account/index.ts`, deploy. Leave JWT verification **ON**.

**Or with the command line** (if you prefer):
```bash
npx supabase login
npx supabase link --project-ref <your-project-ref>
npx supabase secrets set PADDLE_WEBHOOK_SECRET=... PADDLE_API_KEY=... PADDLE_ENV=sandbox SITE_URL=https://project-evolve.netlify.app
npx supabase functions deploy paddle-webhook --no-verify-jwt
npx supabase functions deploy account
```

## Step 5: Upload again and test

1. Save `config.js`, then drag the folder onto Netlify again (*Deploys → drag and drop*).
2. Open your site → **Create free account** → confirm the email → log in.
3. Add 2 credits, then try a 3rd: the **Go Premium** window opens.
4. Pay with Paddle's test card: **4000 0566 5566 5556**, any future date, CVC **100**.
5. Within a few seconds the top-right button shows **Premium**, and Savings goals unlock.
6. Open **Your account → Manage subscription** and cancel: Premium stays until the end of the period.
7. Check **Your account → Delete account** with a test user.

If Premium does not switch on: Paddle → *Notifications* → your destination → *Logs* shows whether Supabase answered "OK". Supabase → *Edge Functions → paddle-webhook → Logs* shows errors.

## Step 6: Go live with real payments

1. Create your real Paddle account: https://login.paddle.com/signup. Paddle will review your website. It must show **pricing** (it already does), **Terms**, **Privacy** and **Refund** pages (included: fill in your company name and email in `config.js` and have them checked).
2. Redo step 3 in the live account (new product, prices, client token starting with `live_`, API key, notification destination, secret).
3. In `config.js`: the live token (starts with `live_`, which switches the app to real payments) and the live price IDs. Setting `paddleEnvironment: 'production'` too keeps things clear.
4. In Supabase secrets: `PADDLE_ENV=production` and the live `PADDLE_API_KEY` and `PADDLE_WEBHOOK_SECRET`.
5. Upload to Netlify again.

Paddle pays out to bank accounts (and in some countries through Payoneer) in most countries. Check that your country is supported when you sign up.

---

## What Free and Premium include

**Free trial:** every new account gets all Premium features for **15 days**, with no card needed (`trialDays` in `config.js` and `trial_days` in `supabase/schema.sql`: keep both the same). Afterwards the account continues on Free and keeps its data.


| | Free | Premium (2.99/month or 29.99/year) |
|---|---|---|
| Credits tracked | 2 (change `freeCreditLimit` in `config.js`) | Unlimited |
| Next payment, 5-week list, 12-month chart | ✓ | ✓ |
| Budget check and 50/30/20 plan | ✓ | ✓ |
| In-app "due soon" warnings | ✓ | ✓ |
| Notifications and calendar reminders | | ✓ |
| "Can I afford it?" calculator | | ✓ |
| Savings goals and "what your income can reach" | | ✓ |
| Data saved to the account on all devices | ✓ | ✓ |

## Files

| File | What it is |
|---|---|
| `index.html` | The app (landing page, login, app, payment window, account) |
| `config.js` | **Your settings**: the only file you need to edit |
| `terms.html`, `privacy.html`, `refund.html` | Legal pages (templates: have them checked) |
| `supabase/schema.sql` | Database tables and security rules |
| `supabase/functions/paddle-webhook/` | Switches Premium on/off when Paddle reports a payment |
| `supabase/functions/account/` | "Manage subscription" and "Delete account" |
| `sw.js`, `manifest.webmanifest`, `icons/` | Make it installable on phones and computers, and work offline |

## App stores (later)

Once the site is live, go to **https://www.pwabuilder.com**, paste your address, and download the Android package (Google Play) and the iOS package (App Store). Note: Apple and Google usually require their own in-app payment system for digital subscriptions sold inside a store app. Many apps let people subscribe on the website instead. Read each store's current rules before you submit.
