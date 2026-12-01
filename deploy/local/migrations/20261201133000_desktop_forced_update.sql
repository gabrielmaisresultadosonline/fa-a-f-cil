CREATE TABLE IF NOT EXISTS public.desktop_update_policy (id boolean PRIMARY KEY DEFAULT true CHECK (id), required_version text NOT NULL DEFAULT '', message text NOT NULL DEFAULT '', forced_at timestamptz);
GRANT ALL ON public.desktop_update_policy TO service_role;
ALTER TABLE public.desktop_update_policy ENABLE ROW LEVEL SECURITY;
INSERT INTO public.desktop_update_policy (id) VALUES (true) ON CONFLICT DO NOTHING;
