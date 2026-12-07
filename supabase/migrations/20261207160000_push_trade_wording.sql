-- Push wording for trades and 13F, two kinds, in the recipient's language (he / en / ar):
--   Followed (Explore): «👁️ אינסיידר שאתה עוקב אחריו ביצע רכישה» / «Jensen Huang רכש מניות NVDA בהיקף $2.4M»
--   Feed: «👁️ רכישת אינסיידר ב־NVDA» / «Jensen Huang (מנכ״ל) רכש מניות בהיקף $2.4M»
--   Fund: «👁️ קרן שאתה עוקב אחריה ביצעה רכישה» / «בתיק של Warren Buffett: רכישת מניות LEN בהיקף $937.7M»
-- No «·» separators; names / tickers / amounts LTR-isolated; compact amounts; clean congress ranges.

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
    ELSE '$50M+'
  END;
EXCEPTION WHEN others THEN
  RETURN NULL;
END;
$$;



-- The most senior role in the filing, per language; unknown / «See Remarks» → NULL (left out)
CREATE OR REPLACE FUNCTION public.push_insider_role(role text, lang text)
RETURNS text LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  SELECT CASE
    WHEN role IS NULL OR btrim(role) = '' THEN NULL
    WHEN role ~* '(\mCEO\M|chief executive)' THEN CASE lang WHEN 'en' THEN 'CEO' WHEN 'ar' THEN 'الرئيس التنفيذي' ELSE 'מנכ״ל' END
    WHEN role ~* '(\mCFO\M|chief financial)' THEN CASE lang WHEN 'en' THEN 'CFO' WHEN 'ar' THEN 'المدير المالي' ELSE 'סמנכ״ל כספים' END
    WHEN role ~* '(\mCOO\M|chief operating)' THEN CASE lang WHEN 'en' THEN 'COO' WHEN 'ar' THEN 'مدير العمليات' ELSE 'סמנכ״ל תפעול' END
    WHEN role ~* '(\mCTO\M|chief technology)' THEN CASE lang WHEN 'en' THEN 'CTO' WHEN 'ar' THEN 'مدير التكنولوجيا' ELSE 'סמנכ״ל טכנולוגיות' END
    WHEN role ~* 'chair' THEN CASE lang WHEN 'en' THEN 'Chair' WHEN 'ar' THEN 'رئيس مجلس الإدارة' ELSE 'יו״ר' END
    WHEN role ~* 'president' THEN CASE lang WHEN 'en' THEN 'President' WHEN 'ar' THEN 'الرئيس' ELSE 'נשיא' END
    WHEN role ~* 'chief accounting' THEN CASE lang WHEN 'en' THEN 'CAO' WHEN 'ar' THEN 'المدير المحاسبي' ELSE 'חשב' END
    WHEN role ~* '(\mCLO\M|general counsel|chief legal)' THEN CASE lang WHEN 'en' THEN 'General Counsel' WHEN 'ar' THEN 'المستشار القانوني' ELSE 'יועץ משפטי' END
    WHEN role ~* '(\mVP\M|vice president)' THEN CASE lang WHEN 'en' THEN 'VP' WHEN 'ar' THEN 'نائب الرئيس' ELSE 'סמנכ״ל' END
    WHEN role ~* 'director' THEN CASE lang WHEN 'en' THEN 'Director' WHEN 'ar' THEN 'عضو مجلس الإدارة' ELSE 'דירקטור' END
    WHEN role ~* '10%' THEN CASE lang WHEN 'en' THEN '10% owner' WHEN 'ar' THEN 'مساهم رئيسي' ELSE 'בעל מניות עיקרי' END
    ELSE NULL
  END;
$$;

