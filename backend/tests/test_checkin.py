"""QR check-in, step 1: token per paid booking, once-only check-in, who/when, and database guards."""

import asyncio
import uuid
from collections.abc import Awaitable, Callable
from typing import Any
from zoneinfo import ZoneInfo

import asyncpg
import pytest

from app.core.errors import AppError
from app.database.session import Database
from app.services.checkin import CheckinService
from tests.booking_helpers import API, new_customer, seed_world
from tests.checkin_helpers import paid_booking
from tests.conftest import make_settings, run, seed_profile, sql
from tests.payment_helpers import hold_booking, payment_app, rows

DENIED = asyncpg.InsufficientPrivilegeError


def _token(db: str, booking_id: str) -> str:
    return rows(
        db, "SELECT token FROM public.booking_checkin_tokens WHERE booking_id=$1", uuid.UUID(booking_id)
    )[0]["token"]


def _with_service(db: str, fn: Callable[[CheckinService], Awaitable[Any]], *, commit: bool = True) -> Any:
    async def go() -> Any:
        database = Database(make_settings(database_url=db))
        try:
            async for session in database.session():
                out = await fn(CheckinService(session))
                if commit:
                    await session.commit()
                return out
        finally:
            await database.dispose()

    return run(go())


def _check_in(db: str, owner: uuid.UUID, token: str) -> Any:
    return _with_service(db, lambda svc: svc.check_in(owner, token))


def _refusal(db: str, owner: uuid.UUID, token: str) -> AppError:
    with pytest.raises(AppError) as exc:
        _check_in(db, owner, token)
    return exc.value


# ------------------------------------------------------------------ token issuance
def test_paid_booking_gets_one_unique_secret_token(clean_db):
    w = seed_world(clean_db)
    with payment_app(clean_db) as env:
        b1, _, _ = paid_booking(env, w, hour=9)
        b2, _, _ = paid_booking(env, w, hour=11)
    t1, t2 = _token(clean_db, b1["id"]), _token(clean_db, b2["id"])
    assert t1 != t2
    assert len(t1) == len(t2) == 64 and int(t1, 16) >= 0
    assert rows(clean_db, "SELECT count(*) AS n FROM public.booking_checkin_tokens")[0]["n"] == 2
    row = rows(clean_db, "SELECT checkin_status, checked_in_at, checked_in_by FROM public.bookings LIMIT 1")[
        0
    ]
    assert (row["checkin_status"], row["checked_in_at"], row["checked_in_by"]) == ("pending", None, None)


def test_unpaid_booking_has_no_token_and_none_can_be_issued(clean_db):
    w = seed_world(clean_db)
    with payment_app(clean_db) as env:
        b = hold_booking(env, w)
    assert rows(clean_db, "SELECT 1 FROM public.booking_checkin_tokens") == []

    async def issue(svc: CheckinService) -> str:
        booking = await svc.s.get(__import__("app.models", fromlist=["Booking"]).Booking, uuid.UUID(b["id"]))
        return await svc.issue_token(booking)

    with pytest.raises(AppError) as exc:
        _with_service(clean_db, issue)
    assert exc.value.code == "CHECKIN_NOT_AVAILABLE"
    assert rows(clean_db, "SELECT 1 FROM public.booking_checkin_tokens") == []


def test_issue_token_is_idempotent(clean_db):
    w = seed_world(clean_db)
    with payment_app(clean_db) as env:
        b, _, _ = paid_booking(env, w)
    first = _token(clean_db, b["id"])

    async def issue(svc: CheckinService) -> str:
        from app.models import Booking

        booking = await svc.s.get(Booking, uuid.UUID(b["id"]))
        return await svc.issue_token(booking)

    assert _with_service(clean_db, issue) == first
    assert rows(clean_db, "SELECT count(*) AS n FROM public.booking_checkin_tokens")[0]["n"] == 1


