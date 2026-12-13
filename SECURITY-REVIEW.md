# Project Evolve: security and app store review

Date: 12 December 2026. Reviewed: the database rules (`supabase/schema.sql`), login and password reset, account deletion, the two server functions, the payment connection, the app code (`index.html`), the offline cache (`sw.js`) and the legal pages.

**Overall:** the base was sound. Each person could already read only their own data, and nobody could give themselves Premium. The review found **9 problems** (1 serious, 4 medium, 4 small). All are fixed in the code and tested. **3 actions** in the Supabase dashboard are still needed from you (section 3).

---

## 1. What was checked and found safe

| Check | Result |
|---|---|
| Can a visitor who is not logged in read anyone's data? | No |
| Can one user read, change or delete another user's data? | No |
| Can a user give themselves Premium? | No, only the payment server can write subscriptions |
| Are payment messages from Paddle checked? | Yes: signature and 5-minute time limit (tested) |
| Is any secret key in the website? | No. Only the public "publishable" key, which is meant to be public |
| Does deleting an account remove all data? | Yes: account, credits, goals and subscription row (tested) |
| Logout on a shared computer | Removes the data copy kept on that device |

## 2. Problems found, and what was done

| # | Severity | Problem | Fix |
|---|---|---|---|
| 1 | **Serious** | The **Free plan limit (2 credits)** was only enforced by the app. Someone with technical skills could save unlimited credits directly in the database, without paying. | The **database now enforces it** (tested). Free accounts can't go above 2. People who drop back from Premium keep what they have but can't add more. |
| 2 | Medium | **Deleting an account** needed only an open session. Someone picking up an unlocked phone could delete the account. | Deleting now needs the **password** as well as typing DELETE. It's checked on the server. |
| 3 | Medium | A **booby-trapped backup file** pasted into "Restore" could run hidden code in the app ("self-XSS"). | Every piece of saved data is now **cleaned** before use: numbers stay numbers, texts are shortened, unknown fields are dropped. Tested with an attack file: nothing ran. |
| 4 | Medium | The **login library** was loaded from an outside server (jsDelivr) as a file generated on the fly. If that server were hacked, it could steal passwords. | The library is now **served from your own website**, copied byte-for-byte from the official package (supabase-js 2.45.4). |
| 5 | Medium | **Google Fonts** sent every visitor's IP address to Google. In the EU, German courts have fined websites for this (GDPR). | The fonts are now **served from your own website**. The website makes **no requests to other companies** until someone opens Paddle's payment window. |
| 6 | Small | **Password reset** was broken: the "Set a new password" window closed itself straight away. | Fixed (tested). |
| 7 | Small | The database accepted **any size** of data per person, so someone could fill it up. | Limit of 256 KB per person (about 1,000× normal use), and the data must be a normal object. |
| 8 | Small | **Payment webhook:** a second, cancelled subscription could switch off someone's active Premium. | The webhook keeps the active subscription and never moves a subscription to another account. |
| 9 | Small | Database permissions were wider than needed: logged-out visitors had technical access (blocked only by the rules), and users could try deleting or emptying tables. | Logged-out visitors now have **no access at all**. Users can only read, add and change their own row. A second layer of protection. |

Also done:
- text fields limited to 80 characters
- the "Manage subscription" link only follows secure `https://` addresses
- the Privacy Policy now says data is stored in the EU (Ireland), explains how to delete an account, and lists no outside fonts

### Tests run
- **Database** (on a real PostgreSQL 16 copy of the rules): over 20 attack and normal-use checks, all passed. These included reading others' data, writing as another user, giving yourself Premium, skipping the Free limit, oversized data, deleting rows, and account deletion removing everything.
- **App** (in a real browser): sign-up, log-in, wrong password, Free limit, payment window, Premium switching on, booby-trapped backup, deleting with a wrong password (refused), password reset, store-app mode. No errors, at phone and laptop sizes.
- **Webhook signature check:** valid messages accepted; tampered, old and missing ones refused.
- **Not tested here:** the two server functions against your real Supabase and Paddle accounts. They aren't deployed yet, so test them during the Paddle step.

---

> **Update 13 Dec 2026:** a free 15-day trial was added. The database also enforces it: unlimited credits only during the first 15 days after sign-up, measured by the server's clock, so changing the phone's date doesn't help. Run `schema.sql` again to switch it on.

