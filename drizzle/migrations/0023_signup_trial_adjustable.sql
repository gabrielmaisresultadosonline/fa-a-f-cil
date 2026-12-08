-- Welcome trial length is the admin-editable trial_days of its code; a locked code is no longer offered at signup.
CREATE OR REPLACE FUNCTION public.public_app_settings()
RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public
AS $$
  SELECT jsonb_build_object('sales_enabled', s.sales_enabled, 'render_url', s.render_url, 'model', s.model, 'prices', s.prices,
    'signup_trial_enabled', s.signup_trial_enabled AND c.id IS NOT NULL,
    'signup_trial_code', CASE WHEN s.signup_trial_enabled AND c.id IS NOT NULL THEN s.signup_trial_code ELSE '' END,
    'signup_trial_days', COALESCE(greatest(1, least(c.trial_days, 365)), 1))
  FROM public.app_settings AS s
  LEFT JOIN public.trial_codes AS c ON c.code = upper(s.signup_trial_code) AND c.enabled
  WHERE s.id = true;
$$;
REVOKE ALL ON FUNCTION public.public_app_settings() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.public_app_settings() TO anon, authenticated, service_role;

UPDATE public.trial_codes
SET blocked_message = 'Seu teste grátis foi encerrado. Para continuar usando o MotionMRO, fale com o administrador pelo WhatsApp 51 9283-5863.'
WHERE code = 'BEMVINDO24H'
  AND blocked_message = 'Seu teste grátis de 24 horas terminou. Para continuar usando o MotionMRO, adquira um plano.';