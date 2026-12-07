-- Push wording, two kinds:
--   Followed (from Explore): title = who you follow did what; body = «Jensen Huang רכש מניות NVDA בהיקף $2.4M»
--   Feed: title = the trade on the stock; body = who, role and size
-- No «·» separators, compact amounts ($2.4M), Hebrew roles, clean congress ranges ($1K–$15K, not «1001.0»).

CREATE OR REPLACE FUNCTION public.push_usd_compact(v numeric)
RETURNS text LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  SELECT CASE
    WHEN v IS NULL OR v <= 0 THEN NULL
    WHEN v >= 1e9 THEN '$' || trim(to_char(round(v / 1e9, 1), 'FM999990.0')) || 'B'
    WHEN v >= 1e6 THEN '$' || trim(to_char(round(v / 1e6, 1), 'FM999990.0')) || 'M'
    WHEN v >= 1e4 THEN '$' || trim(to_char(round(v / 1e3), 'FM999990')) || 'K'
    ELSE '$' || trim(to_char(round(v), 'FM999,999'))
  END;
$$;

-- STOCK Act ranges come as «1001.0» (lower bound) or «$1,001 - $15,000» → «$1K–$15K»
CREATE OR REPLACE FUNCTION public.push_congress_amount(label text)
RETURNS text LANGUAGE plpgsql IMMUTABLE SET search_path = public AS $$
DECLARE
  lo numeric;
BEGIN
  IF label IS NULL OR btrim(label) = '' THEN RETURN NULL; END IF;
  lo := NULLIF(regexp_replace(split_part(label, '-', 1), '[^0-9.]', '', 'g'), '')::numeric;
  IF lo IS NULL THEN RETURN NULL; END IF;
  RETURN CASE
    WHEN lo < 15001 THEN '$1K–$15K'
    WHEN lo < 50001 THEN '$15K–$50K'
    WHEN lo < 100001 THEN '$50K–$100K'
    WHEN lo < 250001 THEN '$100K–$250K'
    WHEN lo < 500001 THEN '$250K–$500K'
    WHEN lo < 1000001 THEN '$500K–$1M'
    WHEN lo < 5000001 THEN '$1M–$5M'
    WHEN lo < 25000001 THEN '$5M–$25M'
    WHEN lo < 50000001 THEN '$25M–$50M'
    ELSE 'מעל $50M'
  END;
EXCEPTION WHEN others THEN
  RETURN NULL;
END;
$$;

-- The most senior role in the filing, in Hebrew; unknown / «See Remarks» → NULL (left out)
CREATE OR REPLACE FUNCTION public.push_insider_role_he(role text)
RETURNS text LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  SELECT CASE
    WHEN role IS NULL OR btrim(role) = '' THEN NULL
    WHEN role ~* '(\mCEO\M|chief executive)' THEN 'מנכ״ל'
    WHEN role ~* '(\mCFO\M|chief financial)' THEN 'סמנכ״ל כספים'
    WHEN role ~* '(\mCOO\M|chief operating)' THEN 'סמנכ״ל תפעול'
    WHEN role ~* '(\mCTO\M|chief technology)' THEN 'סמנכ״ל טכנולוגיות'
    WHEN role ~* 'chair' THEN 'יו״ר'
    WHEN role ~* 'president' THEN 'נשיא'
    WHEN role ~* 'chief accounting' THEN 'חשב'
    WHEN role ~* '(\mCLO\M|general counsel|chief legal)' THEN 'יועץ משפטי'
    WHEN role ~* '(\mVP\M|vice president)' THEN 'סמנכ״ל'
    WHEN role ~* 'director' THEN 'דירקטור'
    WHEN role ~* '10%' THEN 'בעל מניות עיקרי'
    ELSE NULL
  END;
$$;

