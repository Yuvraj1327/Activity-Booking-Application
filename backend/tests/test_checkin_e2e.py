"""QR check-in, step 5: the whole journey against the real API and a real (migrated) PostgreSQL.

Customer app calls  ->  FastAPI  ->  PostgreSQL (Supabase schema, RLS, triggers)  <-  Owner app calls.
Razorpay is the only fake (its signature logic is real). Every assertion about "what the database holds"
reads the tables directly, and the Supabase API roles are exercised through RLS.
"""

import json
import os
import re
import uuid
from datetime import UTC, datetime, timedelta
from pathlib import Path
from typing import Any

import pytest

from alembic import command
from tests.booking_helpers import API, new_customer, seed_world
from tests.checkin_helpers import open_window, paid_booking
from tests.conftest import (
    STUB_SQL,
    _admin_exec,
    alembic_config,
    create_migrated_database,
    drop_database,
    require_server,
    run,
    sql,
    with_database,
)
from tests.payment_helpers import hold_booking, make_admin, payment_app, rows
from tests.rls_helpers import session_as

SCAN = f"{API}/owners/bookings/check-in"
TOKEN = re.compile(r"^[0-9a-f]{64}$")


def _qr(env: Any, booking_id: str, headers: dict[str, str]):
    return env.api.get(f"{API}/bookings/{booking_id}/checkin-qr", headers=headers)


def _scan(env: Any, headers: dict[str, str] | None, payload: str):
    return env.api.post(SCAN, json={"qr_payload": payload}, headers=headers or {})


def _token(db: str, booking_id: str) -> str:
    return rows(
        db, "SELECT token FROM public.booking_checkin_tokens WHERE booking_id=$1", uuid.UUID(booking_id)
    )[0]["token"]


def _state(db: str, booking_id: str) -> dict[str, Any]:
    return dict(
        rows(
            db,
            "SELECT status, payment_status, checkin_status, checked_in_at, checked_in_by "
            "FROM public.bookings WHERE id=$1",
            uuid.UUID(booking_id),
        )[0]
    )


