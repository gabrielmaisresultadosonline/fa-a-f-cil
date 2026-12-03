ALTER TABLE public.desktop_licenses
  ADD COLUMN max_installations integer NOT NULL DEFAULT 1,
  ADD CONSTRAINT desktop_licenses_max_installations_check CHECK (max_installations BETWEEN 1 AND 10);

ALTER TABLE public.desktop_installations
  ADD COLUMN secret_hash text,
  ADD COLUMN machine_fingerprint text,
  ADD COLUMN machine_name text NOT NULL DEFAULT '',
  ADD COLUMN os_name text NOT NULL DEFAULT '',
  ADD COLUMN os_version text NOT NULL DEFAULT '',
  ADD COLUMN first_ip text,
  ADD COLUMN last_ip text,
  ADD COLUMN user_agent text NOT NULL DEFAULT '',
  ADD COLUMN bound_at timestamptz,
  ADD COLUMN last_login_at timestamptz,
  ADD COLUMN revoked_at timestamptz;

CREATE INDEX desktop_installations_machine_idx ON public.desktop_installations (user_id, machine_fingerprint) WHERE machine_fingerprint IS NOT NULL AND revoked_at IS NULL;
CREATE INDEX desktop_installations_active_owner_idx ON public.desktop_installations (user_id, revoked_at, last_seen DESC);

CREATE OR REPLACE FUNCTION public.bind_desktop_installation(
  p_installation_id uuid,
  p_user_id uuid,
  p_version text,
  p_secret_hash text,
  p_machine_fingerprint text,
  p_machine_name text,
  p_os_name text,
  p_os_version text,
  p_ip text,
  p_user_agent text
) RETURNS uuid
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_existing public.desktop_installations%ROWTYPE;
  v_same_machine uuid;
  v_limit integer;
  v_count integer;
  v_now timestamptz := now();
BEGIN
  IF p_secret_hash !~ '^[a-f0-9]{64}$' OR p_machine_fingerprint !~ '^[a-f0-9]{64}$' THEN
    RAISE EXCEPTION 'installation_identity_invalid';
  END IF;

  PERFORM pg_advisory_xact_lock(hashtextextended(p_user_id::text, 55304));
  SELECT * INTO v_existing FROM public.desktop_installations WHERE id = p_installation_id FOR UPDATE;

  IF v_existing.id IS NOT NULL AND v_existing.user_id <> p_user_id THEN
    RAISE EXCEPTION 'installation_owner';
  END IF;

  IF v_existing.id IS NOT NULL AND v_existing.revoked_at IS NULL AND v_existing.secret_hash IS NOT NULL THEN
    IF v_existing.machine_fingerprint IS DISTINCT FROM p_machine_fingerprint THEN
      RAISE EXCEPTION 'installation_machine';
    END IF;
    UPDATE public.desktop_installations SET
      secret_hash = p_secret_hash,
      version = p_version,
      last_seen = v_now,
      last_login_at = v_now,
      last_ip = p_ip,
      user_agent = p_user_agent,
      machine_name = p_machine_name,
      os_name = p_os_name,
      os_version = p_os_version
    WHERE id = p_installation_id;
    RETURN p_installation_id;
  END IF;

  IF v_existing.id IS NOT NULL AND v_existing.revoked_at IS NULL THEN
    UPDATE public.desktop_installations SET
      secret_hash = p_secret_hash,
      machine_fingerprint = p_machine_fingerprint,
      machine_name = p_machine_name,
      os_name = p_os_name,
      os_version = p_os_version,
      first_ip = COALESCE(v_existing.first_ip, p_ip),
      last_ip = p_ip,
      user_agent = p_user_agent,
      bound_at = v_now,
      last_login_at = v_now,
      last_seen = v_now,
      version = p_version
    WHERE id = p_installation_id;
    RETURN p_installation_id;
  END IF;

  SELECT id INTO v_same_machine
  FROM public.desktop_installations
  WHERE user_id = p_user_id
    AND machine_fingerprint = p_machine_fingerprint
    AND revoked_at IS NULL
    AND id <> p_installation_id
  ORDER BY created_at
  LIMIT 1
  FOR UPDATE;

  IF v_same_machine IS NOT NULL THEN
    UPDATE public.desktop_installations SET
      secret_hash = p_secret_hash,
      version = p_version,
      machine_name = p_machine_name,
      os_name = p_os_name,
      os_version = p_os_version,
      last_ip = p_ip,
      user_agent = p_user_agent,
      last_login_at = v_now,
      last_seen = v_now
    WHERE id = v_same_machine;
    RETURN v_same_machine;
  END IF;

  SELECT COALESCE(max_installations, 1) INTO v_limit FROM public.desktop_licenses WHERE user_id = p_user_id;
  v_limit := COALESCE(v_limit, 1);
  SELECT count(*) INTO v_count FROM public.desktop_installations WHERE user_id = p_user_id AND revoked_at IS NULL AND id <> p_installation_id;
  IF v_count >= v_limit THEN
    RAISE EXCEPTION 'installation_limit:%', v_limit;
  END IF;

  IF v_existing.id IS NOT NULL THEN
    UPDATE public.desktop_installations SET
      secret_hash = p_secret_hash,
      machine_fingerprint = p_machine_fingerprint,
      machine_name = p_machine_name,
      os_name = p_os_name,
      os_version = p_os_version,
      first_ip = COALESCE(v_existing.first_ip, p_ip),
      last_ip = p_ip,
      user_agent = p_user_agent,
      bound_at = v_now,
      last_login_at = v_now,
      last_seen = v_now,
      version = p_version,
      revoked_at = NULL
    WHERE id = p_installation_id;
  ELSE
    INSERT INTO public.desktop_installations (
      id, user_id, version, secret_hash, machine_fingerprint, machine_name,
      os_name, os_version, first_ip, last_ip, user_agent, bound_at, last_login_at, last_seen
    ) VALUES (
      p_installation_id, p_user_id, p_version, p_secret_hash, p_machine_fingerprint, p_machine_name,
      p_os_name, p_os_version, p_ip, p_ip, p_user_agent, v_now, v_now, v_now
    );
  END IF;
  RETURN p_installation_id;
END;
$$;

CREATE OR REPLACE FUNCTION public.verify_desktop_installation(
  p_installation_id uuid,
  p_user_id uuid,
  p_secret_hash text,
  p_machine_fingerprint text
) RETURNS boolean
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_existing public.desktop_installations%ROWTYPE;
BEGIN
  SELECT * INTO v_existing FROM public.desktop_installations WHERE id = p_installation_id;
  IF v_existing.id IS NULL THEN RAISE EXCEPTION 'installation_unknown'; END IF;
  IF v_existing.user_id <> p_user_id THEN RAISE EXCEPTION 'installation_owner'; END IF;
  IF v_existing.revoked_at IS NOT NULL THEN RAISE EXCEPTION 'installation_revoked'; END IF;
  IF v_existing.secret_hash IS NULL THEN RETURN true; END IF;
  IF v_existing.secret_hash IS DISTINCT FROM p_secret_hash OR v_existing.machine_fingerprint IS DISTINCT FROM p_machine_fingerprint THEN
    RAISE EXCEPTION 'installation_machine';
  END IF;
  RETURN true;
END;
$$;

REVOKE EXECUTE ON FUNCTION public.bind_desktop_installation(uuid, uuid, text, text, text, text, text, text, text, text) FROM public, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.verify_desktop_installation(uuid, uuid, text, text) FROM public, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.bind_desktop_installation(uuid, uuid, text, text, text, text, text, text, text, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.verify_desktop_installation(uuid, uuid, text, text) TO service_role;
