-- Whales course: sold in-app (Apple / Google) at 5990 ILS. The store charges the price set on its product;
-- these rows keep what the app shows and records in sync with it.
update public.courses
   set price = 5990
 where id = 'whales-course-1';

update public.subscription_plans
   set price = 5990,
       updated_at = now()
 where id = 'course:whales-course-1';
