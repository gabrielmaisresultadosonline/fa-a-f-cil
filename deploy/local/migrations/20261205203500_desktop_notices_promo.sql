-- Desktop gadget notices with per-user delivery receipts, and promotional trial codes for the localhost.
ALTER TABLE public.trial_codes ADD COLUMN IF NOT EXISTS trial_days integer NOT NULL DEFAULT 7;
ALTER TABLE public.trial_codes ADD COLUMN IF NOT EXISTS blocked_message text NOT NULL DEFAULT '';
ALTER TABLE public.desktop_licenses ADD COLUMN IF NOT EXISTS trial_code_id uuid REFERENCES public.trial_codes(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS desktop_licenses_trial_code_idx ON public.desktop_licenses (trial_code_id);

CREATE TABLE IF NOT EXISTS public.desktop_notices (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL,
  body text NOT NULL DEFAULT '',
  image_url text NOT NULL DEFAULT '',
  button_text text NOT NULL DEFAULT '',
  button_url text NOT NULL DEFAULT '',
  duration_seconds integer NOT NULL DEFAULT 0,
  audience text NOT NULL DEFAULT 'all',
  user_ids uuid[] NOT NULL DEFAULT '{}',
  repeat_each_session boolean NOT NULL DEFAULT false,
  expires_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.desktop_notices TO authenticated;
GRANT ALL ON public.desktop_notices TO service_role;
ALTER TABLE public.desktop_notices ENABLE ROW LEVEL SECURITY;
CREATE POLICY desktop_notices_admin_read ON public.desktop_notices FOR SELECT TO authenticated USING ((SELECT public.has_role((SELECT auth.uid()), 'admin'::public.app_role)));

CREATE TABLE IF NOT EXISTS public.desktop_notice_receipts (
  notice_id uuid NOT NULL REFERENCES public.desktop_notices(id) ON DELETE CASCADE,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  delivered_at timestamptz NOT NULL DEFAULT now(),
  delivered_online boolean NOT NULL DEFAULT true,
  shown_at timestamptz,
  closed_at timestamptz,
  clicked_at timestamptz,
  PRIMARY KEY (notice_id, user_id)
);
CREATE INDEX IF NOT EXISTS desktop_notice_receipts_user_idx ON public.desktop_notice_receipts (user_id);
GRANT SELECT ON public.desktop_notice_receipts TO authenticated;
GRANT ALL ON public.desktop_notice_receipts TO service_role;
ALTER TABLE public.desktop_notice_receipts ENABLE ROW LEVEL SECURITY;
CREATE POLICY desktop_notice_receipts_admin_read ON public.desktop_notice_receipts FOR SELECT TO authenticated USING ((SELECT public.has_role((SELECT auth.uid()), 'admin'::public.app_role)));

-- Promotional trial: one per account and per IP (trial_claims uniqueness), never replaces an active paid plan.
CREATE OR REPLACE FUNCTION public.claim_desktop_trial(p_user uuid, p_code text, p_ip text)
RETURNS timestamptz LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE c public.trial_codes; l public.desktop_licenses; v timestamptz;
BEGIN
  SELECT * INTO c FROM public.trial_codes WHERE code = upper(trim(p_code)) AND enabled FOR UPDATE;
  IF c.id IS NULL THEN RAISE EXCEPTION 'Código inválido ou desativado'; END IF;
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