def test_booking_api_exposes_status_but_never_the_token(clean_db):
    w = seed_world(clean_db)
    with payment_app(clean_db) as env:
        b, _, _ = paid_booking(env, w)
        token = _token(clean_db, b["id"])
        mine = env.api.get(f"{API}/bookings/{b['id']}", headers=w["customer_h"])
        assert mine.status_code == 200
        assert mine.json()["checkin_status"] == "pending" and mine.json()["checked_in_at"] is None
        listing = env.api.get(f"{API}/bookings", headers=w["customer_h"])
        assert token not in mine.text and token not in listing.text
        owner_view = env.api.get(f"{API}/owners/bookings", headers=w["owner_h"])
        assert owner_view.status_code == 200 and token not in owner_view.text


# ------------------------------------------------------------------ check-in
def test_owner_checks_in_once_and_the_token_cannot_be_reused(clean_db):
    w = seed_world(clean_db)
    with payment_app(clean_db) as env:
        b, _, _ = paid_booking(env, w)
    token = _token(clean_db, b["id"])

    out = _check_in(clean_db, w["owner"], token)
    assert out.checkin_status == "checked_in" and out.checked_in_by == w["owner"]
    assert str(out.booking_id) == b["id"]
    row = rows(clean_db, "SELECT checkin_status, checked_in_at, checked_in_by FROM public.bookings")[0]
    assert row["checkin_status"] == "checked_in" and row["checked_in_by"] == w["owner"]
    assert row["checked_in_at"] == out.checked_in_at

    again = _refusal(clean_db, w["owner"], token)
    assert again.status_code == 409 and again.code == "ALREADY_CHECKED_IN"
    after = rows(clean_db, "SELECT checked_in_at, checked_in_by FROM public.bookings")[0]
    assert after["checked_in_at"] == row["checked_in_at"]  # the first check-in is untouched
    audit = rows(clean_db, "SELECT actor_id FROM public.audit_logs WHERE action='booking.checked_in'")
    assert [a["actor_id"] for a in audit] == [w["owner"]]


def test_check_in_is_visible_to_the_customer_and_owner(clean_db):
    w = seed_world(clean_db)
    with payment_app(clean_db) as env:
        b, _, _ = paid_booking(env, w)
        _check_in(clean_db, w["owner"], _token(clean_db, b["id"]))
        mine = env.api.get(f"{API}/bookings/{b['id']}", headers=w["customer_h"]).json()
        assert mine["checkin_status"] == "checked_in" and mine["checked_in_at"]
        owners = env.api.get(f"{API}/owners/bookings", headers=w["owner_h"]).json()["items"]
        assert owners[0]["checkin_status"] == "checked_in"


def test_unknown_token_and_other_owners_token_look_the_same(clean_db):
    w = seed_world(clean_db)
    other_owner = seed_profile(clean_db, "owner")
    with payment_app(clean_db) as env:
        b, _, _ = paid_booking(env, w)
    token = _token(clean_db, b["id"])
    unknown = _refusal(clean_db, w["owner"], "f" * 64)
    foreign = _refusal(clean_db, other_owner, token)
    assert (
        (unknown.status_code, unknown.code)
        == (foreign.status_code, foreign.code)
        == (404, "CHECKIN_TOKEN_INVALID")
    )
    assert unknown.message == foreign.message
    assert rows(clean_db, "SELECT checkin_status FROM public.bookings")[0]["checkin_status"] == "pending"


def test_cancelled_booking_cannot_be_checked_in(clean_db):
    w = seed_world(clean_db)
    with payment_app(clean_db) as env:
        b, _, _ = paid_booking(env, w)
    sql(clean_db, "UPDATE public.bookings SET status='cancelled_by_customer'")
    err = _refusal(clean_db, w["owner"], _token(clean_db, b["id"]))
    assert err.status_code == 409 and err.code == "CHECKIN_NOT_ELIGIBLE"


