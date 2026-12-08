-- Automatic 24h welcome trial for every new signup, switchable by the admin without touching running trials.
ALTER TABLE public.app_settings ADD COLUMN IF NOT EXISTS signup_trial_enabled boolean NOT NULL DEFAULT true;
ALTER TABLE public.app_settings ADD COLUMN IF NOT EXISTS signup_trial_code text NOT NULL DEFAULT 'BEMVINDO24H';
INSERT INTO public.trial_codes(code, trial_days, blocked_message)
VALUES ('BEMVINDO24H', 1, 'Seu teste grátis de 24 horas terminou. Para continuar usando o MotionMRO, adquira um plano.')
ON CONFLICT (code) DO NOTHING;

CREATE OR REPLACE FUNCTION public.public_app_settings()
RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public
AS $$
  SELECT jsonb_build_object('sales_enabled', s.sales_enabled, 'render_url', s.render_url, 'model', s.model, 'prices', s.prices,
    'signup_trial_enabled', s.signup_trial_enabled,
    'signup_trial_code', CASE WHEN s.signup_trial_enabled THEN s.signup_trial_code ELSE '' END)
  FROM public.app_settings AS s WHERE s.id = true;
$$;
REVOKE ALL ON FUNCTION public.public_app_settings() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.public_app_settings() TO anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.claim_desktop_trial(p_user uuid, p_code text, p_ip text)
RETURNS timestamptz LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE c public.trial_codes; l public.desktop_licenses; s public.app_settings; v timestamptz; born timestamptz;
BEGIN
  SELECT * INTO c FROM public.trial_codes WHERE code = upper(trim(p_code)) AND enabled FOR UPDATE;
  IF c.id IS NULL THEN RAISE EXCEPTION 'Código inválido ou desativado'; END IF;
  SELECT * INTO s FROM public.app_settings WHERE id = true;
  IF c.code = upper(s.signup_trial_code) THEN
    IF NOT s.signup_trial_enabled THEN RAISE EXCEPTION 'O teste grátis está desativado. Ative um plano para usar o MotionMRO.'; END IF;
    SELECT created_at INTO born FROM public.profiles WHERE id = p_user;
    IF born IS NULL OR born < now() - interval '7 days' THEN RAISE EXCEPTION 'O teste grátis de boas-vindas vale apenas para cadastros novos'; END IF;
  END IF;
  SELECT * INTO l FROM public.desktop_licenses WHERE user_id = p_user FOR UPDATE;
  IF l.user_id IS NOT NULL AND l.trial_code_id IS NULL AND l.enabled AND (l.plan_type = 'vitalicio' OR l.expires_at > now()) THEN
    RAISE EXCEPTION 'Você já tem um plano ativo';
  END IF;
  INSERT INTO public.trial_claims(user_id, code_id, ip_hash) VALUES (p_user, c.id, p_ip);
  v := now() + make_interval(days => greatest(1, least(c.trial_days, 365)));
  INSERT INTO public.desktop_licenses(user_id, enabled, plan_type, expires_at, access_status, block_reason, trial_code_id)
  VALUES (p_user, true, 'mensal', v, 'active', '', c.id)
  ON CONFLICT (user_id) DO UPDATE SET enabled = true, plan_type = 'mensal', expires_at = v, access_status = 'active', block_reason = '', trial_code_id = c.id;
  RETURN v;
EXCEPTION WHEN unique_violation THEN RAISE EXCEPTION 'Este IP ou cadastro já utilizou um teste';
END $$;
REVOKE EXECUTE ON FUNCTION public.claim_desktop_trial(uuid, text, text) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_desktop_trial(uuid, text, text) TO service_role;