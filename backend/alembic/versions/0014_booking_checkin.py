"""QR check-in, step 1: per-booking verification token, check-in status, who/when, and DB-level guards.

Revision ID: 0014
Revises: 0013
Create Date: 2026-11-30

What this adds
  bookings.checkin_status   'pending' | 'checked_in' (default 'pending').
  bookings.checked_in_at    when the venue owner verified the booking.
  bookings.checked_in_by    the venue owner (owner_profiles.user_id) who verified it.
  booking_checkin_tokens    one secret, unique, 256-bit token per paid booking (the QR payload).
  booking_checkin_guard()   trigger that makes a check-in happen at most once and only for a paid,
                            confirmed booking of the venue the verifying owner owns.

Why the token is NOT a column on `bookings`
  `bookings` is readable through Supabase RLS by the customer, the venue owner and admins. Anyone who can
  read the token can check the booking in, so a token column would hand the owner a way to "verify" a
  booking without the customer being there. The token lives in its own table that, like the commission
  tables, has RLS on and no grant to anon/authenticated: only the backend (database owner) can read it.

Single use
  A token is never "consumed" or rewritten. It becomes useless because the booking it belongs to can leave
  'pending' exactly once: the trigger refuses any later change to the three check-in columns, the CHECK
  constraint keeps status/time/owner consistent, and the service updates with `WHERE checkin_status =
  'pending'` so two concurrent scans cannot both win. Token rows are immutable (UPDATE is refused).

Existing data
  Paid + confirmed/completed bookings get a token here (two random UUIDs, 64 hex chars, same shape as the
  tokens the service generates). Bookings paid from now on get theirs in PaymentService._on_captured.
  Nothing existing is updated or deleted; existing bookings start as 'pending'.
"""

from alembic import op

revision = "0014"
down_revision = "0013"
branch_labels = None
depends_on = None

STATEMENTS = [
    # ------------------------------------------------------------------ check-in state on bookings
    """
ALTER TABLE public.bookings
  ADD COLUMN checkin_status text NOT NULL DEFAULT 'pending',
  ADD COLUMN checked_in_at timestamptz,
  ADD COLUMN checked_in_by uuid REFERENCES public.owner_profiles(user_id) ON DELETE RESTRICT,
  ADD CONSTRAINT ck_bookings_checkin_status CHECK (checkin_status IN ('pending','checked_in')),
  ADD CONSTRAINT ck_bookings_checkin CHECK (
    (checkin_status = 'pending' AND checked_in_at IS NULL AND checked_in_by IS NULL) OR
    (checkin_status = 'checked_in' AND checked_in_at IS NOT NULL AND checked_in_by IS NOT NULL))
""",
    "CREATE INDEX ix_bookings_checked_in_by ON public.bookings (checked_in_by) WHERE checked_in_by IS NOT NULL",
    # ------------------------------------------------------------------ the secret (server-side only)
    """
CREATE TABLE public.booking_checkin_tokens (
  booking_id uuid PRIMARY KEY REFERENCES public.bookings(id) ON DELETE CASCADE,
  token text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT ck_booking_checkin_tokens_token CHECK (char_length(token) >= 32)
)
""",
    "CREATE UNIQUE INDEX uq_booking_checkin_tokens_token ON public.booking_checkin_tokens (token)",
    "CREATE TRIGGER trg_booking_checkin_tokens_immutable BEFORE UPDATE ON public.booking_checkin_tokens "
    "FOR EACH ROW EXECUTE FUNCTION public.forbid_modification()",
    "ALTER TABLE public.booking_checkin_tokens ENABLE ROW LEVEL SECURITY",
    "REVOKE ALL ON public.booking_checkin_tokens FROM anon, authenticated",
    # ------------------------------------------------------------------ once-only guard
    """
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
$$
""",
    """
CREATE TRIGGER trg_bookings_checkin_guard BEFORE UPDATE ON public.bookings FOR EACH ROW
WHEN (OLD.checkin_status IS DISTINCT FROM NEW.checkin_status
   OR OLD.checked_in_at IS DISTINCT FROM NEW.checked_in_at
   OR OLD.checked_in_by IS DISTINCT FROM NEW.checked_in_by)
EXECUTE FUNCTION public.booking_checkin_guard()
""",
    # ------------------------------------------------------------------ backfill: paid bookings get a token
    """
INSERT INTO public.booking_checkin_tokens (booking_id, token)
SELECT b.id, replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '')
FROM public.bookings b
WHERE b.payment_status = 'paid' AND b.status IN ('confirmed','completed')
ON CONFLICT (booking_id) DO NOTHING
""",
]


def upgrade() -> None:
    for statement in STATEMENTS:
        op.execute(statement)


def downgrade() -> None:
    op.execute("DROP TRIGGER IF EXISTS trg_bookings_checkin_guard ON public.bookings")
    op.execute("DROP FUNCTION IF EXISTS public.booking_checkin_guard()")
    op.execute("DROP TABLE IF EXISTS public.booking_checkin_tokens CASCADE")
    op.execute("DROP INDEX IF EXISTS public.ix_bookings_checked_in_by")
    op.execute(
        "ALTER TABLE public.bookings DROP CONSTRAINT IF EXISTS ck_bookings_checkin, "
        "DROP CONSTRAINT IF EXISTS ck_bookings_checkin_status, DROP COLUMN IF EXISTS checked_in_by, "
        "DROP COLUMN IF EXISTS checked_in_at, DROP COLUMN IF EXISTS checkin_status"
    )