CREATE OR REPLACE FUNCTION public.notify_followed_congress_trade()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_txn   TEXT;
  v_title TEXT;
  v_body  TEXT;
  v_feed_title TEXT;
  v_feed_body  TEXT;
  v_article TEXT;
  v_action_he TEXT;
  v_rows integer;
  v_sent integer := 0;
BEGIN
  v_txn := lower(COALESCE(NEW.transaction_type, ''));
  IF v_txn NOT IN ('buy', 'sell') THEN
    RETURN NEW;
  END IF;

  IF NEW.filed_at IS NULL OR NEW.filed_at < NOW() - INTERVAL '14 days' THEN
    RETURN NEW;
  END IF;

  v_action_he := CASE WHEN v_txn = 'sell' THEN 'מכירת' ELSE 'רכישת' END;
  v_article := 'dpct:' || COALESCE(NEW.external_id, NEW.id::text);
  -- Followed: «פוליטיקאי שאתה עוקב אחריו ביצע רכישה» / «Nancy Pelosi רכש מניות NVDA בהיקף $1K–$15K»
  v_title := '👁️ ' || 'פוליטיקאי שאתה עוקב אחריו ביצע ' || CASE WHEN v_txn = 'sell' THEN 'מכירה' ELSE 'רכישה' END;
  v_body :=
    public.push_notification_ltr(COALESCE(NULLIF(btrim(NEW.politician_name), ''), 'חבר קונגרס'))
    || CASE WHEN v_txn = 'sell' THEN ' מכר' ELSE ' רכש' END
    || ' מניות ' || public.push_notification_ltr(upper(COALESCE(NEW.ticker, '')))
    || COALESCE(' בהיקף ' || public.push_notification_ltr(public.push_congress_amount(NEW.amount_label)), '');
  -- Feed: «רכישה בקונגרס ב־NVDA» / «Nancy Pelosi רכש מניות בהיקף $1K–$15K»
  v_feed_title := '👁️ ' || CASE WHEN v_txn = 'sell' THEN 'מכירה' ELSE 'רכישה' END || ' בקונגרס ב־'
    || public.push_notification_ltr(upper(COALESCE(NEW.ticker, '')));
  v_feed_body :=
    public.push_notification_ltr(COALESCE(NULLIF(btrim(NEW.politician_name), ''), 'חבר קונגרס'))
    || CASE WHEN v_txn = 'sell' THEN ' מכר' ELSE ' רכש' END || ' מניות'
    || COALESCE(' בהיקף ' || public.push_notification_ltr(public.push_congress_amount(NEW.amount_label)), '');

  INSERT INTO public.pending_notifications (
    user_id, title, body, data, notification_type, article_id
  )
  SELECT DISTINCT ON (f.user_id)
    f.user_id,
    v_title,
    v_body,
    jsonb_build_object(
      'type', 'dark_pool_person_trade',
      'person_id', f.person_id,
      'person_kind', 'politician',
      'person_name', COALESCE(NULLIF(btrim(f.name), ''), NEW.politician_name),
      'ticker', NEW.ticker,
      'transaction_type', v_txn,
      'trade_id', NEW.id::text
    ),
    'dark_pool_person_trade',
    v_article
  FROM public.dark_pool_followed_investors f
  INNER JOIN public.device_tokens dt ON dt.user_id = f.user_id AND dt.is_active = true
  LEFT JOIN public.user_notification_settings uns ON uns.user_id = f.user_id
  WHERE f.kind = 'politician'
    AND COALESCE(uns.notifications_enabled, true)
    AND (
      f.person_id = NEW.politician_id
      OR (
        NULLIF(btrim(COALESCE(NEW.politician_name, '')), '') IS NOT NULL
        AND lower(btrim(f.name)) = lower(btrim(NEW.politician_name))
      )
      OR EXISTS (
        SELECT 1
        FROM public.dark_pool_congress_trades alias
        WHERE alias.politician_id = f.person_id
          AND NULLIF(btrim(COALESCE(NEW.politician_name, '')), '') IS NOT NULL
          AND lower(btrim(alias.politician_name)) = lower(btrim(NEW.politician_name))
        LIMIT 1
      )
    )
    AND NOT EXISTS (
      SELECT 1
      FROM public.pending_notifications pn
      WHERE pn.user_id = f.user_id
        AND pn.notification_type = 'dark_pool_person_trade'
        AND pn.article_id = v_article
    )
  ORDER BY f.user_id, f.created_at DESC;

  GET DIAGNOSTICS v_rows = ROW_COUNT;
  v_sent := v_sent + COALESCE(v_rows, 0);

  IF NULLIF(btrim(COALESCE(NEW.politician_id, '')), '') IS NOT NULL THEN
    v_sent := v_sent + public.enqueue_insider_feed_trade(
      v_article,
      v_feed_title,
      v_feed_body,
      jsonb_build_object(
        'type', 'dark_pool_feed_trade',
        'person_id', NEW.politician_id,
        'person_kind', 'politician',
        'person_name', NEW.politician_name,
        'ticker', NEW.ticker,
        'transaction_type', v_txn,
        'trade_id', NEW.id::text
      )
    );
  END IF;

  IF v_sent > 0 THEN
    PERFORM public.invoke_process_pending_notifications_best_effort();
  END IF;

  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.notify_followed_insider_buy()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_code TEXT;
  v_txn  TEXT;
  v_title TEXT;
  v_body  TEXT;
  v_feed_title TEXT;
  v_feed_body  TEXT;
  v_article TEXT;
  v_name TEXT;
  v_person_key TEXT;
  v_action_he TEXT;
  v_rows integer;
  v_sent integer := 0;
