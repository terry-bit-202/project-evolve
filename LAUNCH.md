# Project Evolve: how to launch on your own website

This guide takes you from "the app works on GitHub" to "anyone can visit my website, sign up and pay". You don't need to write any code. Do the parts **in order**: each one needs the one before.

| Part | What you do | Time | Cost |
|---|---|---|---|
| 1 | Put the site on Netlify, connected to GitHub | 15 min | Free |
| 2 | Buy a domain (your web address) and connect it | 20 min + waiting | About 10 to 25 a year |
| 3 | Finish the two Supabase safety steps | 10 min | Free |
| 4 | Point Supabase at your new address | 5 min | Free |
| 5 | Connect Paddle and test with fake payments | 45 min | Free |
| 6 | Go live with real payments | 30 min + Paddle's review | About 5% + 0.50 per sale |

> **The one rule about keys.** Some keys are public and go in `config.js`. Others are **secret** and go **only** in Supabase → Edge Functions → Secrets. The list of secret ones is in `supabase/.env.example`. Never paste a secret key into `config.js`, GitHub, an email or a chat.

Keep a note (on paper or in a password manager) of every address and key as you go. You'll need some of them more than once.

---

## Part 1: Put the site on Netlify

Netlify is the company that will show your website to visitors. Connecting it to GitHub means that **every time the code on GitHub changes, the website updates by itself** within a minute. You never drag folders around.

1. Go to **https://app.netlify.com/signup** and choose **Sign up with GitHub**. Use the same GitHub account that holds `project-evolve`.
2. On the **Projects** page, open **Add new project** → **Import an existing project** → **GitHub**.
3. If GitHub asks, allow Netlify to see the `project-evolve` repository.
4. Choose **project-evolve**. Netlify reads the settings from the file `netlify.toml`, so leave everything as it is:
   - Branch to deploy: `main`
   - Build command: *(empty)*
   - Publish directory: `.`
5. Click **Deploy**. After about a minute you get an address like `https://shiny-name-123.netlify.app`. Open it: you should see the Project Evolve opening screen.
6. Optional: **Project configuration → Change project name** → `project-evolve`, so the address becomes `https://project-evolve.netlify.app`.

**Check:** open the address on your phone too. Log in with your test account. Your data should be there.

---

## Part 2: Buy a domain and connect it

A domain is your own web address, like `projectevolve.app`. You need one because **Paddle won't approve a free `netlify.app` or `github.io` address**, and the Google Play app needs one later.

### Choosing a name
- Short, easy to spell, no hyphens.
- `.com` is the most familiar. `.app` is a good choice for an app, and it always uses a secure connection.
- Check it isn't someone else's trademark.

### Easiest way: buy it inside Netlify
Netlify then sets everything up for you, including the padlock (https).

1. In your Netlify project: **Domain management** → **Add a domain** → **Register a new domain**.
2. Type the name you want, pick one that's available, and pay. Turn on **auto-renew** so you never lose it.
3. Netlify connects it to your site automatically. Wait until **HTTPS** shows a certificate (usually under an hour, at most a day).

### Alternative: buy it somewhere else
Shops like **Cloudflare**, **Namecheap** or **Porkbun** are often cheaper each year. After buying:

1. In Netlify: **Domain management** → **Add a domain** → **Add a domain you already own** → type it.
2. Netlify shows a list of **name servers** (4 addresses like `dns1.p01.nsone.net`). Copy them.
3. In the shop where you bought the domain, find **Name servers / DNS** for your domain, choose **Custom**, and paste Netlify's 4 addresses.
4. Wait. This can take from a few minutes to 48 hours. Netlify shows a green tick when it's done, then adds the padlock by itself.

### Make your new address the main one
In Netlify **Domain management**, make sure your domain (for example `projectevolve.app`) is the **primary domain**. The `netlify.app` address will then forward visitors to it.

From now on, your **SITE URL** is `https://` + your domain, with **no slash at the end**, for example `https://projectevolve.app`.

### A support email address
The legal pages and Paddle both show a support email. A free way to get `support@yourdomain` is an email forwarding service (for example **ImprovMX**, or **Email Routing** if you bought the domain at Cloudflare). It forwards messages to your normal inbox.

---

## Part 3: Finish the two Supabase safety steps

