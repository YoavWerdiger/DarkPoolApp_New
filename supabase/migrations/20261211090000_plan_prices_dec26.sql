-- new prices (Dec 2026): monthly ₪299 · quarterly ₪539 · yearly ₪1,789.90 (= ₪149/mo) — match the App Store ISR price points
update public.subscription_plans set price = 299 where id = 'monthly';
update public.subscription_plans set price = 539 where id = 'quarterly';
update public.subscription_plans set price = 1789.90 where id = 'yearly';