BEGIN
  v_code := upper(COALESCE(NEW.transaction_type, ''));
  IF v_code NOT IN ('P', 'S') THEN
    RETURN NEW;
  END IF;

  IF NEW.filed_at IS NULL OR NEW.filed_at < NOW() - INTERVAL '14 days' THEN
    RETURN NEW;
  END IF;

  v_name := btrim(COALESCE(NEW.insider_name, ''));
  IF v_name = '' THEN
    RETURN NEW;
  END IF;

  v_txn := CASE WHEN v_code = 'S' THEN 'sell' ELSE 'buy' END;
  v_action_he := CASE WHEN v_code = 'S' THEN 'מכירת' ELSE 'רכישת' END;
  v_person_key := upper(COALESCE(NEW.ticker, '')) || ':' || v_name;
  v_article := 'dpi:' || COALESCE(NEW.source, 'src') || ':' || COALESCE(NEW.external_id, NEW.id::text);
  -- Followed: «אינסיידר שאתה עוקב אחריו ביצע רכישה» / «Jensen Huang רכש מניות NVDA בהיקף $2.4M»
  v_title := '👁️ ' || 'אינסיידר שאתה עוקב אחריו ביצע ' || CASE WHEN v_code = 'S' THEN 'מכירה' ELSE 'רכישה' END;
  v_body :=
    public.push_notification_ltr(v_name)
    || CASE WHEN v_code = 'S' THEN ' מכר' ELSE ' רכש' END
    || ' מניות ' || public.push_notification_ltr(upper(COALESCE(NEW.ticker, '')))
    || CASE WHEN COALESCE(NEW.value, 0) > 0
         THEN ' בהיקף ' || public.push_notification_ltr(public.push_usd_compact(NEW.value))
         ELSE '' END;
  -- Feed: «רכישת אינסיידר ב־NVDA» / «Jensen Huang (מנכ״ל) רכש מניות בהיקף $2.4M»
  v_feed_title := '👁️ ' || CASE WHEN v_code = 'S' THEN 'מכירת' ELSE 'רכישת' END || ' אינסיידר ב־'
    || public.push_notification_ltr(upper(COALESCE(NEW.ticker, '')));
  v_feed_body :=
    public.push_notification_ltr(v_name)
    || COALESCE(' (' || public.push_insider_role_he(NEW.insider_role) || ')', '')
    || CASE WHEN v_code = 'S' THEN ' מכר' ELSE ' רכש' END || ' מניות'
    || CASE WHEN COALESCE(NEW.value, 0) > 0
         THEN ' בהיקף ' || public.push_notification_ltr(public.push_usd_compact(NEW.value))
         ELSE '' END;

  INSERT INTO public.pending_notifications (
    user_id, title, body, data, notification_type, article_id
  )
  SELECT DISTINCT ON (f.user_id)
    f.user_id,
    v_title,
    v_body,
    jsonb_build_object(
      'type', 'dark_pool_person_trade',
      'person_id', f.person_id,
      'person_kind', 'insider',
      'person_name', COALESCE(NULLIF(btrim(f.name), ''), v_name),
      'ticker', NEW.ticker,
      'transaction_type', v_txn,
      'trade_id', NEW.id::text
    ),
    'dark_pool_person_trade',
    v_article
  FROM public.dark_pool_followed_investors f
  INNER JOIN public.device_tokens dt ON dt.user_id = f.user_id AND dt.is_active = true
  LEFT JOIN public.user_notification_settings uns ON uns.user_id = f.user_id
  WHERE f.kind = 'insider'
    AND COALESCE(uns.notifications_enabled, true)
    AND (
      f.person_id = v_person_key
      OR f.person_id = NEW.ticker || ':' || v_name
      OR (
        lower(btrim(f.name)) = lower(v_name)
        AND (f.ticker IS NULL OR f.ticker = '' OR upper(f.ticker) = upper(NEW.ticker))
      )
    )
    AND NOT EXISTS (
      SELECT 1
      FROM public.pending_notifications pn
      WHERE pn.user_id = f.user_id
        AND pn.notification_type = 'dark_pool_person_trade'
        AND pn.article_id = v_article
    )
  ORDER BY f.user_id, f.created_at DESC;

  GET DIAGNOSTICS v_rows = ROW_COUNT;
  v_sent := v_sent + COALESCE(v_rows, 0);

  v_sent := v_sent + public.enqueue_insider_feed_trade(
    v_article,
    v_feed_title,
    v_feed_body,
    jsonb_build_object(
      'type', 'dark_pool_feed_trade',
      'person_id', v_person_key,
      'person_kind', 'insider',
      'person_name', v_name,
      'ticker', NEW.ticker,
      'transaction_type', v_txn,
      'trade_id', NEW.id::text
    )
  );

  IF v_sent > 0 THEN
    PERFORM public.invoke_process_pending_notifications_best_effort();
  END IF;

  RETURN NEW;