These come from the security review (`SECURITY-REVIEW.md`, section 3). They switch on protections that are already written into the app.

Log in at **https://supabase.com/dashboard** and open your **project-evolve** project.

### Step 3.1: Run the updated database rules
1. Left menu: **SQL Editor** → **New query**.
2. Open https://github.com/terry-bit-202/project-evolve/blob/main/supabase/schema.sql, click the **copy** button (top right of the file), and paste everything into the query box.
3. Click **Run**. You should see **Success**.

This is safe: it never deletes data. It switches on the Free-plan limit in the database, the size limit per person, and the tighter permissions.

### Step 3.2: Tighten the password settings
1. Left menu: **Authentication** → **Sign In / Providers** → **Email**.
2. Set **Minimum password length** to **8**.
3. Turn **Secure password change** **on**.
4. Make sure **Confirm email** stays **on**.
5. Click **Save**.

---

## Part 4: Point Supabase at your new address

Supabase only sends people back to addresses it trusts (after they confirm their email or reset their password). Tell it about your new domain.

1. **Authentication** → **URL Configuration**.
2. **Site URL**: change it to your SITE URL, for example `https://projectevolve.app`.
3. **Redirect URLs**: add your SITE URL. You can remove the old `github.io` address once the new site works.
4. Click **Save**.

**Recommended before launch:** **Authentication** → **Emails** → **SMTP Settings**. Connect a real email sender (Resend or Brevo are free to start) using your domain. Supabase's built-in sender only sends a few emails an hour, so new users might not get their confirmation email on a busy day.

**Check:** on your new address, click **Create free account** with a new email. The confirmation email should arrive, and its link should open your new address, not the old one.

---

## Part 5: Connect Paddle (test mode first)

Paddle takes the payments, handles tax in every country and pays you. You'll first set it up with **fake money** (the "sandbox"), then repeat the same steps with real money in Part 6.

### 5.1 Create the product in the sandbox
Sign up at **https://sandbox-login.paddle.com/signup**, then:

1. **Catalog** → **Products** → **New product**: name `Project Evolve Premium`, tax category **Standard digital goods**.
2. Inside the product, **add two prices**:
   - `Monthly`: 2.99, billing period **every 1 month**
   - `Yearly`: 29.99, billing period **every 1 year**
   Note each **price ID** (starts with `pri_`).
3. **Developer tools** → **Authentication** → **Client-side tokens** → **New**. Note the token (starts with `test_`). This one is public.
4. **Developer tools** → **Authentication** → **API keys** → **New API key**. Allow **Customers: read/write**, **Customer portal sessions: write**, **Subscriptions: read/write**. Note it: this is **secret**.
5. **Checkout** → **Checkout settings**: set **Default payment link** to your SITE URL.
6. **Developer tools** → **Notifications** → **New destination**:
   - URL: `https://wlhvbqrwnvgrbuuhdtlk.supabase.co/functions/v1/paddle-webhook`
   - Events: tick every **subscription.\*** event (created, updated, activated, canceled, past_due, paused, resumed, trialing).
   - Save, then note the **secret key**: this is **secret** too.

### 5.2 Put the public keys in `config.js`
You can edit the file directly on GitHub. Netlify updates the site by itself when you save.

1. Open https://github.com/terry-bit-202/project-evolve/blob/main/config.js and click the **pencil** (Edit).
2. Fill in:
   ```js
   paddleEnvironment: 'sandbox',
   paddleClientToken: 'test_...',     // from 5.1 step 3
   priceMonthly: 'pri_...',           // from 5.1 step 2
   priceYearly: 'pri_...',            // from 5.1 step 2
   supportEmail: 'support@yourdomain', // your real support address
   companyName: 'Your company or your own name',
   ```
3. Click **Commit changes** → **Commit directly to the main branch** → **Commit changes**.

### 5.3 Put the secret keys in Supabase
In Supabase: **Edge Functions** → **Secrets**. Add these four (the same list as `supabase/.env.example`):

| Name | Value |
|---|---|
| `PADDLE_WEBHOOK_SECRET` | the secret key from 5.1 step 6 |
| `PADDLE_API_KEY` | the API key from 5.1 step 4 |
| `PADDLE_ENV` | `sandbox` |
| `SITE_URL` | your SITE URL, no slash at the end |

