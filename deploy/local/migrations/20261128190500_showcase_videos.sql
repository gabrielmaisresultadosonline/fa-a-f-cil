CREATE TABLE public.showcase_videos (
  id uuid PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  project_id uuid NOT NULL,
  kind text NOT NULL CHECK (kind IN ('motion','overlay')),
  width integer NOT NULL CHECK (width BETWEEN 1 AND 8000),
  height integer NOT NULL CHECK (height BETWEEN 1 AND 8000),
  duration numeric NOT NULL DEFAULT 0,
  hidden boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.showcase_videos TO anon;
GRANT SELECT, UPDATE, DELETE ON public.showcase_videos TO authenticated;
GRANT ALL ON public.showcase_videos TO service_role;
ALTER TABLE public.showcase_videos ENABLE ROW LEVEL SECURITY;
CREATE INDEX showcase_videos_visible_idx ON public.showcase_videos (hidden, created_at DESC);
CREATE INDEX showcase_videos_user_idx ON public.showcase_videos (user_id);
CREATE POLICY showcase_public_read ON public.showcase_videos FOR SELECT TO anon USING (NOT hidden);
CREATE POLICY showcase_read ON public.showcase_videos FOR SELECT TO authenticated
  USING (NOT hidden OR (SELECT public.has_role((SELECT auth.uid()), 'admin'::public.app_role)));
CREATE POLICY showcase_admin_update ON public.showcase_videos FOR UPDATE TO authenticated
  USING ((SELECT public.has_role((SELECT auth.uid()), 'admin'::public.app_role)))
  WITH CHECK ((SELECT public.has_role((SELECT auth.uid()), 'admin'::public.app_role)));
CREATE POLICY showcase_admin_delete ON public.showcase_videos FOR DELETE TO authenticated
  USING ((SELECT public.has_role((SELECT auth.uid()), 'admin'::public.app_role)));

CREATE OR REPLACE FUNCTION public.register_showcase(p_id uuid, p_project uuid, p_kind text, p_width integer, p_height integer, p_duration numeric)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'not authenticated'; END IF;
  IF NOT EXISTS (SELECT 1 FROM public.customer_projects WHERE id = p_project AND user_id = auth.uid() AND kind = p_kind) THEN
    RAISE EXCEPTION 'project not owned';
  END IF;
  INSERT INTO public.showcase_videos (id, user_id, project_id, kind, width, height, duration)
  VALUES (p_id, auth.uid(), p_project, p_kind, p_width, p_height, coalesce(p_duration, 0))
  ON CONFLICT (id) DO NOTHING;
END $$;
REVOKE EXECUTE ON FUNCTION public.register_showcase(uuid, uuid, text, integer, integer, numeric) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.register_showcase(uuid, uuid, text, integer, integer, numeric) TO authenticated, service_role;NOTIFY pgrst, 'reload schema';
