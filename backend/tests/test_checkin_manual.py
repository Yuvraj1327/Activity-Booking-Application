"""Manual booking search and "Mark as checked in" (Venue Owner app, Bookings page).

The manual path reuses the QR check-in rules (paid, confirmed, the owner's own venue, inside the time
window, once only), so these tests also prove the two paths cannot both succeed for one booking.
"""

import json
import threading
import uuid
from concurrent.futures import ThreadPoolExecutor
from contextlib import ExitStack
from datetime import timedelta
from typing import Any

import pytest

from tests.booking_helpers import API, make_app, new_customer, seed_world
from tests.checkin_helpers import open_window, paid_booking
from tests.conftest import auth_headers, seed_profile, sql
from tests.payment_helpers import hold_booking, make_admin, payment_app, rows

SEARCH = f"{API}/owners/bookings/search"


def _manual(env: Any, headers: dict[str, str] | None, booking_id: str):
    return env.api.post(f"{API}/owners/bookings/{booking_id}/check-in", headers=headers or {})


def _search(env: Any, headers: dict[str, str], q: str, **params: Any):
    return env.api.get(SEARCH, params={"q": q, **params}, headers=headers)


def _state(db: str, booking_id: str) -> dict[str, Any]:
    return dict(
        rows(
            db,
            "SELECT status, payment_status, checkin_status, checked_in_at, checked_in_by "
            "FROM public.bookings WHERE id=$1",
            uuid.UUID(booking_id),
        )[0]
    )


def _token(db: str, booking_id: str) -> str:
    return rows(
        db, "SELECT token FROM public.booking_checkin_tokens WHERE booking_id=$1", uuid.UUID(booking_id)
    )[0]["token"]


def _set_times(db: str, booking_id: str, start: timedelta, minutes: int = 60) -> None:
    sql(
        db,
        "UPDATE public.bookings SET starts_at = now() + $2, ends_at = now() + $2 + $3 WHERE id = $1",
        uuid.UUID(booking_id), start, timedelta(minutes=minutes),
    )  # fmt: skip


PHONE = "+919876543210"


@pytest.fixture
def world(clean_db):
    w = seed_world(clean_db)
    sql(clean_db, "UPDATE public.profiles SET phone=$2 WHERE id=$1", w["customer"], PHONE)
    return w


# ------------------------------------------------------------------------------------------ search
def test_search_by_reference_name_and_phone_returns_the_booking_details(clean_db, world):
    w = world
    with payment_app(clean_db) as env:
        b, _, _ = paid_booking(env, w)
        code = b["booking_code"]
        queries = [
            code,  # the full booking reference
            code.lower(),  # case does not matter
            code[4:9],  # part of the reference
            b["id"],  # the booking id itself
            "Cathy",  # customer name (partial)
            "cathy cust",
            "9876543210",  # phone, with and without country code and with formatting
            "+91 98765 43210",
            "(+91) 98765-43210",
            "98765",
        ]
        for q in queries:
            r = _search(env, w["owner_h"], q)
            assert r.status_code == 200, (q, r.text)
            items = r.json()["items"]
            assert [i["id"] for i in items] == [b["id"]], q
        item = _search(env, w["owner_h"], code).json()["items"][0]
    assert item["customer_name"] == "Cathy Customer" and item["venue_name"] == "Ace Arena"
    assert (
        item["resource_name"] == "Court 1"
        and item["payment_status"] == "paid"
        and item["status"] == "confirmed"
    )
    assert item["local_start"] and item["local_end"] and item["booking_date"]
    assert item["checkin_status"] == "pending" and item["can_check_in"] is True
    assert item["checkin_block_code"] is None and item["checkin_block_message"] is None
    # the phone number is searchable but is never part of what an owner receives
    assert "9876543210" not in json.dumps(item) and "98765" not in json.dumps(item)


def test_search_input_rules(clean_db, world):
    w = world
    with payment_app(clean_db) as env:
        paid_booking(env, w)
        assert _search(env, w["owner_h"], "ab").status_code == 422  # too short
        r = _search(env, w["owner_h"], "x" * 80)
        assert r.status_code == 422 and "x" * 40 not in r.text  # and never echoed back
        assert env.api.get(SEARCH, headers=w["owner_h"]).status_code == 422
        # wildcards typed by the user match literally, so they cannot be used to list everything
        for q in ("%%%", "___", "C%y", "\\\\\\"):
            assert _search(env, w["owner_h"], q).json()["items"] == [], q
        assert _search(env, w["owner_h"], "zzzzzz").json()["items"] == []
        # a short run of digits is not treated as a phone number
        assert _search(env, w["owner_h"], "987").json()["items"] == []


