"""QR check-in policy: allowed from 30 minutes before the booking starts until its scheduled end.

The limits are instants, compared in the database; the booking's own time zone is only used to word the
messages. Every other rule (payment, confirmation, venue owner, once only) still comes first.
"""

import uuid
from datetime import UTC, datetime, timedelta
from typing import Any

import pytest

from app.core.errors import AppError
from app.database.session import Database
from app.services.checkin import CheckinService
from tests.booking_helpers import API, seed_world
from tests.checkin_helpers import paid_booking
from tests.conftest import make_settings, run, seed_profile, sql
from tests.payment_helpers import payment_app, rows

SCAN = f"{API}/owners/bookings/check-in"
# A fixed start far from "now" so the tests choose the clock themselves.
START = datetime(2031, 3, 14, 3, 30, tzinfo=UTC)  # 09:00 in Asia/Kolkata
END = START + timedelta(hours=1)


def _pin(db: str, booking_id: str, *, tz: str = "Asia/Kolkata") -> None:
    sql(
        db,
        "UPDATE public.bookings SET starts_at=$2, ends_at=$3, timezone=$4 WHERE id=$1",
        uuid.UUID(booking_id), START, END, tz,
    )  # fmt: skip


def _token(db: str, booking_id: str) -> str:
    return rows(
        db, "SELECT token FROM public.booking_checkin_tokens WHERE booking_id=$1", uuid.UUID(booking_id)
    )[0]["token"]


def _at(db: str, owner: uuid.UUID, code: str, now: datetime) -> Any:
    """Run the real service with the clock set to `now`; return the result or the refusal."""

    async def go() -> Any:
        database = Database(make_settings(database_url=db))
        try:
            async for session in database.session():
                try:
                    out = await CheckinService(session).verify_qr(owner, code, now=now)
                    await session.commit()
                    return out
                except AppError as exc:
                    await session.rollback()
                    return exc
        finally:
            await database.dispose()

    return run(go())


def _setup(clean_db: str, *, tz: str = "Asia/Kolkata") -> tuple[dict[str, Any], str, str]:
    w = seed_world(clean_db)
    with payment_app(clean_db) as env:
        b, _, _ = paid_booking(env, w)
    _pin(clean_db, b["id"], tz=tz)
    return w, b["id"], f"ZURUV1.{b['id']}.{_token(clean_db, b['id'])}"


@pytest.mark.parametrize(
    ("offset", "outcome"),
    [
        (timedelta(hours=-5), "CHECKIN_TOO_EARLY"),
        (timedelta(minutes=-31), "CHECKIN_TOO_EARLY"),
        (timedelta(minutes=-30, seconds=-1), "CHECKIN_TOO_EARLY"),
        (timedelta(minutes=-30), "ok"),  # the window opens exactly 30 minutes before the start
        (timedelta(minutes=-1), "ok"),
        (timedelta(0), "ok"),  # at the start time
        (timedelta(minutes=45), "ok"),  # during the slot
        (timedelta(minutes=60), "ok"),  # at the scheduled end
        (timedelta(minutes=60, seconds=1), "CHECKIN_WINDOW_CLOSED"),
        (timedelta(hours=3), "CHECKIN_WINDOW_CLOSED"),
        (timedelta(days=2), "CHECKIN_WINDOW_CLOSED"),
    ],
)
def test_window_edges(clean_db, offset, outcome):
    w, booking_id, code = _setup(clean_db)
    result = _at(clean_db, w["owner"], code, START + offset)
    state = rows(
        clean_db,
        "SELECT checkin_status, checked_in_at FROM public.bookings WHERE id=$1",
        uuid.UUID(booking_id),
    )[0]
    if outcome == "ok":
        assert not isinstance(result, AppError), result
        assert state["checkin_status"] == "checked_in" and state["checked_in_at"] == START + offset
    else:
        assert isinstance(result, AppError) and result.status_code == 409 and result.code == outcome
        assert state["checkin_status"] == "pending" and state["checked_in_at"] is None  # nothing was written


def test_early_message_is_clear_and_uses_the_booking_time_zone(clean_db):
    w, _, code = _setup(clean_db)  # Asia/Kolkata: start 09:00, window opens 08:30 local
    err = _at(clean_db, w["owner"], code, START - timedelta(hours=2))
    assert err.code == "CHECKIN_TOO_EARLY"
    assert err.message == (
        "Too early to check in. Check-in opens at 08:30 on 14 Mar 2031, 30 minutes before the 09:00 start."
    )
    assert err.details["timezone"] == "Asia/Kolkata"
    assert datetime.fromisoformat(err.details["opens_at"]) == START - timedelta(minutes=30)
    assert datetime.fromisoformat(err.details["starts_at"]) == START


def test_closed_message_is_clear_and_uses_the_booking_time_zone(clean_db):
    w, _, code = _setup(clean_db)
    err = _at(clean_db, w["owner"], code, END + timedelta(minutes=5))
    assert err.code == "CHECKIN_WINDOW_CLOSED"
    assert (
        err.message == "The slot ended at 10:00 on 14 Mar 2031, so this booking can no longer be checked in."
    )
    assert datetime.fromisoformat(err.details["ends_at"]) == END