-- Push title / body for trades and 13F in the recipient's language.
-- ctx: kind (insider|politician|fund), audience (followed|feed), side (buy|sell|filing), name, role, ticker, amount
-- Names, tickers and amounts are LTR-isolated (push_notification_ltr) so they don't flip inside Hebrew / Arabic.
CREATE OR REPLACE FUNCTION public.push_trade_text(p_lang text, p_part text, ctx jsonb)
RETURNS text LANGUAGE plpgsql IMMUTABLE SET search_path = public AS $$
DECLARE
  lang text := CASE WHEN p_lang IN ('he', 'en', 'ar') THEN p_lang ELSE 'he' END;
  kind text := ctx->>'kind';
  aud text := COALESCE(ctx->>'audience', 'followed');
  side text := COALESCE(ctx->>'side', 'buy');
  sell boolean := (ctx->>'side') = 'sell';
  nm text := public.push_notification_ltr(COALESCE(NULLIF(ctx->>'name', ''),
               CASE lang WHEN 'en' THEN 'Member of Congress' WHEN 'ar' THEN 'عضو في الكونغرس' ELSE 'חבר קונגרס' END));
  tk text := public.push_notification_ltr(ctx->>'ticker');
  amt text := NULLIF(ctx->>'amount', '');
  role text := public.push_insider_role(ctx->>'role', lang);
  eye text := '👁️ ';
BEGIN
  IF p_part = 'title' THEN
    IF kind = 'fund' THEN
      RETURN eye || CASE
        WHEN side = 'filing' THEN CASE lang WHEN 'en' THEN 'A fund you follow filed a 13F' WHEN 'ar' THEN 'صندوق تتابعه قدّم تقرير 13F' ELSE 'קרן שאתה עוקב אחריה הגישה דיווח 13F' END
        ELSE CASE lang WHEN 'en' THEN 'A fund you follow made a purchase' WHEN 'ar' THEN 'صندوق تتابعه نفّذ عملية شراء' ELSE 'קרן שאתה עוקב אחריה ביצעה רכישה' END
      END;
    END IF;
    IF aud = 'followed' THEN
      RETURN eye || CASE lang
        WHEN 'en' THEN CASE WHEN kind = 'politician' THEN 'A politician' ELSE 'An insider' END || ' you follow made a ' || CASE WHEN sell THEN 'sale' ELSE 'purchase' END
        WHEN 'ar' THEN CASE WHEN kind = 'politician' THEN 'سياسي' ELSE 'مطّلع' END || ' تتابعه نفّذ عملية ' || CASE WHEN sell THEN 'بيع' ELSE 'شراء' END
        ELSE CASE WHEN kind = 'politician' THEN 'פוליטיקאי' ELSE 'אינסיידר' END || ' שאתה עוקב אחריו ביצע ' || CASE WHEN sell THEN 'מכירה' ELSE 'רכישה' END
      END;
    END IF;
    -- feed
    RETURN eye || CASE lang
      WHEN 'en' THEN CASE WHEN kind = 'politician' THEN 'Congress ' ELSE 'Insider ' END || CASE WHEN sell THEN 'sale' ELSE 'purchase' END || ' in ' || tk
      WHEN 'ar' THEN CASE WHEN sell THEN 'بيع' ELSE 'شراء' END || CASE WHEN kind = 'politician' THEN ' في الكونغرس' ELSE ' من مطّلع' END || ' على ' || tk
      ELSE CASE WHEN kind = 'politician' THEN CASE WHEN sell THEN 'מכירה' ELSE 'רכישה' END || ' בקונגרס ב־' ELSE CASE WHEN sell THEN 'מכירת' ELSE 'רכישת' END || ' אינסיידר ב־' END || tk
    END;
  END IF;

  -- body
  IF kind = 'fund' THEN
    IF side = 'filing' THEN
      RETURN CASE lang
        WHEN 'en' THEN nm || '''s portfolio: new quarterly filing' || COALESCE(' worth ' || public.push_notification_ltr(amt), '')
        WHEN 'ar' THEN 'في محفظة ' || nm || ': تقرير ربع سنوي جديد' || COALESCE(' بقيمة إجمالية ' || public.push_notification_ltr(amt), '')
        ELSE 'בתיק של ' || nm || ': דיווח רבעוני חדש' || COALESCE(' בשווי כולל של ' || public.push_notification_ltr(amt), '')
      END;
    END IF;
    RETURN CASE lang
      WHEN 'en' THEN nm || '''s portfolio: bought ' || tk || ' shares' || COALESCE(' worth ' || public.push_notification_ltr(amt), '')
      WHEN 'ar' THEN 'في محفظة ' || nm || ': شراء أسهم ' || tk || COALESCE(' بقيمة ' || public.push_notification_ltr(amt), '')
      ELSE 'בתיק של ' || nm || ': רכישת מניות ' || tk || COALESCE(' בהיקף ' || public.push_notification_ltr(amt), '')
    END;
  END IF;

  RETURN CASE lang
    WHEN 'en' THEN nm || CASE WHEN aud = 'feed' THEN COALESCE(' (' || role || ')', '') ELSE '' END
      || CASE WHEN sell THEN ' sold ' ELSE ' bought ' END
      || CASE WHEN aud = 'feed' THEN 'shares' ELSE tk || ' shares' END
      || COALESCE(' worth ' || public.push_notification_ltr(amt), '')
    WHEN 'ar' THEN nm || CASE WHEN aud = 'feed' THEN COALESCE(' (' || role || ')', '') ELSE '' END
      || CASE WHEN sell THEN ' باع ' ELSE ' اشترى ' END
      || CASE WHEN aud = 'feed' THEN 'أسهمًا' ELSE 'أسهم ' || tk END
      || COALESCE(' بقيمة ' || public.push_notification_ltr(amt), '')
    ELSE nm || CASE WHEN aud = 'feed' THEN COALESCE(' (' || role || ')', '') ELSE '' END
      || CASE WHEN sell THEN ' מכר' ELSE ' רכש' END
      || CASE WHEN aud = 'feed' THEN ' מניות' ELSE ' מניות ' || tk END
      || COALESCE(' בהיקף ' || public.push_notification_ltr(amt), '')
  END;
