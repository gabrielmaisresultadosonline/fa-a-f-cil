CREATE OR REPLACE FUNCTION public.admin_grant_credits(p_user uuid, p_amount integer)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v integer;
BEGIN
  IF p_amount IS NULL OR p_amount < 1 OR p_amount > 100000 THEN RAISE EXCEPTION 'Quantidade inválida'; END IF;
  UPDATE public.saas_accounts SET credits = credits + p_amount WHERE user_id = p_user RETURNING credits INTO v;
  IF v IS NULL THEN RAISE EXCEPTION 'Cliente não encontrado'; END IF;
  RETURN v;
END $$;
REVOKE EXECUTE ON FUNCTION public.admin_grant_credits(uuid, integer) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.admin_grant_credits(uuid, integer) TO service_role;NOTIFY pgrst, 'reload schema';
