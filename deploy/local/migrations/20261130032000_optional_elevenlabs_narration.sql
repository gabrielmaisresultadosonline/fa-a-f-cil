ALTER TABLE public.private_settings ADD COLUMN IF NOT EXISTS eleven_encrypted text;
COMMENT ON COLUMN public.private_settings.eleven_encrypted IS 'AES-GCM encrypted ElevenLabs credentials and selected voice; service-only, never returned to clients.';
REVOKE ALL ON public.private_settings FROM anon, authenticated;
GRANT ALL ON public.private_settings TO service_role;