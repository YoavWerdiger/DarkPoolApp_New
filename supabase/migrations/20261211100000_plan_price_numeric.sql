-- prices carry agorot (yearly ₪1,789.90 — the App Store price point) so card and App Store charge the same
alter table public.subscription_plans alter column price type numeric(10,2) using price::numeric(10,2);
update public.subscription_plans set price = 1789.90 where id = 'yearly';
