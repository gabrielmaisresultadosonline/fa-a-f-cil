-- Old browser tabs (pre-protection code) kept saving stale overlay lists over finished ones.
-- Current clients stamp every save with a growing saveGuard; any write without a newer stamp
-- that would reduce finished overlays keeps the stored row instead.
CREATE OR REPLACE FUNCTION public.protect_finished_overlays() RETURNS trigger
LANGUAGE plpgsql SET search_path = public AS $$
DECLARE old_done int; new_done int;
BEGIN
  IF NEW.kind <> 'overlay' THEN RETURN NEW; END IF;
  IF COALESCE((NEW.data->>'saveGuard')::numeric, 0) > COALESCE((OLD.data->>'saveGuard')::numeric, 0) THEN RETURN NEW; END IF;
  SELECT count(*) INTO old_done FROM jsonb_array_elements(CASE WHEN jsonb_typeof(OLD.data->'overlays') = 'array' THEN OLD.data->'overlays' ELSE '[]'::jsonb END) e WHERE COALESCE(e->>'html', '') <> '';
  SELECT count(*) INTO new_done FROM jsonb_array_elements(CASE WHEN jsonb_typeof(NEW.data->'overlays') = 'array' THEN NEW.data->'overlays' ELSE '[]'::jsonb END) e WHERE COALESCE(e->>'html', '') <> '';
  IF new_done < old_done THEN RETURN OLD; END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS protect_finished_overlays ON public.customer_projects;
CREATE TRIGGER protect_finished_overlays BEFORE UPDATE ON public.customer_projects
  FOR EACH ROW EXECUTE FUNCTION public.protect_finished_overlays();
