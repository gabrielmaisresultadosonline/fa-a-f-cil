-- Permanent example authorization does not publish or republish anything by itself; admin moderation is unchanged.
UPDATE public.desktop_generations SET allow_public = true WHERE allow_public = false;