### 5.4 Switch on the two server functions
In Supabase: **Edge Functions** → **Deploy a new function** → **Via Editor**.

1. Name it `paddle-webhook`. Delete the example code, paste everything from https://github.com/terry-bit-202/project-evolve/blob/main/supabase/functions/paddle-webhook/index.ts and click **Deploy**.
   Then open the function's **Settings** and turn **Enforce JWT verification** **OFF**. (Paddle can't log in, so this one must be open. It checks Paddle's signature instead.)
2. Deploy a second function named `account` the same way, with https://github.com/terry-bit-202/project-evolve/blob/main/supabase/functions/account/index.ts. Leave **Enforce JWT verification** **ON**.

### 5.5 Test with a fake card
1. Open your site and log in with a **free test account**.
2. Add 2 credits, then try a 3rd: the **Go Premium** window opens.
3. Pay with Paddle's test card **4000 0566 5566 5556**, any future date, CVC **100**.
4. Within a few seconds, the top-right button says **Premium** and Savings goals unlock.
5. **Your account** → **Manage subscription** → cancel. Premium stays until the end of the period.
6. With a throwaway test user, try **Your account** → **Delete account**.

**If Premium doesn't switch on:** Paddle → **Notifications** → your destination → **Logs** shows whether Supabase answered. Supabase → **Edge Functions** → **paddle-webhook** → **Logs** shows any errors.

---

## Part 6: Go live

Before you start, look over the legal pages (`terms.html`, `privacy.html`, `refund.html`) on your site. They are templates: have someone qualified check them for your country, and make sure your company or own name and support email show correctly.

### 6.1 Get Paddle's approval
1. Create your real account at **https://login.paddle.com/signup** and complete the identity and business checks.
2. Paddle → **Settings** → **Website approval** → add your domain (for example `projectevolve.app`).
   Paddle checks that the site is live with https and shows what the product is, the price, and links to Terms, Privacy and Refund. Project Evolve already has all of these. Many domains are approved automatically; a manual review usually takes **5 to 7 business days**.
3. Check that Paddle can pay out to your country and bank.

### 6.2 Repeat the Paddle setup with real money
In the **live** Paddle account, redo **Part 5.1** (product, two prices, client token now starting with `live_`, API key, notification destination and its secret). Live keys are different from the sandbox ones.

### 6.3 Swap in the live keys
1. **`config.js` on GitHub:** `paddleEnvironment: 'production'`, plus the live `paddleClientToken`, `priceMonthly` and `priceYearly`. Commit.
2. **Supabase → Edge Functions → Secrets:** set `PADDLE_ENV` to `production`, and replace `PADDLE_API_KEY` and `PADDLE_WEBHOOK_SECRET` with the live ones.

### 6.4 Final check
1. Wait a minute for Netlify to update, then open your site in a private browser window.
2. Sign up as a new user, confirm the email, and buy Premium with a **real card** (yours).
3. Check that Premium switches on, then cancel and refund yourself in Paddle (**Customers** → find yourself → **Refund**).
4. You're live. 🎉

---

## After launch

- **Updating the app:** any change that lands on the `main` branch on GitHub goes live by itself in about a minute. If something breaks, Netlify → **Deploys** → pick an older deploy → **Publish deploy** puts the previous version back instantly.
- **Old address:** the `github.io` copy still works. Once the new site is running, you can switch it off in GitHub → **Settings** → **Pages** → **Unpublish**, so people don't end up on two versions.
- **App stores:** see the end of `SETUP.md` and section 4 of `SECURITY-REVIEW.md`. Your own domain is now ready for the Google Play version.
- **Watch for fake sign-ups:** if you see many, turn on CAPTCHA in Supabase → **Authentication** → **Attack Protection**.

## Files added for the launch

| File | What it does |
|---|---|
| `netlify.toml` | Tells Netlify how to serve the site: no build step, safety headers, makes sure visitors always get the newest version, and hides the `supabase/` folder and these guide files from the public. |
| `supabase/.env.example` | The list of **secret** settings for the server functions, with where to find each one. |
| `.gitignore` | Stops a filled-in secrets file from ever being uploaded to GitHub by accident. |
| `LAUNCH.md` | This guide. |
