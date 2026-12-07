-- Warren Buffett passed away — Berkshire Hathaway is shown as the fund itself:
-- its own name, no personal portrait (the app shows the Berkshire tile locally).

update public.dark_pool_fund_managers
   set manager_name = 'Berkshire Hathaway',
       image_url = null
 where cik = '1067983';

update public.dark_pool_featured_profiles
   set name = 'Berkshire Hathaway',
       subtitle = '13F',
       image_url = null
 where person_id = '1067983';

update public.dark_pool_person_portraits
   set display_name = 'Berkshire Hathaway',
       image_url = null
 where person_id = '1067983';
