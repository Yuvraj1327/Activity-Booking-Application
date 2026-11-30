"""QR check-in vocabulary and token generation (step 1: data model and once-only rules)."""

import re
import secrets
from datetime import datetime, timedelta
from uuid import UUID

PENDING = "pending"
CHECKED_IN = "checked_in"

#: Booking statuses for which a token is issued and a check-in is accepted. Cancelled, expired and refunded
#: bookings never qualify; the database trigger `booking_checkin_guard` enforces the same set.
ELIGIBLE_BOOKING_STATUSES = frozenset({"confirmed", "completed"})


#: Check-in is accepted from this long before the booking starts ...
CHECKIN_OPENS_BEFORE_START = timedelta(minutes=30)
# ... until the scheduled end of the slot (inclusive). Both limits are instants (timestamptz), so the rule is
# identical in every time zone; the booking's own time zone is only used to WRITE the times in messages.


def checkin_window(starts_at: datetime, ends_at: datetime) -> tuple[datetime, datetime]:
    """(opens_at, closes_at): the first and last instant at which a booking may be checked in."""
    return starts_at - CHECKIN_OPENS_BEFORE_START, ends_at


def new_token() -> str:
    """256 bits from the OS CSPRNG, as 64 lowercase hex characters (unguessable, URL- and QR-safe)."""
    return secrets.token_hex(32)


#: Prefix of the string encoded in the QR image. Versioned so the scanner can reject formats it does not know.
QR_PREFIX = "ZURUV1"


def qr_payload(booking_id: object, token: str) -> str:
    """What the app draws as a QR code: `ZURUV1.<booking id>.<token>`.

    The booking id is a convenience for the scanner (it can show which booking it is about before asking
    the server); the server trusts only the token and ignores a booking id that does not match it.
    Never put this string in a URL, a log line, a notification or an e-mail.
    """
    return f"{QR_PREFIX}.{booking_id}.{token}"


_PAYLOAD = re.compile(rf"^{QR_PREFIX}\.([0-9a-fA-F-]{{36}})\.([0-9a-f]{{64}})$")


def parse_qr_payload(raw: str) -> tuple[UUID, str] | None:
    """Split a scanned `ZURUV1.<booking id>.<token>` string. None when it is not exactly that shape.

    Strict on purpose: anything else (another app's QR code, a URL, a truncated scan) is simply "not a
    ZURUV check-in code" and never reaches the database.
    """
    m = _PAYLOAD.match(raw.strip())
    if m is None:
        return None
    try:
        return UUID(m.group(1)), m.group(2)
    except ValueError:
        return None