def test_search_only_covers_the_owners_own_venues_and_roles(clean_db, world):
    w = world
    other = seed_world(clean_db)  # a different owner / venue
    sql(
        clean_db,
        "UPDATE public.profiles SET full_name='Cathy Customer', phone=$2 WHERE id=$1",
        other["customer"],
        PHONE,
    )
    admin_h = make_admin(clean_db)
    with payment_app(clean_db) as env:
        mine, _, _ = paid_booking(env, w)
        theirs, _, _ = paid_booking(env, other)
        for q in ("Cathy", "9876543210", mine["booking_code"], theirs["booking_code"]):
            ids_a = {i["id"] for i in _search(env, w["owner_h"], q).json()["items"]}
            ids_b = {i["id"] for i in _search(env, other["owner_h"], q).json()["items"]}
            assert mine["id"] not in ids_b and theirs["id"] not in ids_a, q
        assert _search(env, w["owner_h"], theirs["booking_code"]).json()["items"] == []
        assert _search(env, w["customer_h"], "Cathy").status_code == 403
        assert _search(env, admin_h, "Cathy").status_code == 403
        assert env.api.get(SEARCH, params={"q": "Cathy"}).status_code == 401


def test_search_shows_every_state_but_not_unpaid_holds(clean_db, world):
    w = world
    with payment_app(clean_db) as env:
        hold_booking(env, w, hour=7)  # an unpaid hold: owners never see these
        ok, _, _ = paid_booking(env, w, hour=9)
        cancelled, _, _ = paid_booking(env, w, hour=11)
        sql(
            clean_db,
            "UPDATE public.bookings SET status='cancelled_by_owner' WHERE id=$1",
            uuid.UUID(cancelled["id"]),
        )
        done, _, _ = paid_booking(env, w, hour=13)
        _manual(env, w["owner_h"], done["id"])
        items = {i["id"]: i for i in _search(env, w["owner_h"], "Cathy").json()["items"]}
    assert set(items) == {ok["id"], cancelled["id"], done["id"]}
    assert items[ok["id"]]["can_check_in"] is True
    assert items[cancelled["id"]]["can_check_in"] is False
    assert items[cancelled["id"]]["checkin_block_code"] == "CHECKIN_NOT_ELIGIBLE"
    assert items[done["id"]]["checkin_status"] == "checked_in" and items[done["id"]]["can_check_in"] is False
    assert items[done["id"]]["checkin_block_code"] == "ALREADY_CHECKED_IN"
    assert items[done["id"]]["checked_in_at"]


def test_search_pages_results(clean_db, world):
    w = world
    with payment_app(clean_db) as env:
        for hour in (9, 11, 13):
            paid_booking(env, w, hour=hour)
        page1 = _search(env, w["owner_h"], "Cathy", limit=2).json()
        page2 = _search(env, w["owner_h"], "Cathy", limit=2, offset=2).json()
    assert len(page1["items"]) == 2 and page1["has_more"] is True
    assert len(page2["items"]) == 1 and page2["has_more"] is False
    assert not ({i["id"] for i in page1["items"]} & {i["id"] for i in page2["items"]})


# ------------------------------------------------------------------------------------ manual check-in
def test_manual_check_in_records_time_and_owner_and_the_customer_sees_it(clean_db, world):
    w = world
    with payment_app(clean_db) as env:
        b, _, _ = paid_booking(env, w)
        r = _manual(env, w["owner_h"], b["id"])
        assert r.status_code == 200, r.text
        out = r.json()
        assert out["checkin_status"] == "checked_in" and out["booking_id"] == b["id"]
        assert out["customer_name"] == "Cathy Customer" and out["payment_status"] == "paid"
        assert out["checked_in_by"] == str(w["owner"]) and out["checked_in_at"]
        st = _state(clean_db, b["id"])
        assert (
            st["checkin_status"] == "checked_in" and st["checked_in_by"] == w["owner"] and st["checked_in_at"]
        )
        assert (st["status"], st["payment_status"]) == ("confirmed", "paid")
        audit = rows(
            clean_db, "SELECT actor_id, metadata FROM public.audit_logs WHERE action='booking.checked_in'"
        )
        assert [(a["actor_id"], json.loads(a["metadata"])["method"]) for a in audit] == [
            (w["owner"], "manual")
        ]
        # the customer app sees it and the QR code is withdrawn; the search now shows it as done
        mine = env.api.get(f"{API}/bookings/{b['id']}", headers=w["customer_h"]).json()
        assert mine["checkin_status"] == "checked_in" and mine["checked_in_at"]
        qr = env.api.get(f"{API}/bookings/{b['id']}/checkin-qr", headers=w["customer_h"]).json()
        assert qr["qr_payload"] is None and qr["checkin_status"] == "checked_in"
        hit = _search(env, w["owner_h"], b["booking_code"]).json()["items"][0]
        assert hit["checkin_status"] == "checked_in" and hit["can_check_in"] is False