def test_complete_journey_customer_to_owner_and_back(clean_db):
    db = clean_db
    venue_a = seed_world(db)  # owner A's venue and a customer
    venue_b = seed_world(db)  # a completely separate owner / venue / customer
    admin_h = make_admin(db)
    bystander, bystander_h = new_customer(db, "Bystander")

    with payment_app(db) as env:
        # ---- 1. an unpaid hold has no QR, no token, and cannot be scanned
        held = hold_booking(env, venue_a, hour=7)
        r = _qr(env, held["id"], venue_a["customer_h"])
        assert r.status_code == 409 and r.json()["code"] == "CHECKIN_NOT_AVAILABLE"
        assert rows(db, "SELECT 1 FROM public.booking_checkin_tokens") == []
        guess = _scan(env, venue_a["owner_h"], f"ZURUV1.{held['id']}.{'ab' * 32}")
        assert guess.status_code == 404 and guess.json()["code"] == "CHECKIN_TOKEN_INVALID"
        assert _state(db, held["id"])["checkin_status"] == "pending"

        # ---- 2. successful payment generates the booking's QR (one unique token per booking)
        booking, _, _ = paid_booking(env, venue_a, hour=9)
        other_booking, _, _ = paid_booking(env, venue_b, hour=9)
        tokens = {
            r["booking_id"]: r["token"]
            for r in rows(db, "SELECT booking_id, token FROM public.booking_checkin_tokens")
        }
        assert set(tokens) == {uuid.UUID(booking["id"]), uuid.UUID(other_booking["id"])}  # not the hold
        assert len(set(tokens.values())) == 2 and all(TOKEN.match(t) for t in tokens.values())
        assert _state(db, booking["id"])["checkin_status"] == "pending"

        # ---- 3. the customer sees the QR on their own booking, and only they can
        qr = _qr(env, booking["id"], venue_a["customer_h"])
        assert qr.status_code == 200
        payload = qr.json()["qr_payload"]
        assert payload == f"ZURUV1.{booking['id']}.{tokens[uuid.UUID(booking['id'])]}"
        assert qr.json()["checkin_status"] == "pending"
        assert _qr(env, booking["id"], bystander_h).status_code == 404
        assert _qr(env, booking["id"], venue_b["customer_h"]).status_code == 404
        assert _qr(env, booking["id"], venue_a["owner_h"]).status_code == 403
        assert _qr(env, other_booking["id"], venue_b["customer_h"]).json()["qr_payload"] != payload
        mine = env.api.get(f"{API}/bookings/{booking['id']}", headers=venue_a["customer_h"]).json()
        assert mine["checkin_status"] == "pending" and mine["checked_in_at"] is None
        assert payload not in json.dumps(mine)  # the booking itself never carries the secret

        # ---- 4. nobody but the owner of THIS venue can check the booking in
        assert _scan(env, None, payload).status_code == 401
        assert _scan(env, venue_a["customer_h"], payload).status_code == 403
        assert _scan(env, bystander_h, payload).status_code == 403
        assert _scan(env, admin_h, payload).status_code == 403
        wrong_owner = _scan(env, venue_b["owner_h"], payload)  # a real owner, but of another venue
        assert wrong_owner.status_code == 404 and wrong_owner.json()["code"] == "CHECKIN_TOKEN_INVALID"
        assert payload not in wrong_owner.text
        assert _state(db, booking["id"])["checkin_status"] == "pending"
        # a suspended owner is refused too, even for their own venue
        sql(db, "UPDATE public.profiles SET status='suspended' WHERE id=$1", venue_a["owner"])
        assert _scan(env, venue_a["owner_h"], payload).status_code in (401, 403)
        sql(db, "UPDATE public.profiles SET status='active' WHERE id=$1", venue_a["owner"])
        assert _state(db, booking["id"])["checkin_status"] == "pending"

        # ---- 5. the right owner scans: checked_in, with time and owner recorded in the database
        before = datetime.now(UTC) - timedelta(seconds=5)
        ok = _scan(env, venue_a["owner_h"], payload)
        assert ok.status_code == 200, ok.text
        body = ok.json()
        assert body["checkin_status"] == "checked_in" and body["booking_id"] == booking["id"]
        assert body["customer_name"] == "Cathy Customer" and body["payment_status"] == "paid"
        st = _state(db, booking["id"])
        assert st["checkin_status"] == "checked_in" and st["checked_in_by"] == venue_a["owner"]
        assert before <= st["checked_in_at"] <= datetime.now(UTC) + timedelta(seconds=5)
        assert (st["status"], st["payment_status"]) == (
            "confirmed",
            "paid",
        )  # payment/booking state untouched
        assert _state(db, other_booking["id"])["checkin_status"] == "pending"  # nobody else was touched
        audit = rows(
            db, "SELECT actor_id, entity_id FROM public.audit_logs WHERE action='booking.checked_in'"
        )
        assert [(a["actor_id"], a["entity_id"]) for a in audit] == [(venue_a["owner"], booking["id"])]

        # ---- 6. the code is spent: duplicate scans are rejected and change nothing
        for _ in range(3):
            again = _scan(env, venue_a["owner_h"], payload)
            assert again.status_code == 409 and again.json()["code"] == "ALREADY_CHECKED_IN"
        assert _state(db, booking["id"])["checked_in_at"] == st["checked_in_at"]
        assert _scan(env, venue_b["owner_h"], payload).status_code == 404  # still nothing for others to learn

        # ---- 7. the customer app sees the update (and the QR is withdrawn)
        after = env.api.get(f"{API}/bookings/{booking['id']}", headers=venue_a["customer_h"]).json()
        assert after["checkin_status"] == "checked_in" and after["checked_in_at"]
        assert after["status"] == "confirmed" and after["payment_status"] == "paid"
        listing = env.api.get(f"{API}/bookings?bucket=upcoming", headers=venue_a["customer_h"]).json()[
            "items"
        ]
        assert {b["id"]: b["checkin_status"] for b in listing}[booking["id"]] == "checked_in"
        gone = _qr(env, booking["id"], venue_a["customer_h"]).json()
        assert gone["checkin_status"] == "checked_in" and gone["qr_payload"] is None
        owner_view = env.api.get(f"{API}/owners/bookings/{booking['id']}", headers=venue_a["owner_h"]).json()
        assert owner_view["checkin_status"] == "checked_in"

        # ---- 8. a booking that is no longer paid cannot be checked in
        sql(
            db,
            "UPDATE public.bookings SET payment_status='refunded', status='cancelled_by_owner' WHERE id=$1",
            uuid.UUID(other_booking["id"]),
        )
        refunded_code = f"ZURUV1.{other_booking['id']}.{_token(db, other_booking['id'])}"
        r = _scan(env, venue_b["owner_h"], refunded_code)
        assert r.status_code == 409 and r.json()["code"] == "CHECKIN_UNPAID"
        assert _qr(env, other_booking["id"], venue_b["customer_h"]).status_code == 409
        assert _state(db, other_booking["id"])["checkin_status"] == "pending"

    # ---- 9. nothing leaked into the other tables the apps can read
    assert (
        rows(
            db,
            "SELECT 1 FROM public.notifications WHERE body LIKE '%' || $1 || '%'",
            tokens[uuid.UUID(booking["id"])],
        )
        == []
    )