def test_concurrent_scans_exactly_one_wins(clean_db):
    w = seed_world(clean_db)
    with payment_app(clean_db) as env:
        b, _, _ = paid_booking(env, w)
    token = _token(clean_db, b["id"])

    async def race() -> list[Any]:
        databases = [Database(make_settings(database_url=clean_db)) for _ in range(8)]

        async def scan(database: Database) -> Any:
            async for session in database.session():
                try:
                    out = await CheckinService(session).check_in(w["owner"], token)
                    await session.commit()
                    return out
                except AppError as exc:
                    await session.rollback()
                    return exc

        try:
            return await asyncio.gather(*(scan(d) for d in databases))
        finally:
            for d in databases:
                await d.dispose()

    results = run(race())
    wins = [r for r in results if not isinstance(r, AppError)]
    losses = [r for r in results if isinstance(r, AppError)]
    assert len(wins) == 1 and len(losses) == 7
    assert {r.code for r in losses} == {"ALREADY_CHECKED_IN"}
    assert (
        rows(clean_db, "SELECT count(*) AS n FROM public.audit_logs WHERE action='booking.checked_in'")[0][
            "n"
        ]
        == 1
    )


# ------------------------------------------------------------------ database guards (bypass the service)
def _raw(db: str, query: str, *args: Any) -> None:
    sql(db, query, *args)


def test_database_refuses_a_second_check_in_or_any_change_afterwards(clean_db):
    w = seed_world(clean_db)
    with payment_app(clean_db) as env:
        b, _, _ = paid_booking(env, w)
    _check_in(clean_db, w["owner"], _token(clean_db, b["id"]))
    other_owner = seed_profile(clean_db, "owner")
    for q in (
        "UPDATE public.bookings SET checkin_status='pending', checked_in_at=NULL, checked_in_by=NULL",
        "UPDATE public.bookings SET checked_in_at = now() + interval '1 hour'",
        "UPDATE public.bookings SET checked_in_by = $1",
    ):
        args = (other_owner,) if "$1" in q else ()
        with pytest.raises(asyncpg.IntegrityConstraintViolationError, match="already checked in"):
            _raw(clean_db, q, *args)


def test_database_requires_paid_confirmed_and_the_venue_owner(clean_db):
    w = seed_world(clean_db)
    stranger = seed_profile(clean_db, "owner")
    with payment_app(clean_db) as env:
        held = hold_booking(env, w, hour=9)
        paid, _, _ = paid_booking(env, w, hour=11)
    mark = "UPDATE public.bookings SET checkin_status='checked_in', checked_in_at=now(), checked_in_by=$1 WHERE id=$2"
    with pytest.raises(asyncpg.IntegrityConstraintViolationError, match="paid, confirmed"):
        _raw(clean_db, mark, w["owner"], uuid.UUID(held["id"]))
    with pytest.raises(asyncpg.IntegrityConstraintViolationError, match="owner of its venue"):
        _raw(clean_db, mark, stranger, uuid.UUID(paid["id"]))
    with pytest.raises(asyncpg.IntegrityConstraintViolationError):  # a customer id is not an owner id
        _raw(clean_db, mark, w["customer"], uuid.UUID(paid["id"]))
    assert {r["checkin_status"] for r in rows(clean_db, "SELECT checkin_status FROM public.bookings")} == {
        "pending"
    }


def test_status_time_and_owner_must_agree(clean_db):
    w = seed_world(clean_db)
    with payment_app(clean_db) as env:
        paid_booking(env, w)
    # (the guard trigger and the CHECK constraints both refuse these; which one speaks first does not matter)
    refused = asyncpg.IntegrityConstraintViolationError
    with pytest.raises(refused):  # checked in without a time / owner
        _raw(clean_db, "UPDATE public.bookings SET checkin_status='checked_in'")
    with pytest.raises(refused):  # a time without a status change
        _raw(clean_db, "UPDATE public.bookings SET checked_in_at=now()")
    with pytest.raises(refused):
        _raw(clean_db, "UPDATE public.bookings SET checkin_status='maybe'")
    assert rows(clean_db, "SELECT checkin_status FROM public.bookings")[0]["checkin_status"] == "pending"