def test_manual_check_in_cannot_be_repeated_and_excludes_the_qr_path(clean_db, world):
    w = world
    with payment_app(clean_db) as env:
        first, _, _ = paid_booking(env, w, hour=9)
        second, _, _ = paid_booking(env, w, hour=11)
        scan = lambda b: env.api.post(  # noqa: E731
            f"{API}/owners/bookings/check-in",
            json={"qr_payload": f"ZURUV1.{b['id']}.{_token(clean_db, b['id'])}"},
            headers=w["owner_h"],
        )
        # manual first: every later manual press and the QR code are refused
        assert _manual(env, w["owner_h"], first["id"]).status_code == 200
        stamp = _state(clean_db, first["id"])["checked_in_at"]
        for _ in range(2):
            r = _manual(env, w["owner_h"], first["id"])
            assert r.status_code == 409 and r.json()["code"] == "ALREADY_CHECKED_IN"
        assert scan(first).json()["code"] == "ALREADY_CHECKED_IN"
        # QR first: the manual button is refused
        assert scan(second).status_code == 200
        r = _manual(env, w["owner_h"], second["id"])
        assert r.status_code == 409 and r.json()["code"] == "ALREADY_CHECKED_IN"
        assert r.json()["details"]["booking_code"] == second["booking_code"]
    assert _state(clean_db, first["id"])["checked_in_at"] == stamp  # the first check-in was never overwritten
    assert (
        rows(clean_db, "SELECT count(*) AS n FROM public.audit_logs WHERE action='booking.checked_in'")[0][
            "n"
        ]
        == 2
    )


def test_manual_check_in_belongs_to_the_venue_owner_only(clean_db, world):
    w = world
    stranger = seed_world(clean_db)
    admin_h = make_admin(clean_db)
    with payment_app(clean_db) as env:
        b, _, _ = paid_booking(env, w)
        wrong = _manual(env, stranger["owner_h"], b["id"])  # a real owner, but of another venue
        assert wrong.status_code == 404 and wrong.json()["code"] == "BOOKING_NOT_FOUND"
        missing = _manual(env, w["owner_h"], str(uuid.uuid4()))
        assert (missing.status_code, missing.json()["code"], missing.json()["message"]) == (
            404,
            "BOOKING_NOT_FOUND",
            wrong.json()["message"],
        )
        assert _manual(env, w["customer_h"], b["id"]).status_code == 403
        assert _manual(env, admin_h, b["id"]).status_code == 403
        assert _manual(env, None, b["id"]).status_code == 401
        assert (
            env.api.post(f"{API}/owners/bookings/not-a-uuid/check-in", headers=w["owner_h"]).status_code
            == 422
        )
        # a suspended owner is refused even for their own venue
        sql(clean_db, "UPDATE public.profiles SET status='suspended' WHERE id=$1", w["owner"])
        assert _manual(env, w["owner_h"], b["id"]).status_code in (401, 403)
    assert _state(clean_db, b["id"])["checkin_status"] == "pending"


def test_manual_check_in_refuses_unpaid_cancelled_and_out_of_window(clean_db, world):
    w = world
    with payment_app(clean_db) as env:
        held = hold_booking(env, w, hour=7)
        r = _manual(env, w["owner_h"], held["id"])
        assert r.status_code == 409 and r.json()["code"] == "CHECKIN_UNPAID"

        refunded, _, _ = paid_booking(env, w, hour=9)
        sql(
            clean_db,
            "UPDATE public.bookings SET payment_status='refunded' WHERE id=$1",
            uuid.UUID(refunded["id"]),
        )
        assert _manual(env, w["owner_h"], refunded["id"]).json()["code"] == "CHECKIN_UNPAID"

        cancelled, _, _ = paid_booking(env, w, hour=11)
        sql(
            clean_db,
            "UPDATE public.bookings SET status='cancelled_by_owner' WHERE id=$1",
            uuid.UUID(cancelled["id"]),
        )
        assert _manual(env, w["owner_h"], cancelled["id"]).json()["code"] == "CHECKIN_NOT_ELIGIBLE"

        early, _, _ = paid_booking(env, w, hour=13)
        _set_times(clean_db, early["id"], timedelta(hours=3))
        r = _manual(env, w["owner_h"], early["id"])
        assert r.status_code == 409 and r.json()["code"] == "CHECKIN_TOO_EARLY"
        assert "Check-in opens at" in r.json()["message"]

        late, _, _ = paid_booking(env, w, hour=15)
        _set_times(clean_db, late["id"], timedelta(hours=-3))
        r = _manual(env, w["owner_h"], late["id"])
        assert r.status_code == 409 and r.json()["code"] == "CHECKIN_WINDOW_CLOSED"
    assert {r["checkin_status"] for r in rows(clean_db, "SELECT checkin_status FROM public.bookings")} == {
        "pending"
    }