END;
$function$;

CREATE OR REPLACE FUNCTION public.notify_followed_fund_13f()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_title TEXT;
  v_body  TEXT;
  v_buy_ticker TEXT;
  v_buy_value numeric;
  v_article TEXT;
  v_name TEXT;
  v_old_date DATE;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    v_old_date := OLD.last_filing_date;
  ELSE
    v_old_date := NULL;
  END IF;

  IF NEW.last_filing_date IS NULL THEN
    RETURN NEW;
  END IF;

  -- רק כשמועד הדיווח מתקדם (לא רענון אחזקות לאותו filing)
  IF v_old_date IS NOT NULL AND NEW.last_filing_date <= v_old_date THEN
    RETURN NEW;
  END IF;

  -- מונע ספאם מסנכרון היסטורי ישן
  IF NEW.last_filing_date < (CURRENT_DATE - INTERVAL '60 days') THEN
    RETURN NEW;
  END IF;

  v_name := COALESCE(
    NULLIF(btrim(NEW.manager_name), ''),
    NULLIF(btrim(NEW.name), ''),
    'קרן'
  );
  v_article := 'dpf13f:' || NEW.cik || ':' || NEW.last_filing_date::text;
  -- Followed: «👁️ קרן שאתה עוקב אחריה ביצעה רכישה» / «בתיק של Warren Buffett: רכישת מניות LEN בהיקף $937.7M»
  -- (the name is a manager or a company — the verb isn't tied to it, so no gender clash)
  -- The biggest increase vs the previous quarter (holdings are written before last_filing_date moves)
  SELECT cur.ticker, cur.value_usd - COALESCE(prev.value_usd, 0)
    INTO v_buy_ticker, v_buy_value
  FROM public.dark_pool_fund_holdings cur
  LEFT JOIN public.dark_pool_fund_holdings prev
    ON prev.fund_cik = cur.fund_cik
   AND prev.ticker = cur.ticker
   AND prev.filing_date = (
     SELECT max(p2.filing_date) FROM public.dark_pool_fund_holdings p2
     WHERE p2.fund_cik = cur.fund_cik AND p2.filing_date < NEW.last_filing_date
   )
  WHERE cur.fund_cik = NEW.cik
    AND cur.filing_date = NEW.last_filing_date
    AND COALESCE(cur.shares, 0) > COALESCE(prev.shares, 0)
    AND NULLIF(btrim(COALESCE(cur.ticker, '')), '') IS NOT NULL
  ORDER BY cur.value_usd - COALESCE(prev.value_usd, 0) DESC NULLS LAST
  LIMIT 1;

  IF v_buy_ticker IS NOT NULL THEN
    v_title := '👁️ קרן שאתה עוקב אחריה ביצעה רכישה';
    v_body :=
      'בתיק של ' || public.push_notification_ltr(v_name)
      || ': רכישת מניות ' || public.push_notification_ltr(upper(v_buy_ticker))
      || CASE WHEN COALESCE(v_buy_value, 0) > 0
           THEN ' בהיקף ' || public.push_notification_ltr(public.push_usd_compact(v_buy_value))
           ELSE '' END;
  ELSE
    v_title := '👁️ קרן שאתה עוקב אחריה הגישה דיווח 13F';
    v_body := 'בתיק של ' || public.push_notification_ltr(v_name) || ': דיווח רבעוני חדש'
      || CASE WHEN COALESCE(NEW.last_value_usd, 0) > 0
           THEN ' בשווי כולל של ' || public.push_notification_ltr(public.push_usd_compact(NEW.last_value_usd))
           ELSE '' END;
  END IF;

  INSERT INTO public.pending_notifications (
    user_id, title, body, data, notification_type, article_id
  )
  SELECT DISTINCT ON (f.user_id)
    f.user_id,
    v_title,
    v_body,
    jsonb_build_object(
      'type', 'dark_pool_fund_13f',
      'person_id', f.person_id,
      'person_kind', 'fund_manager',
      'person_name', COALESCE(NULLIF(btrim(f.name), ''), v_name),
      'cik', NEW.cik,
      'filing_date', NEW.last_filing_date::text,
      'transaction_type', '13f'
    ),
    'dark_pool_fund_13f',
    v_article
  FROM public.dark_pool_followed_investors f
  INNER JOIN public.device_tokens dt ON dt.user_id = f.user_id AND dt.is_active = true
  LEFT JOIN public.user_notification_settings uns ON uns.user_id = f.user_id
  WHERE f.kind = 'fund_manager'
    AND f.person_id = NEW.cik
    AND COALESCE(uns.notifications_enabled, true)
    AND NOT EXISTS (
      SELECT 1
      FROM public.pending_notifications pn
      WHERE pn.user_id = f.user_id
        AND pn.notification_type IN ('dark_pool_fund_13f', 'dark_pool_person_trade')
        AND pn.article_id = v_article
    )
  ORDER BY f.user_id, f.created_at DESC;

  IF FOUND THEN
    PERFORM public.invoke_process_pending_notifications_best_effort();
  END IF;

  RETURN NEW;
END;
$function$;