def test_tokens_are_unique_immutable_and_hidden_from_api_roles(clean_db):
    w = seed_world(clean_db)
    with payment_app(clean_db) as env:
        b1, _, _ = paid_booking(env, w, hour=9)
        b2, _, _ = paid_booking(env, w, hour=11)
    t1 = _token(clean_db, b1["id"])
    sql(clean_db, "DELETE FROM public.booking_checkin_tokens WHERE booking_id=$1", uuid.UUID(b2["id"]))
    with pytest.raises(asyncpg.UniqueViolationError):  # no two bookings may share a token
        _raw(
            clean_db,
            "INSERT INTO public.booking_checkin_tokens (booking_id, token) VALUES ($1, $2)",
            uuid.UUID(b2["id"]),
            t1,
        )
    with pytest.raises(asyncpg.IntegrityConstraintViolationError, match="cannot be modified"):
        _raw(clean_db, "UPDATE public.booking_checkin_tokens SET token=$1", "a" * 64)
    with pytest.raises(asyncpg.CheckViolationError):
        _raw(
            clean_db,
            "INSERT INTO public.booking_checkin_tokens (booking_id, token) VALUES ($1, 'short')",
            uuid.UUID(b1["id"]),
        )

    from tests.rls_helpers import session_as

    async def probe() -> None:
        for role in ("anon", "authenticated"):
            async with session_as(clean_db, w["owner"], role=role) as c:
                with pytest.raises(DENIED):
                    await c.fetch("SELECT token FROM public.booking_checkin_tokens")

    run(probe())


def test_customer_cannot_check_themselves_in_through_supabase(clean_db):
    w = seed_world(clean_db)
    with payment_app(clean_db) as env:
        paid_booking(env, w)
    from tests.rls_helpers import session_as

    async def probe() -> None:
        async with session_as(clean_db, w["customer"], role="authenticated") as c:
            with pytest.raises(DENIED):
                await c.execute("UPDATE public.bookings SET checkin_status='checked_in'")

    run(probe())


def test_other_customer_cannot_see_checkin_state_of_a_booking(clean_db):
    w = seed_world(clean_db)
    _, other_h = new_customer(clean_db)
    with payment_app(clean_db) as env:
        b, _, _ = paid_booking(env, w)
        assert env.api.get(f"{API}/bookings/{b['id']}", headers=other_h).status_code == 404


# ================================================================== step 2: QR retrieval API
import logging  # noqa: E402

from tests.payment_helpers import create_order, post_webhook, webhook  # noqa: E402


def _qr(env: Any, booking_id: str, headers: dict[str, str]):
    return env.api.get(f"{API}/bookings/{booking_id}/checkin-qr", headers=headers)


def test_paid_booking_returns_a_qr_linked_to_that_booking(clean_db):
    w = seed_world(clean_db)
    with payment_app(clean_db) as env:
        b1, _, _ = paid_booking(env, w, hour=9)
        b2, _, _ = paid_booking(env, w, hour=11)
        r1, r2 = _qr(env, b1["id"], w["customer_h"]), _qr(env, b2["id"], w["customer_h"])
    assert r1.status_code == 200, r1.text
    out = r1.json()
    assert out["booking_id"] == b1["id"] and out["booking_code"] == b1["booking_code"]
    assert out["checkin_status"] == "pending" and out["checked_in_at"] is None
    # the payload is exactly: format version, this booking's id, this booking's own secret token
    assert out["qr_payload"] == f"ZURUV1.{b1['id']}.{_token(clean_db, b1['id'])}"
    assert r2.json()["qr_payload"] == f"ZURUV1.{b2['id']}.{_token(clean_db, b2['id'])}"
    assert out["qr_payload"] != r2.json()["qr_payload"]
    assert "no-store" in r1.headers["cache-control"] and "private" in r1.headers["cache-control"]