def test_supabase_roles_cannot_read_tokens_or_check_anyone_in(clean_db):
    """The Supabase API (anon / authenticated, i.e. what a modified app could send) through RLS."""
    db = clean_db
    w = seed_world(db)
    with payment_app(db) as env:
        booking, _, _ = paid_booking(env, w)
        assert (
            _scan(env, w["owner_h"], f"ZURUV1.{booking['id']}.{_token(db, booking['id'])}").status_code == 200
        )
    other_booking = None
    with payment_app(db) as env:
        other_booking, _, _ = paid_booking(env, w, hour=11)

    async def probe() -> None:
        import asyncpg

        denied = asyncpg.InsufficientPrivilegeError
        # the customer reads their own booking's check-in state, and nothing else of the secret
        async with session_as(db, w["customer"]) as c:
            row = await c.fetchrow(
                "SELECT checkin_status, checked_in_by FROM public.bookings WHERE id=$1",
                uuid.UUID(booking["id"]),
            )
            assert row["checkin_status"] == "checked_in" and row["checked_in_by"] == w["owner"]
            with pytest.raises(denied):
                await c.fetch("SELECT * FROM public.booking_checkin_tokens")
        async with session_as(db, w["owner"]) as c:
            with pytest.raises(denied):
                await c.fetch("SELECT token FROM public.booking_checkin_tokens")
        async with session_as(db, None, role="anon") as c:
            with pytest.raises(denied):
                await c.fetch("SELECT token FROM public.booking_checkin_tokens")
        # nobody can mark a booking checked in through the Supabase API, even if write grants were wrong
        for uid in (w["customer"], w["owner"]):
            async with session_as(db, uid, force_write_grants=True) as c:
                res = await c.execute(
                    "UPDATE public.bookings SET checkin_status='checked_in', checked_in_at=now(), checked_in_by=$1 WHERE id=$2",
                    w["owner"],
                    uuid.UUID(other_booking["id"]),
                )
                assert res == "UPDATE 0"
                assert await c.execute("DELETE FROM public.booking_checkin_tokens") == "DELETE 0"

    run(probe())
    assert _state(db, other_booking["id"])["checkin_status"] == "pending"


