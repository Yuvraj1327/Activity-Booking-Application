"""QR check-in: issue one secret token per paid booking and let the venue owner use it exactly once.

The owner can also check a customer in by hand (`check_in_booking`, used by the search screen); that path
shares `_claim` and `refusal_for` with the QR scan, so both obey exactly the same rules.

The guarantees, from strongest to weakest:

* The database refuses to change `checkin_status`/`checked_in_at`/`checked_in_by` once a booking is
  checked in, and refuses a check-in for an unpaid/unconfirmed booking or by someone who does not own the
  booking's venue (trigger `booking_checkin_guard`, migration 0014).
* `check_in` does ONE conditional UPDATE (`WHERE checkin_status = 'pending' ...`). Two scans at the same
  moment cannot both succeed: the second waits for the first, re-checks the condition and matches no row.
* A booking can be checked in only from 30 minutes before its start until its scheduled end (see
  `ck.checkin_window`). The limits are absolute instants compared in the database; messages show them in the
  booking's own time zone.
* The token is never rewritten or "consumed"; it simply stops working because its booking is no longer
  pending. A token for another owner's venue answers exactly like an unknown token (no information leak).
"""

from datetime import datetime
from typing import Any
from uuid import UUID
from zoneinfo import ZoneInfo

from sqlalchemy import select, update
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import ConflictError, NotFoundError
from app.domain import checkin as ck
from app.models import AuditLog, Booking, BookingCheckinToken, Profile, Venue
from app.schemas.booking import CheckinQrOut, CheckinResultOut
from app.services.availability import utcnow