def test_the_window_follows_the_bookings_own_time_zone_not_the_servers(clean_db):
    # The same instants, a venue in New York (UTC-4 on 14 Mar 2031 after the US clock change): 23:30 the day before.
    w, _, code = _setup(clean_db, tz="America/New_York")
    early = _at(clean_db, w["owner"], code, START - timedelta(hours=1))
    assert early.code == "CHECKIN_TOO_EARLY"
    assert "23:00 on 13 Mar 2031" in early.message and "23:30 start" in early.message
    late = _at(clean_db, w["owner"], code, END + timedelta(seconds=1))
    assert "00:30 on 14 Mar 2031" in late.message
    # the allowed instants are unchanged by the zone
    assert not isinstance(_at(clean_db, w["owner"], code, START - timedelta(minutes=30)), AppError)


def test_other_rules_are_checked_before_the_clock(clean_db):
    """A bad code, wrong owner, unpaid, cancelled and already-used all answer as before, whatever the time."""
    w, booking_id, code = _setup(clean_db)
    stranger = seed_profile(clean_db, "owner")
    too_early = START - timedelta(days=1)
    # another venue's owner learns nothing about this booking's time
    err = _at(clean_db, stranger, code, too_early)
    assert err.status_code == 404 and err.code == "CHECKIN_TOKEN_INVALID"
    assert "early" not in err.message.lower() and "Mar" not in err.message
    assert _at(clean_db, w["owner"], "ZURUV1.not-a-code", too_early).code == "CHECKIN_TOKEN_INVALID"
    # unpaid / cancelled are reported as such, not as "too early"
    sql(clean_db, "UPDATE public.bookings SET payment_status='refunded' WHERE id=$1", uuid.UUID(booking_id))
    assert _at(clean_db, w["owner"], code, too_early).code == "CHECKIN_UNPAID"
    sql(
        clean_db,
        "UPDATE public.bookings SET payment_status='paid', status='cancelled_by_owner' WHERE id=$1",
        uuid.UUID(booking_id),
    )
    assert _at(clean_db, w["owner"], code, too_early).code == "CHECKIN_NOT_ELIGIBLE"
    assert _at(clean_db, w["owner"], code, END + timedelta(days=1)).code == "CHECKIN_NOT_ELIGIBLE"
    sql(clean_db, "UPDATE public.bookings SET status='confirmed' WHERE id=$1", uuid.UUID(booking_id))
    # a successful check-in, then every later scan is "already checked in" even outside the window
    assert not isinstance(_at(clean_db, w["owner"], code, START), AppError)
    for when in (too_early, START + timedelta(minutes=10), END + timedelta(hours=1)):
        assert _at(clean_db, w["owner"], code, when).code == "ALREADY_CHECKED_IN"


def test_a_booking_the_system_already_marked_completed_is_closed(clean_db):
    w, booking_id, code = _setup(clean_db)
    sql(clean_db, "UPDATE public.bookings SET status='completed' WHERE id=$1", uuid.UUID(booking_id))
    assert _at(clean_db, w["owner"], code, END + timedelta(minutes=1)).code == "CHECKIN_WINDOW_CLOSED"
    assert not isinstance(_at(clean_db, w["owner"], code, END), AppError)  # still the scheduled end


def test_over_http_the_real_clock_is_used(clean_db):
    w = seed_world(clean_db)
    with payment_app(clean_db) as env:
        booking, _, _ = paid_booking(env, w)  # starts 10 minutes ago, ends in 50: inside the window
        code = f"ZURUV1.{booking['id']}.{_token(clean_db, booking['id'])}"
        now = datetime.now(UTC)

        def set_times(start: datetime) -> None:
            sql(clean_db, "UPDATE public.bookings SET starts_at=$2, ends_at=$3 WHERE id=$1", uuid.UUID(booking["id"]), start, start + timedelta(hours=1))  # fmt: skip

        set_times(now + timedelta(hours=2))  # starts in 2 hours
        r = env.api.post(SCAN, json={"qr_payload": code}, headers=w["owner_h"])
        assert r.status_code == 409 and r.json()["code"] == "CHECKIN_TOO_EARLY", r.text
        assert (
            "Check-in opens at" in r.json()["message"]
            and r.json()["details"]["booking_code"] == booking["booking_code"]
        )
        assert code not in r.text

        set_times(now - timedelta(hours=3))  # ended two hours ago
        r = env.api.post(SCAN, json={"qr_payload": code}, headers=w["owner_h"])
        assert r.status_code == 409 and r.json()["code"] == "CHECKIN_WINDOW_CLOSED", r.text

        set_times(now + timedelta(minutes=20))  # starts in 20 minutes: the 30-minute window is already open
        r = env.api.post(SCAN, json={"qr_payload": code}, headers=w["owner_h"])
        assert r.status_code == 200 and r.json()["checkin_status"] == "checked_in", r.text
        assert (
            env.api.post(SCAN, json={"qr_payload": code}, headers=w["owner_h"]).json()["code"]
            == "ALREADY_CHECKED_IN"
        )