@pytest.mark.parametrize("scenario", ["ready", "early", "closed", "cancelled", "refunded", "already", "hold"])
def test_search_eligibility_always_agrees_with_the_manual_endpoint(clean_db, world, scenario):
    """Whatever the search says about a booking, pressing the button does exactly that."""
    w = world
    with payment_app(clean_db) as env:
        if scenario == "hold":
            b = hold_booking(env, w)
        else:
            b, _, _ = paid_booking(env, w)
        bid = uuid.UUID(b["id"])
        if scenario == "early":
            _set_times(clean_db, b["id"], timedelta(hours=2))
        elif scenario == "closed":
            _set_times(clean_db, b["id"], timedelta(hours=-3))
        elif scenario == "cancelled":
            sql(clean_db, "UPDATE public.bookings SET status='cancelled_by_customer' WHERE id=$1", bid)
        elif scenario == "refunded":
            sql(clean_db, "UPDATE public.bookings SET payment_status='refunded' WHERE id=$1", bid)
        elif scenario == "already":
            assert _manual(env, w["owner_h"], b["id"]).status_code == 200
        hits = _search(env, w["owner_h"], b["booking_code"]).json()["items"]
        if scenario == "hold":
            assert hits == []  # owners cannot search up unpaid holds
            return
        hit = hits[0]
        pressed = _manual(env, w["owner_h"], b["id"])
    assert hit["can_check_in"] is (pressed.status_code == 200), (scenario, hit, pressed.text)
    if not hit["can_check_in"]:
        assert pressed.json()["code"] == hit["checkin_block_code"]
        assert pressed.json()["message"] == hit["checkin_block_message"]


def test_simultaneous_manual_presses_and_a_scan_check_in_exactly_once(clean_db, world):
    w = world
    with payment_app(clean_db) as env:
        b, _, _ = paid_booking(env, w)
    code = f"ZURUV1.{b['id']}.{_token(clean_db, b['id'])}"
    with ExitStack() as stack:
        clients = [stack.enter_context(make_app(clean_db)) for _ in range(8)]
        barrier = threading.Barrier(len(clients))

        def go(i: int):
            barrier.wait()
            if i == 0:  # one of them is a QR scan
                return clients[i].post(
                    f"{API}/owners/bookings/check-in", json={"qr_payload": code}, headers=w["owner_h"]
                )
            return clients[i].post(f"{API}/owners/bookings/{b['id']}/check-in", headers=w["owner_h"])

        with ThreadPoolExecutor(max_workers=len(clients)) as pool:
            results = list(pool.map(go, range(len(clients))))
    assert sorted(r.status_code for r in results) == [200] + [409] * 7, [r.text for r in results]
    assert {r.json()["code"] for r in results if r.status_code == 409} == {"ALREADY_CHECKED_IN"}
    assert (
        rows(clean_db, "SELECT count(*) AS n FROM public.audit_logs WHERE action='booking.checked_in'")[0][
            "n"
        ]
        == 1
    )


def test_a_customer_cannot_use_the_manual_endpoint_on_their_own_booking(clean_db, world):
    w = world
    other_customer, other_h = new_customer(clean_db)
    with payment_app(clean_db) as env:
        b, _, _ = paid_booking(env, w)
        assert _manual(env, w["customer_h"], b["id"]).status_code == 403
        assert _manual(env, other_h, b["id"]).status_code == 403
        # an owner's token cannot be replayed as a customer's
        assert (
            env.api.post(
                f"{API}/owners/bookings/{b['id']}/check-in", headers=auth_headers(other_customer)
            ).status_code
            == 403
        )
    assert _state(clean_db, b["id"])["checkin_status"] == "pending"
    assert seed_profile(clean_db, "owner")  # (an owner with no venues has nothing to search)
    with payment_app(clean_db) as env:
        lonely = auth_headers(seed_profile(clean_db, "owner"))
        assert _search(env, lonely, "Cathy").json()["items"] == []


def test_the_window_helper_is_what_makes_these_bookings_checkable(clean_db, world):
    """Guards the tests above: a fresh booking really is 'too early' until its window is opened."""
    w = world
    with payment_app(clean_db) as env:
        from tests.payment_helpers import paid_booking as raw_paid_booking

        b, _, _ = raw_paid_booking(env, w)  # days in the future
        assert _manual(env, w["owner_h"], b["id"]).json()["code"] == "CHECKIN_TOO_EARLY"
        open_window(clean_db, b["id"])
        assert _manual(env, w["owner_h"], b["id"]).status_code == 200