def test_qr_is_refused_unless_the_booking_is_paid_and_confirmed(clean_db):
    w = seed_world(clean_db)
    with payment_app(clean_db) as env:
        held = hold_booking(env, w, hour=9)
        r = _qr(env, held["id"], w["customer_h"])
        assert r.status_code == 409 and r.json()["code"] == "CHECKIN_NOT_AVAILABLE"
        # a payment that arrives after the hold expired is recorded, but never makes a bookable QR
        order = create_order(env, held["id"], w["customer_h"]).json()
        sql(clean_db, "UPDATE public.bookings SET expires_at = now() - interval '1 minute'")
        env.api.get(f"{API}/bookings/{held['id']}", headers=w["customer_h"])  # settles -> expired
        gp = env.gw.customer_pays(order["checkout"]["order_id"])
        body, hdr = webhook("payment.captured", gp)
        assert post_webhook(env, body, hdr).status_code == 200
        bk = rows(clean_db, "SELECT status, payment_status FROM public.bookings")[0]
        assert (bk["status"], bk["payment_status"]) == ("expired", "paid")
        r = _qr(env, held["id"], w["customer_h"])
        assert r.status_code == 409 and r.json()["code"] == "CHECKIN_NOT_AVAILABLE"
    assert rows(clean_db, "SELECT 1 FROM public.booking_checkin_tokens") == []


def test_only_the_booking_customer_can_fetch_the_qr(clean_db):
    w = seed_world(clean_db)
    _, other_h = new_customer(clean_db)
    with payment_app(clean_db) as env:
        b, _, _ = paid_booking(env, w)
        assert _qr(env, b["id"], other_h).status_code == 404  # looks like a missing booking
        assert _qr(env, str(uuid.uuid4()), w["customer_h"]).status_code == 404
        assert _qr(env, b["id"], w["owner_h"]).status_code == 403  # the venue owner may not fetch it
        assert env.api.get(f"{API}/bookings/{b['id']}/checkin-qr").status_code == 401


def test_payment_retries_never_create_or_change_the_token(clean_db):
    w = seed_world(clean_db)
    with payment_app(clean_db) as env:
        b, order, gp = paid_booking(env, w)
        first = _token(clean_db, b["id"])
        # the checkout callback is replayed, then the gateway's webhook (twice, different event ids)
        from tests.payment_helpers import sign_checkout

        verify = {
            "razorpay_order_id": gp.order_id,
            "razorpay_payment_id": gp.id,
            "razorpay_signature": sign_checkout(gp.order_id or "", gp.id),
        }
        assert env.api.post(f"{API}/payments/verify", json=verify, headers=w["customer_h"]).status_code == 200
        for _ in range(2):
            body, hdr = webhook("payment.captured", gp)
            assert post_webhook(env, body, hdr).status_code == 200
        first_qr = _qr(env, b["id"], w["customer_h"]).json()["qr_payload"]
        second_qr = _qr(env, b["id"], w["customer_h"]).json()["qr_payload"]
    assert first_qr == second_qr == f"ZURUV1.{b['id']}.{first}"
    assert _token(clean_db, b["id"]) == first
    assert rows(clean_db, "SELECT count(*) AS n FROM public.booking_checkin_tokens")[0]["n"] == 1


def test_concurrent_first_requests_for_a_paid_booking_without_a_token_agree(clean_db):
    """An old paid booking with no token: simultaneous QR requests all get the same single token."""
    w = seed_world(clean_db)
    with payment_app(clean_db) as env:
        b, _, _ = paid_booking(env, w)
        sql(clean_db, "DELETE FROM public.booking_checkin_tokens")
        from concurrent.futures import ThreadPoolExecutor

        with ThreadPoolExecutor(max_workers=6) as pool:
            res = list(pool.map(lambda _: _qr(env, b["id"], w["customer_h"]), range(6)))
    assert {r.status_code for r in res} == {200}
    assert len({r.json()["qr_payload"] for r in res}) == 1
    assert rows(clean_db, "SELECT count(*) AS n FROM public.booking_checkin_tokens")[0]["n"] == 1