END;
$$;

-- The app's language on the device row — pushes are written in it (he default)
ALTER TABLE public.device_tokens ADD COLUMN IF NOT EXISTS language text NOT NULL DEFAULT 'he';
ALTER TABLE public.device_tokens DROP CONSTRAINT IF EXISTS device_tokens_language_check;
ALTER TABLE public.device_tokens ADD CONSTRAINT device_tokens_language_check CHECK (language IN ('he', 'en', 'ar'));

CREATE OR REPLACE FUNCTION public.set_device_push_language(p_language text)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  UPDATE public.device_tokens
     SET language = CASE WHEN p_language IN ('he', 'en', 'ar') THEN p_language ELSE 'he' END
   WHERE user_id = auth.uid();
$$;
REVOKE ALL ON FUNCTION public.set_device_push_language(text) FROM public;
GRANT EXECUTE ON FUNCTION public.set_device_push_language(text) TO authenticated;

-- Feed trades: same audience as enqueue_insider_feed_trade, texts per recipient language
CREATE OR REPLACE FUNCTION public.enqueue_insider_feed_trade_ctx(p_article text, p_ctx jsonb, p_data jsonb)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_count integer;
BEGIN
  INSERT INTO public.pending_notifications (
    user_id, title, body, data, notification_type, article_id
  )
  SELECT DISTINCT ON (uns.user_id)
    uns.user_id,
    public.push_trade_text(COALESCE(dt.language, 'he'), 'title', p_ctx),
    public.push_trade_text(COALESCE(dt.language, 'he'), 'body', p_ctx),
    p_data,
    'dark_pool_feed_trade',
    p_article
  FROM public.user_notification_settings uns
  INNER JOIN public.device_tokens dt
    ON dt.user_id = uns.user_id AND dt.is_active = true
  WHERE uns.insider_feed_alerts IS TRUE
    AND COALESCE(uns.notifications_enabled, true)
    AND NOT EXISTS (
      SELECT 1
      FROM public.pending_notifications pn
      WHERE pn.user_id = uns.user_id
        AND pn.article_id = p_article
    )
  ORDER BY uns.user_id;

  GET DIAGNOSTICS v_count = ROW_COUNT;
  RETURN COALESCE(v_count, 0);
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
  v_ctx jsonb;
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

  v_action_he := CASE WHEN v_txn = 'sell' THEN 'מכירה' ELSE 'רכישה' END;
  v_article := 'dpct:' || COALESCE(NEW.external_id, NEW.id::text);
  -- Texts are built per recipient language (push_trade_text) from this context
  v_ctx := jsonb_build_object(
    'kind', 'politician', 'side', v_txn,
    'name', COALESCE(NULLIF(btrim(NEW.politician_name), ''), ''),
    'ticker', upper(COALESCE(NEW.ticker, '')),
    'amount', public.push_congress_amount(NEW.amount_label)
  );

  INSERT INTO public.pending_notifications (
    user_id, title, body, data, notification_type, article_id
  )
  SELECT DISTINCT ON (f.user_id)
    f.user_id,
    public.push_trade_text(COALESCE(dt.language, 'he'), 'title', v_ctx || '{"audience":"followed"}'),
    public.push_trade_text(COALESCE(dt.language, 'he'), 'body', v_ctx || '{"audience":"followed"}'),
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
    v_sent := v_sent + public.enqueue_insider_feed_trade_ctx(
      v_article,
      v_ctx || jsonb_build_object('audience', 'feed'),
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
  v_ctx jsonb;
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
  v_action_he := CASE WHEN v_code = 'S' THEN 'מכירה' ELSE 'רכישה' END;
  v_person_key := upper(COALESCE(NEW.ticker, '')) || ':' || v_name;
  v_article := 'dpi:' || COALESCE(NEW.source, 'src') || ':' || COALESCE(NEW.external_id, NEW.id::text);
  v_ctx := jsonb_build_object(
    'kind', 'insider', 'side', v_txn,
    'name', v_name,
    'role', NEW.insider_role,
    'ticker', upper(COALESCE(NEW.ticker, '')),
    'amount', public.push_usd_compact(NEW.value)
  );

  INSERT INTO public.pending_notifications (
    user_id, title, body, data, notification_type, article_id
  )
  SELECT DISTINCT ON (f.user_id)
    f.user_id,
    public.push_trade_text(COALESCE(dt.language, 'he'), 'title', v_ctx || '{"audience":"followed"}'),
    public.push_trade_text(COALESCE(dt.language, 'he'), 'body', v_ctx || '{"audience":"followed"}'),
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

  v_sent := v_sent + public.enqueue_insider_feed_trade_ctx(
    v_article,
    v_ctx || jsonb_build_object('audience', 'feed'),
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
  v_ctx jsonb;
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

  v_ctx := jsonb_build_object(
    'kind', 'fund', 'audience', 'followed',
    'side', CASE WHEN v_buy_ticker IS NOT NULL THEN 'buy' ELSE 'filing' END,
    'name', v_name,
    'ticker', upper(COALESCE(v_buy_ticker, '')),
    'amount', CASE WHEN v_buy_ticker IS NOT NULL THEN public.push_usd_compact(v_buy_value)
                   ELSE public.push_usd_compact(NEW.last_value_usd) END
  );

  INSERT INTO public.pending_notifications (
    user_id, title, body, data, notification_type, article_id
  )
  SELECT DISTINCT ON (f.user_id)
    f.user_id,
    public.push_trade_text(COALESCE(dt.language, 'he'), 'title', v_ctx),
    public.push_trade_text(COALESCE(dt.language, 'he'), 'body', v_ctx),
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