def _paid_confirmed_booking_sql(
    db: str, w: dict[str, Any], *, status: str, payment: str, hour: int
) -> uuid.UUID:
    day = datetime.now(UTC).date() + timedelta(days=5)
    start = datetime(day.year, day.month, day.day, hour, 0, tzinfo=UTC)
    return sql(
        db,
        """INSERT INTO public.bookings (booking_code, customer_id, venue_id, resource_id, status, payment_status,
             booking_date, starts_at, ends_at, duration_minutes, base_amount_paise, total_amount_paise,
             venue_name, resource_name, timezone, expires_at)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,60,50000,50000,'Ace Arena','Court 1','Asia/Kolkata',
             CASE WHEN $5 = 'pending_payment' THEN now() + interval '1 hour' END) RETURNING id""",
        "ZUR-" + uuid.uuid4().hex[:8].upper(), w["customer"], w["venue"], w["resource"], status, payment,
        day, start, start + timedelta(hours=1),
    )[0]["id"]  # fmt: skip


def test_migration_gives_existing_paid_bookings_a_token_and_changes_nothing_else(fresh_pre_checkin_db):
    """A database already in production (revision 0013) with bookings in every state, upgraded to 0014."""
    db = fresh_pre_checkin_db
    w = seed_world(db)
    paid = _paid_confirmed_booking_sql(db, w, status="confirmed", payment="paid", hour=3)
    done = _paid_confirmed_booking_sql(db, w, status="completed", payment="paid", hour=4)
    hold = _paid_confirmed_booking_sql(db, w, status="pending_payment", payment="unpaid", hour=5)
    cancelled = _paid_confirmed_booking_sql(db, w, status="cancelled_by_customer", payment="refunded", hour=6)
    before = {
        r["id"]: dict(r)
        for r in rows(db, "SELECT id, status, payment_status, total_amount_paise FROM public.bookings")
    }

    command.upgrade(alembic_config(db), "0014")

    tokens = {
        r["booking_id"]: r["token"]
        for r in rows(db, "SELECT booking_id, token FROM public.booking_checkin_tokens")
    }
    assert set(tokens) == {paid, done}  # only paid + confirmed/completed
    assert len(set(tokens.values())) == 2 and all(TOKEN.match(t) for t in tokens.values())
    after = rows(
        db,
        "SELECT id, status, payment_status, total_amount_paise, checkin_status, checked_in_at, checked_in_by FROM public.bookings",
    )
    assert {r["id"] for r in after} == {paid, done, hold, cancelled}
    for r in after:
        assert {k: r[k] for k in ("id", "status", "payment_status", "total_amount_paise")} == before[r["id"]]
        assert (r["checkin_status"], r["checked_in_at"], r["checked_in_by"]) == ("pending", None, None)

    # a backfilled token works end to end through the API
    open_window(db, paid)
    with payment_app(db) as env:
        qr = _qr(env, str(paid), w["customer_h"]).json()
        assert qr["qr_payload"] == f"ZURUV1.{paid}.{tokens[paid]}"
        assert _scan(env, w["owner_h"], qr["qr_payload"]).status_code == 200

    # and the migration is reversible without touching bookings
    command.downgrade(alembic_config(db), "0013")
    assert len(rows(db, "SELECT id FROM public.bookings")) == 4
    assert rows(db, "SELECT to_regclass('public.booking_checkin_tokens') AS t")[0]["t"] is None
    assert rows(db, "SELECT to_regproc('public.booking_checkin_guard') AS f")[0]["f"] is None
    gone = rows(
        db,
        "SELECT column_name FROM information_schema.columns WHERE table_name='bookings' AND column_name LIKE 'check%'",
    )
    assert gone == []
    command.upgrade(alembic_config(db), "head")
    assert {r["booking_id"] for r in rows(db, "SELECT booking_id FROM public.booking_checkin_tokens")} == {
        paid,
        done,
    }