def test_a_checked_in_booking_no_longer_returns_a_qr(clean_db):
    w = seed_world(clean_db)
    with payment_app(clean_db) as env:
        b, _, _ = paid_booking(env, w)
        _check_in(clean_db, w["owner"], _token(clean_db, b["id"]))
        out = _qr(env, b["id"], w["customer_h"]).json()
    assert out["checkin_status"] == "checked_in" and out["checked_in_at"] and out["qr_payload"] is None


def test_the_token_never_reaches_the_logs(clean_db, capsys):
    w = seed_world(clean_db)
    with payment_app(clean_db) as env:
        b, _, gp = paid_booking(env, w)
        token = _token(clean_db, b["id"])
        assert _qr(env, b["id"], w["customer_h"]).status_code == 200
        assert _qr(env, b["id"], w["owner_h"]).status_code == 403
        body, hdr = webhook("payment.captured", gp)
        post_webhook(env, body, hdr)
    _check_in(clean_db, w["owner"], token)
    out = capsys.readouterr()
    logged = out.out + out.err
    assert "app.access" in logged  # the access log really was captured
    assert token not in logged
    assert (
        rows(clean_db, "SELECT 1 FROM public.audit_logs WHERE metadata::text LIKE '%' || $1 || '%'", token)
        == []
    )
    assert rows(clean_db, "SELECT 1 FROM public.notifications WHERE body LIKE '%' || $1 || '%'", token) == []


def test_a_failing_statement_does_not_echo_the_token_in_its_error_text(clean_db):
    from sqlalchemy import text

    secret = "ab" * 32

    async def boom() -> str:
        database = Database(make_settings(database_url=clean_db))
        try:
            async for session in database.session():
                try:
                    await session.execute(text("SELECT 1 / 0 WHERE :t = :t"), {"t": secret})
                except Exception as exc:  # noqa: BLE001
                    return str(exc)
        finally:
            await database.dispose()
        return ""

    message = run(boom())
    assert "division by zero" in message and secret not in message


def test_the_admin_monitoring_log_redacts_qr_payloads_and_tokens():
    from app.core import opslog

    secret = "cd" * 32
    records = [
        logging.LogRecord(
            "t", logging.ERROR, "x", 1, f"failed for ZURUV1.{uuid.uuid4()}.{secret}", None, None
        ),
        logging.LogRecord("t", logging.ERROR, "x", 1, f"bad value {secret} here", None, None),
    ]
    handler = opslog.RingHandler(level=logging.WARNING)
    for r in records:
        handler.emit(r)
    shown = " ".join(e["message"] for e in opslog.recent(2))
    assert secret not in shown and "[redacted]" in shown


# ================================================================== step 4: owner scan endpoint
from concurrent.futures import ThreadPoolExecutor  # noqa: E402
from contextlib import ExitStack  # noqa: E402

from app.domain.checkin import parse_qr_payload  # noqa: E402
from tests.booking_helpers import make_app  # noqa: E402

SCAN = f"{API}/owners/bookings/check-in"


def _scan(client: Any, headers: dict[str, str], payload: str):
    return client.post(SCAN, json={"qr_payload": payload}, headers=headers)


def _payload(db: str, booking_id: str) -> str:
    return f"ZURUV1.{booking_id}.{_token(db, booking_id)}"


def test_parse_qr_payload_accepts_only_the_exact_format():
    bid, token = uuid.uuid4(), "ab" * 32
    assert parse_qr_payload(f"ZURUV1.{bid}.{token}") == (bid, token)
    assert parse_qr_payload(f"  ZURUV1.{bid}.{token}\n") == (bid, token)
    for bad in (
        "",
        token,
        f"ZURUV2.{bid}.{token}",
        f"ZURUV1.{bid}.{token[:-1]}",
        f"ZURUV1.{bid}.{token}0",
        f"ZURUV1.not-a-uuid.{token}",
        f"ZURUV1.{bid}.{token.upper()}",
        f"https://example.com/?c=ZURUV1.{bid}.{token}",
        f"ZURUV1.{bid}.{token}.extra",
    ):
        assert parse_qr_payload(bad) is None, bad


