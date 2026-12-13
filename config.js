// Project Evolve settings.
// Fill these in by following SETUP.md. Everything here is safe to be public:
// secret keys go ONLY into Supabase "Edge Function secrets", never into this file.
window.EVOLVE_CONFIG = {
  // The app's name, shown everywhere (title, logo, opening screen, calendar reminders)
  appName: 'Project Evolve',

  // Supabase → Project Settings → API
  supabaseUrl: 'https://wlhvbqrwnvgrbuuhdtlk.supabase.co',          // e.g. 'https://abcdefghijkl.supabase.co'
  supabaseAnonKey: 'sb_publishable_GZM4d8052KTg82bzL9HPaQ_MuJuf4Mu',    // the publishable (or "anon public") key

  // Paddle → Developer tools → Authentication → Client-side tokens
  paddleEnvironment: 'sandbox',   // 'sandbox' while testing, 'production' when live (a test_ or live_ token below decides it anyway)
  paddleClientToken: '',          // starts with 'test_' (sandbox) or 'live_' (production)

  // Paddle → Catalog → Products → Project Evolve Premium → Prices
  priceMonthly: '',         // e.g. 'pri_01h...'
  priceYearly: '',          // e.g. 'pri_01h...'

  // Shown if Paddle cannot work out the buyer's local price
  priceLabelMonthly: '€2.99',
  priceLabelYearly: '€29.99',

  // How many credits the Free plan can track (also change it in supabase/schema.sql)
  freeCreditLimit: 2,

  // Free trial: every new account gets Premium for this many days, no card needed
  // (also change it in supabase/schema.sql; 0 switches the trial off)
  trialDays: 15,

  // Shown in the footer and legal pages
  supportEmail: 'support@example.com',
  companyName: 'Project Evolve'
};
