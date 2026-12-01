ALTER TABLE public.desktop_licenses ADD COLUMN IF NOT EXISTS block_reason text NOT NULL DEFAULT '', ADD COLUMN IF NOT EXISTS access_status text NOT NULL DEFAULT 'active' CHECK (access_status IN ('active','paused','cancelled')), ADD COLUMN IF NOT EXISTS message text NOT NULL DEFAULT '', ADD COLUMN IF NOT EXISTS message_id uuid, ADD COLUMN IF NOT EXISTS message_at timestamptz;
ALTER TABLE public.desktop_installations ADD COLUMN IF NOT EXISTS studio_seen_at timestamptz;
CREATE INDEX IF NOT EXISTS desktop_installations_studio_seen_idx ON public.desktop_installations (studio_seen_at DESC);