def test_owner_scans_a_valid_qr_and_gets_the_booking_details(clean_db):
    w = seed_world(clean_db)
    with payment_app(clean_db) as env:
        b, _, _ = paid_booking(env, w)
        r = _scan(env.api, w["owner_h"], _payload(clean_db, b["id"]))
        assert r.status_code == 200, r.text
        out = r.json()
        assert out["booking_id"] == b["id"] and out["booking_code"] == b["booking_code"]
        assert out["customer_name"] == "Cathy Customer" and out["venue_name"] == "Ace Arena"
        assert out["resource_name"] == "Court 1" and out["payment_status"] == "paid"
        assert out["status"] == "confirmed" and out["checkin_status"] == "checked_in"
        assert out["checked_in_by"] == str(w["owner"]) and out["checked_in_at"]
        starts, ends = rows(
            clean_db, "SELECT starts_at, ends_at FROM public.bookings WHERE id=$1", uuid.UUID(b["id"])
        )[0]
        ist = ZoneInfo("Asia/Kolkata")
        assert out["local_start"] == starts.astimezone(ist).strftime("%H:%M")
        assert out["local_end"] == ends.astimezone(ist).strftime("%H:%M")
        assert out["total_amount_paise"] == 50000
        # the booking itself now says so, for the owner and for the customer
        owner_view = env.api.get(f"{API}/owners/bookings/{b['id']}", headers=w["owner_h"]).json()
        assert owner_view["checkin_status"] == "checked_in"
        mine = env.api.get(f"{API}/bookings/{b['id']}", headers=w["customer_h"]).json()
        assert mine["checkin_status"] == "checked_in" and mine["status"] == "confirmed"
        # the customer's QR is withdrawn
        assert _qr(env, b["id"], w["customer_h"]).json()["qr_payload"] is None


def test_a_second_scan_is_refused_and_changes_nothing(clean_db):
    w = seed_world(clean_db)
    with payment_app(clean_db) as env:
        b, _, _ = paid_booking(env, w)
        code = _payload(clean_db, b["id"])
        assert _scan(env.api, w["owner_h"], code).status_code == 200
        first = rows(clean_db, "SELECT checked_in_at FROM public.bookings")[0]["checked_in_at"]
        again = _scan(env.api, w["owner_h"], code)
        assert again.status_code == 409 and again.json()["code"] == "ALREADY_CHECKED_IN"
        assert again.json()["details"]["booking_code"] == b["booking_code"]
        assert again.json()["details"]["checked_in_at"]
    assert rows(clean_db, "SELECT checked_in_at FROM public.bookings")[0]["checked_in_at"] == first
    assert (
        rows(clean_db, "SELECT count(*) AS n FROM public.audit_logs WHERE action='booking.checked_in'")[0][
            "n"
        ]
        == 1
    )


def test_every_kind_of_bad_code_looks_the_same_and_changes_nothing(clean_db):
    w = seed_world(clean_db)
    other_owner = seed_profile(clean_db, "owner")
    from tests.conftest import auth_headers

    with payment_app(clean_db) as env:
        b1, _, _ = paid_booking(env, w, hour=9)
        b2, _, _ = paid_booking(env, w, hour=11)
        good = _payload(clean_db, b1["id"])
        bad = [
            "hello",
            "ZURUV1." + "0" * 10,
            f"ZURUV1.{uuid.uuid4()}.{'a' * 64}",  # well-formed, unknown token
            f"ZURUV1.{b2['id']}.{_token(clean_db, b1['id'])}",  # booking id does not match the token
        ]
        replies = [_scan(env.api, w["owner_h"], p) for p in bad]
        replies.append(_scan(env.api, auth_headers(other_owner), good))  # someone else's venue
        for r in replies:
            assert r.status_code == 404 and r.json()["code"] == "CHECKIN_TOKEN_INVALID", r.text
        assert len({r.json()["message"] for r in replies}) == 1
        for p in bad + [good]:
            assert p not in "".join(r.text for r in replies)  # nothing the client sent is echoed back
    assert {r["checkin_status"] for r in rows(clean_db, "SELECT checkin_status FROM public.bookings")} == {
        "pending"
    }


