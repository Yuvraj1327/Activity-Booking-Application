"""Shared helpers for the QR check-in tests."""

import uuid
from typing import Any

from tests.conftest import sql
from tests.payment_helpers import paid_booking as _paid_booking


def open_window(db: str, booking_id: str | uuid.UUID) -> None:
    """Move one booking so that 'now' is inside its check-in window (started 10 minutes ago, 50 left).

    Bookings made by the helpers are days in the future, which is correctly "too early" to check in."""
    sql(
        db,
        "UPDATE public.bookings SET starts_at = now() - interval '10 minutes', "
        "ends_at = now() + interval '50 minutes' WHERE id = $1",
        uuid.UUID(str(booking_id)),
    )


def paid_booking(env: Any, w: dict[str, Any], hour: int = 9) -> tuple[dict[str, Any], dict[str, Any], Any]:
    """Like payment_helpers.paid_booking, but the booking is inside its check-in window."""
    booking, order, gp = _paid_booking(env, w, hour)
    open_window(w["db"], booking["id"])
    return booking, order, gp
