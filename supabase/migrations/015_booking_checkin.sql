-- ============================================================================
-- ZURUV  015_booking_checkin
-- Alembic equivalent : revision 0014
-- Requires           : 014 (and all earlier files)
-- Safe to run        : once. Runs in one transaction; if any statement fails nothing from this file is
--                      applied. Contains no DROP/TRUNCATE/DELETE and no UPDATE of existing rows: existing
--                      bookings start as 'pending' and paid ones get a token (insert only, idempotent).
-- Adds               : QR check-in state on bookings (checkin_status / checked_in_at / checked_in_by), a
--                      server-only booking_checkin_tokens table (RLS on, no grant to anon/authenticated, so
--                      neither the venue owner nor the customer can read tokens through Supabase), and a
--                      trigger that lets a booking be checked in at most once, only when paid + confirmed,
--                      and only by the owner of its venue.
-- ============================================================================

BEGIN;

ALTER TABLE public.bookings
  ADD COLUMN checkin_status text NOT NULL DEFAULT 'pending',
  ADD COLUMN checked_in_at timestamptz,
  ADD COLUMN checked_in_by uuid REFERENCES public.owner_profiles(user_id) ON DELETE RESTRICT,
  ADD CONSTRAINT ck_bookings_checkin_status CHECK (checkin_status IN ('pending','checked_in')),
  ADD CONSTRAINT ck_bookings_checkin CHECK (
    (checkin_status = 'pending' AND checked_in_at IS NULL AND checked_in_by IS NULL) OR
    (checkin_status = 'checked_in' AND checked_in_at IS NOT NULL AND checked_in_by IS NOT NULL));

CREATE INDEX ix_bookings_checked_in_by ON public.bookings (checked_in_by) WHERE checked_in_by IS NOT NULL;

CREATE TABLE public.booking_checkin_tokens (
  booking_id uuid PRIMARY KEY REFERENCES public.bookings(id) ON DELETE CASCADE,
  token text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT ck_booking_checkin_tokens_token CHECK (char_length(token) >= 32)
);

CREATE UNIQUE INDEX uq_booking_checkin_tokens_token ON public.booking_checkin_tokens (token);

CREATE TRIGGER trg_booking_checkin_tokens_immutable BEFORE UPDATE ON public.booking_checkin_tokens FOR EACH ROW EXECUTE FUNCTION public.forbid_modification();

ALTER TABLE public.booking_checkin_tokens ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.booking_checkin_tokens FROM anon, authenticated;

CREATE FUNCTION public.booking_checkin_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF OLD.checkin_status = 'checked_in' THEN
    RAISE EXCEPTION 'booking % is already checked in and cannot be changed', OLD.id
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  IF NEW.payment_status <> 'paid' OR NEW.status NOT IN ('confirmed','completed') THEN
    RAISE EXCEPTION 'only a paid, confirmed booking can be checked in (booking %)', OLD.id
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  IF NOT EXISTS (SELECT 1 FROM public.venues v WHERE v.id = NEW.venue_id AND v.owner_id = NEW.checked_in_by) THEN
    RAISE EXCEPTION 'booking % can only be checked in by the owner of its venue', OLD.id
      USING ERRCODE = 'integrity_constraint_violation';
  END IF;
  RETURN NEW;
END
$$;

CREATE TRIGGER trg_bookings_checkin_guard BEFORE UPDATE ON public.bookings FOR EACH ROW
WHEN (OLD.checkin_status IS DISTINCT FROM NEW.checkin_status
   OR OLD.checked_in_at IS DISTINCT FROM NEW.checked_in_at
   OR OLD.checked_in_by IS DISTINCT FROM NEW.checked_in_by)
EXECUTE FUNCTION public.booking_checkin_guard();

INSERT INTO public.booking_checkin_tokens (booking_id, token)
SELECT b.id, replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '')
FROM public.bookings b
WHERE b.payment_status = 'paid' AND b.status IN ('confirmed','completed')
ON CONFLICT (booking_id) DO NOTHING;

UPDATE public.alembic_version SET version_num = '0014' WHERE version_num = '0013';

COMMIT;