def test_supabase_sql_editor_route_backfills_the_same_way(sql_files_pre_checkin_db):
    """Same upgrade, but applied the way a Supabase SQL-editor user would: supabase/migrations/015_*.sql."""
    db = sql_files_pre_checkin_db
    w = seed_world(db)
    paid = _paid_confirmed_booking_sql(db, w, status="confirmed", payment="paid", hour=3)
    hold = _paid_confirmed_booking_sql(db, w, status="pending_payment", payment="unpaid", hour=5)
    assert rows(db, "SELECT version_num FROM public.alembic_version")[0]["version_num"] == "0013"

    run(_admin_exec(db, (SQL_DIR / "015_booking_checkin.sql").read_text()))

    assert rows(db, "SELECT version_num FROM public.alembic_version")[0]["version_num"] == "0014"
    tokens = {
        r["booking_id"]: r["token"]
        for r in rows(db, "SELECT booking_id, token FROM public.booking_checkin_tokens")
    }
    assert set(tokens) == {paid} and TOKEN.match(tokens[paid])
    assert {
        r["id"]: r["checkin_status"] for r in rows(db, "SELECT id, checkin_status FROM public.bookings")
    } == {
        paid: "pending",
        hold: "pending",
    }
    open_window(db, paid)
    with payment_app(db) as env:  # the API works on a database built from the SQL files alone
        qr = _qr(env, str(paid), w["customer_h"]).json()
        assert qr["qr_payload"] == f"ZURUV1.{paid}.{tokens[paid]}"
        assert _scan(env, w["owner_h"], qr["qr_payload"]).status_code == 200
        assert _scan(env, w["owner_h"], qr["qr_payload"]).status_code == 409


SQL_DIR = Path(__file__).resolve().parents[2] / "supabase" / "migrations"


@pytest.fixture
def sql_files_pre_checkin_db():
    server = require_server()
    name = f"zuruv_sqlfiles_{uuid.uuid4().hex[:8]}"
    run(_admin_exec(server, f'CREATE DATABASE "{name}"'))
    url = with_database(server, name)
    run(_admin_exec(url, STUB_SQL.read_text()))
    for f in sorted(SQL_DIR.glob("0*.sql")):
        if f.name < "015":
            run(_admin_exec(url, f.read_text()))
    yield url
    drop_database(server, url)


@pytest.fixture
def fresh_pre_checkin_db():
    server = require_server()
    url = create_migrated_database(server)
    command.downgrade(alembic_config(url), "0013")
    yield url
    drop_database(server, url)
    os.environ.pop("ALEMBIC_DATABASE_URL", None)


