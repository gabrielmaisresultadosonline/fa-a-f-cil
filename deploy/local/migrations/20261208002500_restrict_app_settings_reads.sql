DROP POLICY IF EXISTS settings_read ON public.app_settings;
CREATE POLICY settings_admin_read ON public.app_settings FOR SELECT TO authenticated USING (public.has_role((SELECT auth.uid()), 'admin'::public.app_role));
REVOKE SELECT ON public.app_settings FROM anon;
GRANT SELECT ON public.app_settings TO authenticated;
GRANT ALL ON public.app_settings TO service_role;
CREATE OR REPLACE FUNCTION public.public_app_settings()
RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER
SET search_path = public
AS $$
  SELECT jsonb_build_object('sales_enabled', s.sales_enabled, 'render_url', s.render_url, 'model', s.model, 'prices', s.prices)
  FROM public.app_settings AS s WHERE s.id = true;
$$;
REVOKE ALL ON FUNCTION public.public_app_settings() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.public_app_settings() TO anon, authenticated, service_role;
COMMENT ON FUNCTION public.public_app_settings() IS 'Public allowlisted singleton settings only; never returns payment handle, engine or future columns.';