def test_only_an_authenticated_owner_can_scan(clean_db):
    w = seed_world(clean_db)
    with payment_app(clean_db) as env:
        b, _, _ = paid_booking(env, w)
        code = _payload(clean_db, b["id"])
        assert _scan(env.api, w["customer_h"], code).status_code == 403
        assert env.api.post(SCAN, json={"qr_payload": code}).status_code == 401
        assert env.api.post(SCAN, json={}, headers=w["owner_h"]).status_code == 422
        too_long = env.api.post(SCAN, json={"qr_payload": "x" * 500}, headers=w["owner_h"])
        assert too_long.status_code == 422 and "x" * 50 not in too_long.text
    assert rows(clean_db, "SELECT checkin_status FROM public.bookings")[0]["checkin_status"] == "pending"


def test_unpaid_and_cancelled_bookings_get_their_own_messages(clean_db):
    w = seed_world(clean_db)
    with payment_app(clean_db) as env:
        held = hold_booking(env, w, hour=7)  # never paid: no token exists
        r = _scan(env.api, w["owner_h"], f"ZURUV1.{held['id']}.{'c' * 64}")
        assert r.status_code == 404 and r.json()["code"] == "CHECKIN_TOKEN_INVALID"

        refunded, _, _ = paid_booking(env, w, hour=9)
        sql(
            clean_db,
            "UPDATE public.bookings SET payment_status='refunded' WHERE id=$1",
            uuid.UUID(refunded["id"]),
        )
        r = _scan(env.api, w["owner_h"], _payload(clean_db, refunded["id"]))
        assert r.status_code == 409 and r.json()["code"] == "CHECKIN_UNPAID"

        cancelled, _, _ = paid_booking(env, w, hour=11)
        sql(
            clean_db,
            "UPDATE public.bookings SET status='cancelled_by_owner' WHERE id=$1",
            uuid.UUID(cancelled["id"]),
        )
        r = _scan(env.api, w["owner_h"], _payload(clean_db, cancelled["id"]))
        assert r.status_code == 409 and r.json()["code"] == "CHECKIN_NOT_ELIGIBLE"
    assert {r["checkin_status"] for r in rows(clean_db, "SELECT checkin_status FROM public.bookings")} == {
        "pending"
    }


def test_simultaneous_scans_over_http_check_in_exactly_once(clean_db):
    w = seed_world(clean_db)
    with payment_app(clean_db) as env:
        b, _, _ = paid_booking(env, w)
    code = _payload(clean_db, b["id"])
    with ExitStack() as stack:
        clients = [stack.enter_context(make_app(clean_db)) for _ in range(8)]
        barrier = __import__("threading").Barrier(len(clients))

        def go(c: Any):
            barrier.wait()
            return _scan(c, w["owner_h"], code)

        with ThreadPoolExecutor(max_workers=len(clients)) as pool:
            results = list(pool.map(go, clients))
    codes = sorted(r.status_code for r in results)
    assert codes == [200] + [409] * 7, [r.text for r in results]
    assert {r.json()["code"] for r in results if r.status_code == 409} == {"ALREADY_CHECKED_IN"}
    assert (
        rows(clean_db, "SELECT count(*) AS n FROM public.audit_logs WHERE action='booking.checked_in'")[0][
            "n"
        ]
        == 1
    )


def test_scanning_never_writes_the_payload_to_the_logs(clean_db, capsys):
    w = seed_world(clean_db)
    with payment_app(clean_db) as env:
        b, _, _ = paid_booking(env, w)
        code = _payload(clean_db, b["id"])
        _scan(env.api, w["owner_h"], code)
        _scan(env.api, w["owner_h"], code)  # the refused repeat
        _scan(env.api, w["owner_h"], code[:-3] + "zzz")  # and a garbled one
    out = capsys.readouterr()
    logged = out.out + out.err
    assert "check-in" in logged  # the access log was captured (path only)
    assert _token(clean_db, b["id"]) not in logged