# --------------------------------------------------------------------------------------------------
# Contract fixture for the Flutter apps. Writes REAL API responses (secret replaced by a dummy) so the
# Flutter tests parse exactly what the server sends. Regenerate with:
#   ZURUV_CONTRACT_OUT=../apps/mobile_app/test/fixtures/checkin_contract.json pytest tests/test_checkin_e2e.py -k contract
# --------------------------------------------------------------------------------------------------
def test_write_contract_fixture_for_the_flutter_apps(clean_db):
    out = os.environ.get("ZURUV_CONTRACT_OUT")
    if not out:
        pytest.skip("set ZURUV_CONTRACT_OUT to regenerate the Flutter contract fixture")
    db = clean_db
    w = seed_world(db)
    dummy = "0123456789abcdef" * 4
    fixture: dict[str, Any] = {}
    with payment_app(db) as env:
        booking, _, _ = paid_booking(env, w)
        real = _token(db, booking["id"])

        def scrub(value: Any) -> Any:
            return json.loads(json.dumps(value).replace(real, dummy))

        def err(resp: Any) -> dict[str, Any]:
            return {"status": resp.status_code, "body": scrub(resp.json())}

        fixture["customer_booking_pending"] = scrub(
            env.api.get(f"{API}/bookings/{booking['id']}", headers=w["customer_h"]).json()
        )
        fixture["customer_qr"] = scrub(_qr(env, booking["id"], w["customer_h"]).json())
        fixture["error_invalid"] = err(_scan(env, w["owner_h"], f"ZURUV1.{uuid.uuid4()}.{'cd' * 32}"))
        ok = _scan(env, w["owner_h"], f"ZURUV1.{booking['id']}.{real}")
        assert ok.status_code == 200
        fixture["scan_success"] = scrub(ok.json())
        fixture["error_already_checked_in"] = err(_scan(env, w["owner_h"], f"ZURUV1.{booking['id']}.{real}"))
        fixture["customer_booking_checked_in"] = scrub(
            env.api.get(f"{API}/bookings/{booking['id']}", headers=w["customer_h"]).json()
        )
        fixture["customer_qr_after_checkin"] = scrub(_qr(env, booking["id"], w["customer_h"]).json())
        fixture["owner_booking_checked_in"] = scrub(
            env.api.get(f"{API}/owners/bookings/{booking['id']}", headers=w["owner_h"]).json()
        )
        fixture["error_not_eligible"] = None
        fixture["error_unpaid"] = None

        second, _, _ = paid_booking(env, w, hour=11)
        sql(db, "UPDATE public.bookings SET payment_status='refunded' WHERE id=$1", uuid.UUID(second["id"]))
        fixture["error_unpaid"] = err(
            _scan(env, w["owner_h"], f"ZURUV1.{second['id']}.{_token(db, second['id'])}")
        )
        third, _, _ = paid_booking(env, w, hour=13)
        sql(db, "UPDATE public.bookings SET status='cancelled_by_owner' WHERE id=$1", uuid.UUID(third["id"]))
        fixture["error_not_eligible"] = err(
            _scan(env, w["owner_h"], f"ZURUV1.{third['id']}.{_token(db, third['id'])}")
        )
        # the time window: a booking that starts in 3 hours, and one whose slot ended 2 hours ago
        early, _, _ = paid_booking(env, w, hour=15)
        sql(db, "UPDATE public.bookings SET starts_at=now() + interval '3 hours', ends_at=now() + interval '4 hours' WHERE id=$1", uuid.UUID(early["id"]))  # fmt: skip
        fixture["error_too_early"] = err(
            _scan(env, w["owner_h"], f"ZURUV1.{early['id']}.{_token(db, early['id'])}")
        )
        late, _, _ = paid_booking(env, w, hour=17)
        sql(db, "UPDATE public.bookings SET starts_at=now() - interval '3 hours', ends_at=now() - interval '2 hours' WHERE id=$1", uuid.UUID(late["id"]))  # fmt: skip
        fixture["error_window_closed"] = err(
            _scan(env, w["owner_h"], f"ZURUV1.{late['id']}.{_token(db, late['id'])}")
        )
        # manual search + "Mark as Checked In" (a different booking, same owner)
        manual, _, _ = paid_booking(env, w, hour=19)
        sql(db, "UPDATE public.profiles SET phone='+919812300001' WHERE id=$1", w["customer"])
        hit = env.api.get(
            f"{API}/owners/bookings/search", params={"q": manual["booking_code"]}, headers=w["owner_h"]
        )
        assert hit.status_code == 200 and "9812300001" not in hit.text
        fixture["search_ready"] = scrub(hit.json())
        done = env.api.post(f"{API}/owners/bookings/{manual['id']}/check-in", headers=w["owner_h"])
        assert done.status_code == 200
        fixture["manual_success"] = scrub(done.json())
        fixture["manual_error_already_checked_in"] = err(
            env.api.post(f"{API}/owners/bookings/{manual['id']}/check-in", headers=w["owner_h"])
        )
        fixture["search_checked_in"] = scrub(
            env.api.get(
                f"{API}/owners/bookings/search", params={"q": manual["booking_code"]}, headers=w["owner_h"]
            ).json()
        )
    Path(out).parent.mkdir(parents=True, exist_ok=True)
    Path(out).write_text(json.dumps(fixture, indent=2, sort_keys=True) + "\n")
    assert real not in Path(out).read_text()
