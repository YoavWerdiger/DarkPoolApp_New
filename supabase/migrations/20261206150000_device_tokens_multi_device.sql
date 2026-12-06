-- Push tokens: a user may have several devices (phone + tablet, iOS + Android, a simulator…).
-- claim_device_push_token used to deactivate EVERY other token of the user, so whichever device
-- registered last was the only one getting pushes — opening the app on a second device silently
-- turned notifications off on the first.
-- Now: a token still belongs to one account (other accounts' rows for it are deactivated), and the
-- user's older token is deactivated only when it's the SAME device (reinstall → new token, same device_id).

CREATE OR REPLACE FUNCTION public.claim_device_push_token(
  p_expo_push_token text,
  p_device_id text DEFAULT NULL::text,
  p_platform text DEFAULT NULL::text,
  p_app_version text DEFAULT NULL::text
)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  v_uid uuid := auth.uid();
  v_existing_id uuid;
BEGIN
  IF v_uid IS NULL OR coalesce(trim(p_expo_push_token), '') = '' THEN
    RETURN false;
  END IF;

  -- The token moves to this account
  UPDATE public.device_tokens
  SET is_active = false,
      updated_at = timezone('utc', now())
  WHERE expo_push_token = p_expo_push_token
    AND user_id IS DISTINCT FROM v_uid
    AND is_active = true;

  -- Same physical device, new token (reinstall) — retire the old one only
  IF coalesce(trim(p_device_id), '') <> '' THEN
    UPDATE public.device_tokens
    SET is_active = false,
        updated_at = timezone('utc', now())
    WHERE user_id = v_uid
      AND device_id = p_device_id
      AND expo_push_token IS DISTINCT FROM p_expo_push_token
      AND is_active = true;
  END IF;

  SELECT id INTO v_existing_id
  FROM public.device_tokens
  WHERE user_id = v_uid
    AND expo_push_token = p_expo_push_token
  LIMIT 1;

  IF v_existing_id IS NOT NULL THEN
    UPDATE public.device_tokens
    SET is_active = true,
        device_id = COALESCE(p_device_id, device_id),
        platform = COALESCE(p_platform, platform),
        app_version = COALESCE(p_app_version, app_version),
        updated_at = timezone('utc', now())
    WHERE id = v_existing_id;
  ELSE
    INSERT INTO public.device_tokens (
      user_id, expo_push_token, device_id, platform, app_version, is_active
    ) VALUES (
      v_uid, p_expo_push_token, p_device_id, p_platform, p_app_version, true
    );
  END IF;

  RETURN true;
EXCEPTION
  WHEN unique_violation THEN
    UPDATE public.device_tokens
    SET is_active = false,
        updated_at = timezone('utc', now())
    WHERE expo_push_token = p_expo_push_token
      AND user_id IS DISTINCT FROM v_uid
      AND is_active = true;

    INSERT INTO public.device_tokens (
      user_id, expo_push_token, device_id, platform, app_version, is_active
    ) VALUES (
      v_uid, p_expo_push_token, p_device_id, p_platform, p_app_version, true
    )
    ON CONFLICT (user_id, expo_push_token) DO UPDATE
    SET is_active = true,
        device_id = COALESCE(EXCLUDED.device_id, public.device_tokens.device_id),
        platform = COALESCE(EXCLUDED.platform, public.device_tokens.platform),
        app_version = COALESCE(EXCLUDED.app_version, public.device_tokens.app_version),
        updated_at = timezone('utc', now());

    RETURN true;
  WHEN OTHERS THEN
    RAISE WARNING 'claim_device_push_token failed: %', SQLERRM;
    RETURN false;
END;
$function$;