class CheckinService:
    def __init__(self, session: AsyncSession) -> None:
        self.s = session

    @staticmethod
    def eligible(b: Booking) -> bool:
        return b.payment_status == "paid" and b.status in ck.ELIGIBLE_BOOKING_STATUSES

    async def issue_token(self, booking: Booking) -> str:
        """Return the booking's token, creating it if this is the first call. Safe to call repeatedly."""
        if not self.eligible(booking):
            raise ConflictError(
                "A check-in code is only issued for a paid, confirmed booking.", code="CHECKIN_NOT_AVAILABLE"
            )
        await self.s.execute(
            pg_insert(BookingCheckinToken)
            .values(booking_id=booking.id, token=ck.new_token())
            .on_conflict_do_nothing(index_elements=[BookingCheckinToken.booking_id])
        )
        token = await self.s.scalar(
            select(BookingCheckinToken.token).where(BookingCheckinToken.booking_id == booking.id)
        )
        assert token is not None
        return token

    async def qr_for_customer(self, customer_id: UUID, booking_id: UUID) -> CheckinQrOut:
        """QR data for one of the customer's own paid bookings (the token is created only if missing)."""
        b = await self.s.scalar(
            select(Booking).where(Booking.id == booking_id, Booking.customer_id == customer_id)
        )
        if b is None:  # someone else's booking looks exactly like a missing one (no IDOR)
            raise NotFoundError("Booking not found.", code="BOOKING_NOT_FOUND")
        payload = None
        if b.checkin_status == ck.PENDING:
            payload = ck.qr_payload(b.id, await self.issue_token(b))  # 409 unless paid and confirmed
        return CheckinQrOut(
            booking_id=b.id,
            booking_code=b.booking_code,
            venue_name=b.venue_name,
            resource_name=b.resource_name,
            starts_at=b.starts_at,
            ends_at=b.ends_at,
            checkin_status=b.checkin_status,  # type: ignore[arg-type]
            checked_in_at=b.checked_in_at,
            qr_payload=payload,
        )

    async def verify_qr(
        self, owner_id: UUID, qr_payload: str, *, now: datetime | None = None
    ) -> CheckinResultOut:
        """Entry point for a scanned code: parse it, then check the booking in (see `check_in`)."""
        parsed = ck.parse_qr_payload(qr_payload)
        if parsed is None:
            raise self._invalid()
        booking_id, token = parsed
        return await self.check_in(owner_id, token, booking_id=booking_id, now=now)

    async def check_in(
        self, owner_id: UUID, token: str, *, booking_id: UUID | None = None, now: datetime | None = None
    ) -> CheckinResultOut:
        """Verify a scanned token for `owner_id`. Succeeds once per booking; every retry is a 409.

        `booking_id` is the id printed in the QR payload; when given it must be the booking the token
        belongs to, otherwise the code is treated as invalid (a tampered or mixed-up code).
        """
        now = now or utcnow()
        token_booking = (
            select(BookingCheckinToken.booking_id).where(BookingCheckinToken.token == token).scalar_subquery()
        )
        extra = [Booking.id == token_booking]
        if booking_id is not None:
            extra.append(Booking.id == booking_id)
        won = await self._claim(owner_id, extra, now)
        if won is None:
            await self._explain_token_refusal(owner_id, token, booking_id, now)  # always raises
            raise AssertionError("unreachable")
        return await self._finish(owner_id, won, method="qr")

    async def check_in_booking(
        self, owner_id: UUID, booking_id: UUID, *, now: datetime | None = None
    ) -> CheckinResultOut:
        """Manual check-in: the owner confirms a customer in person, without scanning their QR code.

        Exactly the same rules and the same single conditional UPDATE as a scan (paid, confirmed, the
        owner's own venue, inside the time window, once only); only the proof of presence differs.
        """
        now = now or utcnow()
        won = await self._claim(owner_id, [Booking.id == booking_id], now)
        if won is None:
            await self._explain_manual_refusal(owner_id, booking_id, now)  # always raises
            raise AssertionError("unreachable")
        return await self._finish(owner_id, won, method="manual")

    async def _claim(self, owner_id: UUID, extra: list[Any], now: datetime) -> UUID | None:
        """The one place that decides who may be checked in. Returns the booking id, or None if refused."""
        return await self.s.scalar(
            update(Booking)
            .where(
                *extra,
                Booking.checkin_status == ck.PENDING,
                Booking.payment_status == "paid",
                Booking.status.in_(ck.ELIGIBLE_BOOKING_STATUSES),
                Booking.venue_id.in_(select(Venue.id).where(Venue.owner_id == owner_id)),
                Booking.starts_at <= now + ck.CHECKIN_OPENS_BEFORE_START,  # not before the window opens
                Booking.ends_at >= now,  # not after the slot has ended
            )
            .values(checkin_status=ck.CHECKED_IN, checked_in_at=now, checked_in_by=owner_id)
            .returning(Booking.id)
            .execution_options(synchronize_session=False)
        )

    async def _finish(self, owner_id: UUID, booking_id: UUID, *, method: str) -> CheckinResultOut:
        row = (
            await self.s.execute(
                select(Booking, Profile.full_name)
                .join(Profile, Profile.id == Booking.customer_id)
                .where(Booking.id == booking_id)
                .execution_options(populate_existing=True)
            )
        ).one()
        b: Booking = row[0]
        assert b.checked_in_at is not None and b.checked_in_by is not None
        self.s.add(
            AuditLog(
                actor_id=owner_id,
                actor_role="owner",
                action="booking.checked_in",
                entity_type="booking",
                entity_id=str(b.id),
                metadata_={"booking_code": b.booking_code, "venue_id": str(b.venue_id), "method": method},
            )
        )
        tz = ZoneInfo(b.timezone)
        return CheckinResultOut(
            booking_id=b.id,
            booking_code=b.booking_code,
            status=b.status,
            payment_status=b.payment_status,
            venue_id=b.venue_id,
            venue_name=b.venue_name,
            resource_name=b.resource_name,
            customer_name=row[1],
            booking_date=b.booking_date,
            starts_at=b.starts_at,
            ends_at=b.ends_at,
            local_start=b.starts_at.astimezone(tz).strftime("%H:%M"),
            local_end=b.ends_at.astimezone(tz).strftime("%H:%M"),
            timezone=b.timezone,
            duration_minutes=b.duration_minutes,
            currency=b.currency,
            total_amount_paise=b.total_amount_paise,
            checkin_status=b.checkin_status,  # type: ignore[arg-type]
            checked_in_at=b.checked_in_at,
            checked_in_by=b.checked_in_by,
        )

    @staticmethod
    def _invalid() -> NotFoundError:
        return NotFoundError("This QR code is not a valid check-in code.", code="CHECKIN_TOKEN_INVALID")

    async def _explain_token_refusal(
        self, owner_id: UUID, token: str, booking_id: UUID | None, now: datetime
    ) -> None:
        row = (
            await self.s.execute(
                select(Booking, Venue.owner_id)
                .join(BookingCheckinToken, BookingCheckinToken.booking_id == Booking.id)
                .join(Venue, Venue.id == Booking.venue_id)
                .where(BookingCheckinToken.token == token)
            )
        ).first()
        # unknown token, a code whose booking id does not match, or another owner's booking: all look the same
        if row is None or row[1] != owner_id or (booking_id is not None and row[0].id != booking_id):
            raise self._invalid()
        raise self.refusal_for(row[0], now) or ConflictError("This booking cannot be checked in.")

    async def _explain_manual_refusal(self, owner_id: UUID, booking_id: UUID, now: datetime) -> None:
        row = (
            await self.s.execute(
                select(Booking, Venue.owner_id)
                .join(Venue, Venue.id == Booking.venue_id)
                .where(Booking.id == booking_id)
            )
        ).first()
        if row is None or row[1] != owner_id:  # someone else's booking looks exactly like a missing one
            raise NotFoundError("Booking not found.", code="BOOKING_NOT_FOUND")
        raise self.refusal_for(row[0], now) or ConflictError("This booking cannot be checked in.")

    @staticmethod
    def refusal_for(b: Booking, now: datetime) -> ConflictError | None:
        """Why this booking cannot be checked in right now, or None when it can. The single rulebook for the
        QR scan, the manual button and the search results, in the order the owner should hear about it."""
        if b.checkin_status == ck.CHECKED_IN:
            return ConflictError(
                "This booking has already been checked in.",
                code="ALREADY_CHECKED_IN",
                details={
                    "booking_code": b.booking_code,
                    "checked_in_at": b.checked_in_at.isoformat() if b.checked_in_at else None,
                },
            )
        if b.payment_status != "paid":
            return ConflictError(
                "This booking is not paid, so it cannot be checked in.",
                code="CHECKIN_UNPAID",
                details={"booking_code": b.booking_code},
            )
        if b.status not in ck.ELIGIBLE_BOOKING_STATUSES:
            return ConflictError(
                "This booking is cancelled or no longer active, so it cannot be checked in.",
                code="CHECKIN_NOT_ELIGIBLE",
                details={"booking_code": b.booking_code},
            )
        # Everything else is fine, so the only thing left is the time. Show it in the booking's own zone.
        opens_at, closes_at = ck.checkin_window(b.starts_at, b.ends_at)
        tz = ZoneInfo(b.timezone)
        details = {
            "booking_code": b.booking_code,
            "timezone": b.timezone,
            "opens_at": opens_at.isoformat(),
            "starts_at": b.starts_at.isoformat(),
            "ends_at": b.ends_at.isoformat(),
        }
        if now < opens_at:
            return ConflictError(
                f"Too early to check in. Check-in opens at {CheckinService._local(opens_at, tz)}, "
                f"{int(ck.CHECKIN_OPENS_BEFORE_START.total_seconds() // 60)} minutes before the "
                f"{b.starts_at.astimezone(tz):%H:%M} start.",
                code="CHECKIN_TOO_EARLY",
                details=details,
            )
        if now > closes_at:
            return ConflictError(
                f"The slot ended at {CheckinService._local(closes_at, tz)}, so this booking can no longer be "
                "checked in.",
                code="CHECKIN_WINDOW_CLOSED",
                details=details,
            )
        return None

    @staticmethod
    def _local(instant: datetime, tz: ZoneInfo) -> str:
        """Like '08:30 on 07 Jan 2030', in the booking time zone."""
        local = instant.astimezone(tz)
        return f"{local:%H:%M} on {local:%d %b %Y}"