> **Follow-up check, 13 Dec 2026:** all 9 fixes above were confirmed in the code. 4 more small gaps were found and fixed:
>
> | # | Severity | Problem | Fix | Status |
> |---|---|---|---|---|
> | 10 | Small | The app had no **Content Security Policy**. If hidden code ever got into the page, it could load outside scripts or send your users' data to another server. | The page now only loads code from your own site and Paddle, and only talks to Supabase and Paddle (tested: other servers are blocked, logins and the demo still work). | ✅ Fixed |
> | 11 | Small | Checking the password before **deleting an account** opened an extra login session that was never closed. | The extra session is closed straight after the check. | ✅ Fixed |
> | 12 | Small | If Paddle sent a payment message for an **account that had been deleted**, the webhook answered with an error, so Paddle kept retrying for days. | Such messages are now accepted and ignored. | ✅ Fixed |
> | 13 | Small | The database function that enforces the Free limit could be **called directly** by logged-in users (harmless, but not needed). | Only the database itself can run it now (tested: the Free limit still works). | ✅ Fixed, needs `schema.sql` run again |
>
> Not testable here: Paddle's checkout window with the new page rules, because Paddle isn't set up yet. Check it during the Paddle sandbox test. If the payment window stays blank, tell Claude.

## 3. What you need to do in Supabase (about 10 minutes)

1. **Run the updated database rules** (needed to switch on fixes 1, 7, 9 and 13, and the free trial):
   Supabase → **SQL Editor** → **New query** → paste everything from
   `https://github.com/terry-bit-202/project-evolve/blob/main/supabase/schema.sql` → **Run**.
   It's safe to run: it **doesn't delete any data**.
2. **Authentication → Sign In / Providers → Email:**
   - **Minimum password length: 8**
   - **Secure password change: on** (asks for a recent login before changing the password)
   - keep **Confirm email: on**
3. **Authentication → URL Configuration:** keep only your website address in Site URL and Redirect URLs (already done).

Later, when the payment functions are deployed, the account function automatically uses the `SUPABASE_ANON_KEY` that Supabase provides, so there's nothing to add for the password check.

Recommended later:
- set up your own email sender (Resend or Brevo) under Authentication → Emails → SMTP, so confirmation emails come from your domain and don't hit Supabase's low hourly limit
- turn on CAPTCHA protection (Authentication → Attack Protection) if you see fake sign-ups

---

## 4. Apple App Store and Google Play: honest check

**No one can guarantee approval:** Apple and Google decide case by case. Here's what usually gets an app like this rejected, and where Project Evolve stands.

| Store rule | Status |
|---|---|
| **Account deletion inside the app** (Apple 5.1.1(v), Google Play) | ✅ Done, plus a web page with the steps (Privacy → "How to delete your account") |
| **Privacy policy** link in the app and the store listing | ✅ Done |
| **Sign in with Apple** (needed only if you offer Google/Facebook login) | ✅ Not needed: email and password only |
| **Paying for digital subscriptions:** Apple (3.1.1) and Google (Payments policy) generally require **their own payment systems** inside store apps. A Paddle checkout inside a store app is a common reason for rejection. Rules differ by country: in the US, Apple now allows links to outside payment, and some regions allow alternative billing on Google Play. | ✅ Prepared: when the store app opens the site **once with `?app=store`**, all web payment parts (prices, "Go Premium", "Manage subscription") are hidden. ⚠️ To **sell** Premium inside the store apps, you'll need Apple In-App Purchase and Google Play Billing, which means building a real native app (for example with Capacitor and RevenueCat). |
| **"Minimum functionality"** (Apple 4.2): apps that are just a website in a frame are often rejected | ⚠️ **Highest risk for the App Store.** It helps to add native features first (push notifications, home-screen widgets, Face ID lock). Google Play accepts installable web apps (TWA) more easily. |
| **Google Play needs your own domain** for an installable web app (the "Digital Asset Links" file must be at the domain's root) | ⚠️ Not possible on `terry-bit-202.github.io/project-evolve`. Buy the domain first (e.g. `projectevolve.app`). |
| **Reviewer login** | Give the reviewers a test account (email and password) in the store forms |
| **Data safety / privacy labels** forms | Fill in: email, financial info the user types in, no tracking, no data sold, data deleted on request |
| **Financial features declaration** (Google Play) | Choose "budgeting / financial management", **not** a lending app |
| **Not financial advice** | ✅ Shown in the footer, Terms and FAQ |

**Recommended order:** your own domain → Paddle on the website → Google Play (as an installable web app, with web payments hidden) → Apple App Store as a native app with In-App Purchase.

### Building the store packages
In PWABuilder (https://www.pwabuilder.com), set the app's **start URL** to your website address followed by `?app=store`, for example `https://projectevolve.app/?app=store`. Visitors to the normal website still see prices and Premium.
