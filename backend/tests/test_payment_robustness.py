"""Customer cancellation / retry, bounded gateway polling, duplicate callbacks, late money, timeouts, and the
isolation of a commission-snapshot failure. Razorpay is the in-memory fake: no real calls, no real keys."""

import logging
from datetime import timedelta

from sqlalchemy import text

from app.services.commission import CommissionService
from app.services.dispatch import sweep_once
from app.services.gateway_throttle import CheckThrottle, payment_checks
from tests.conftest import sql
from tests.payment_helpers import (
    API,
    create_order,
    hold_booking,
    payment_app,
    post_webhook,
    rows,
    seed_world,
    sign_checkout,
    webhook,
)


def verify_body(gp):
    return {
        "razorpay_order_id": gp.order_id,
        "razorpay_payment_id": gp.id,
        "razorpay_signature": sign_checkout(gp.order_id or "", gp.id),
    }


def age_payments(db: str, interval: str) -> None:
    sql(db, f"UPDATE public.payments SET created_at = now() - interval '{interval}'")


class Clock:
    def __init__(self) -> None:
        self.now = 1000.0

    def __call__(self) -> float:
        return self.now


# ------------------------------------------------------------------ cancellation and retry
def test_cancelled_checkout_then_retry_reuses_the_order_and_never_creates_a_second_payment(clean_db):
    w = seed_world(clean_db)
    with payment_app(clean_db) as env:
        b = hold_booking(env, w)
        first = create_order(env, b["id"], w["customer_h"]).json()
        # the customer closes Razorpay Checkout: nothing reaches the backend. Then they tap Pay again, twice.
        again = create_order(env, b["id"], w["customer_h"]).json()
        third = create_order(env, b["id"], w["customer_h"]).json()
        assert first["checkout"]["order_id"] == again["checkout"]["order_id"] == third["checkout"]["order_id"]
        assert first["payment"]["id"] == again["payment"]["id"] == third["payment"]["id"]
        assert env.gw.create_calls == 1  # ONE Razorpay order for the booking
        assert len(rows(clean_db, "SELECT 1 FROM public.payments")) == 1
        # a cancelled checkout is not a failure: the booking is still a live hold and not marked failed
        got = env.api.get(f"{API}/bookings/{b['id']}", headers=w["customer_h"]).json()
        assert got["status"] == "pending_payment" and got["payment_status"] == "pending"
        # the retry then succeeds on that same order and confirms the booking
        gp = env.gw.customer_pays(first["checkout"]["order_id"])
        r = env.api.post(f"{API}/payments/verify", json=verify_body(gp), headers=w["customer_h"])
        assert r.json()["confirmed"] is True
        assert rows(clean_db, "SELECT status FROM public.bookings")[0]["status"] == "confirmed"


def test_cancelled_checkout_after_hold_expiry_cannot_start_a_new_payment(clean_db):
    w = seed_world(clean_db)
    with payment_app(clean_db) as env:
        b = hold_booking(env, w)
        create_order(env, b["id"], w["customer_h"])
        sql(clean_db, "UPDATE public.bookings SET expires_at = now() - interval '1 minute'")
        r = create_order(env, b["id"], w["customer_h"])
        assert r.status_code == 409 and r.json()["code"] == "HOLD_EXPIRED"
        assert env.gw.create_calls == 1


# ------------------------------------------------------------------ the app's polling is rate limited
def test_throttle_unit():
    clock = Clock()
    t = CheckThrottle(clock, max_entries=4)
    assert t.due("a", 10)
    t.mark("a")
    assert not t.due("a", 10)
    clock.now += 9.9
    assert not t.due("a", 10)
    clock.now += 0.2
    assert t.due("a", 10)
    assert t.due("a", 0)  # 0 disables the limit
    for i in range(20):  # memory stays bounded
        t.mark(f"k{i}")
        clock.now += 1
    assert len(t._last) <= 4


def test_reconcile_interval_backs_off_with_age():
    from app.services.payments import reconcile_interval

    assert reconcile_interval(timedelta(minutes=5)) < reconcile_interval(timedelta(hours=1))
    assert reconcile_interval(timedelta(hours=1)) < reconcile_interval(timedelta(hours=10))


def test_app_polling_asks_razorpay_at_most_once_per_interval(clean_db, monkeypatch):
    clock = Clock()
    monkeypatch.setattr(payment_checks, "_clock", clock)
    w = seed_world(clean_db)
    with payment_app(clean_db, payment_status_check_seconds=10) as env:
        b = hold_booking(env, w)
        order = create_order(env, b["id"], w["customer_h"]).json()
        url = f"{API}/payments/{order['payment']['id']}"
        for _ in range(6):  # the app polls every ~3 seconds
            assert env.api.get(url, headers=w["customer_h"]).status_code == 200
            clock.now += 3
        assert env.gw.fetch_order_calls == 2  # t=0 and t=12, not six
        # the customer pays; the next allowed check sees it and confirms
        env.gw.customer_pays(order["checkout"]["order_id"])
        clock.now += 10
        got = env.api.get(url, headers=w["customer_h"]).json()
        assert got["confirmed"] is True and env.gw.fetch_order_calls == 3
        # confirmed payments are never re-checked
        for _ in range(3):
            env.api.get(url, headers=w["customer_h"])
        assert env.gw.fetch_order_calls == 3


def test_status_check_limit_can_be_switched_off(clean_db):
    w = seed_world(clean_db)
    with payment_app(clean_db, payment_status_check_seconds=0) as env:
        b = hold_booking(env, w)
        order = create_order(env, b["id"], w["customer_h"]).json()
        for _ in range(3):
            env.api.get(f"{API}/payments/{order['payment']['id']}", headers=w["customer_h"])
        assert env.gw.fetch_order_calls == 3


# ------------------------------------------------------------------ the background sweep is bounded
def test_sweep_does_not_re_ask_razorpay_about_the_same_open_payment_every_tick(clean_db):
    w = seed_world(clean_db)
    with payment_app(clean_db, payment_reconcile_after_minutes=1) as env:
        b = hold_booking(env, w)
        create_order(env, b["id"], w["customer_h"])  # checkout opened and cancelled: stays `created`
        age_payments(clean_db, "5 minutes")
        for _ in range(5):  # five ticks one after another
            env.api.portal.call(sweep_once, env.api.app)
        assert env.gw.fetch_order_calls == 1


def test_sweep_gives_up_on_abandoned_payments_but_a_late_webhook_still_applies(clean_db):
    w = seed_world(clean_db)
    with payment_app(clean_db, payment_reconcile_after_minutes=1, payment_reconcile_max_age_hours=48) as env:
        b = hold_booking(env, w)
        order = create_order(env, b["id"], w["customer_h"]).json()
        age_payments(clean_db, "3 days")
        for _ in range(3):
            env.api.portal.call(sweep_once, env.api.app)
        assert env.gw.fetch_order_calls == 0  # abandoned for 3 days: no more gateway calls for it
        # money that does arrive later is still applied through the signed webhook (never discarded)
        gp = env.gw.customer_pays(order["checkout"]["order_id"])
        body, hdr = webhook("payment.captured", gp)
        assert post_webhook(env, body, hdr).json()["outcome"] == "applied"
        assert rows(clean_db, "SELECT status FROM public.payments")[0]["status"] == "captured"


def test_sweep_checks_the_newest_open_payments_first_so_old_ones_cannot_starve_them(clean_db):
    from app.services.payments import PaymentService

    async def sweep(app, limit):
        async for session in app.state.db.session():
            return await PaymentService(
                session, app.state.settings, app.state.payment_gateway
            ).reconcile_open(limit=limit)

    w = seed_world(clean_db)
    with payment_app(clean_db, payment_reconcile_after_minutes=1) as env:
        orders = []
        for hour in (9, 10, 11):
            b = hold_booking(env, w, hour=hour)
            orders.append(create_order(env, b["id"], w["customer_h"]).json())
        sql(
            clean_db, "UPDATE public.payments SET created_at = now() - interval '5 hours'"
        )  # two old, abandoned
        sql(
            clean_db,
            "UPDATE public.payments SET created_at = now() - interval '5 minutes' WHERE id = $1::uuid",
            orders[2]["payment"]["id"],
        )
        env.gw.customer_pays(orders[2]["checkout"]["order_id"])  # only the fresh one was really paid
        assert env.api.portal.call(sweep, env.api.app, 1) == 1  # a budget of ONE gateway call
        assert env.gw.fetch_order_calls == 1
        status = {
            r["id"]: r["status"] for r in rows(clean_db, "SELECT id::text, status FROM public.bookings")
        }
        assert status[orders[2]["payment"]["booking_id"]] == "confirmed"  # spent on the fresh payment


# ------------------------------------------------------------------ duplicate callbacks
def test_duplicate_verify_callbacks_do_not_ask_razorpay_again_or_change_anything(clean_db):
    w = seed_world(clean_db)
    with payment_app(clean_db) as env:
        b = hold_booking(env, w)
        order = create_order(env, b["id"], w["customer_h"]).json()
        gp = env.gw.customer_pays(order["checkout"]["order_id"])
        for _ in range(4):
            r = env.api.post(f"{API}/payments/verify", json=verify_body(gp), headers=w["customer_h"])
            assert r.status_code == 200 and r.json()["confirmed"] is True
        assert env.gw.fetch_payment_calls == 1  # only the first one needed Razorpay
        assert (
            len(rows(clean_db, "SELECT 1 FROM public.booking_status_history WHERE to_status='confirmed'"))
            == 1
        )
        assert len(rows(clean_db, "SELECT 1 FROM public.notifications WHERE type='booking.confirmed'")) == 1


def test_duplicate_callback_with_a_forged_signature_is_still_rejected_after_payment(clean_db):
    w = seed_world(clean_db)
    with payment_app(clean_db) as env:
        b = hold_booking(env, w)
        order = create_order(env, b["id"], w["customer_h"]).json()
        gp = env.gw.customer_pays(order["checkout"]["order_id"])
        env.api.post(f"{API}/payments/verify", json=verify_body(gp), headers=w["customer_h"])
        bad = {**verify_body(gp), "razorpay_signature": "0" * 64}
        r = env.api.post(f"{API}/payments/verify", json=bad, headers=w["customer_h"])
        assert r.status_code == 400 and r.json()["code"] == "PAYMENT_SIGNATURE_INVALID"


def test_a_client_success_callback_alone_never_confirms_when_razorpay_says_otherwise(clean_db):
    w = seed_world(clean_db)
    with payment_app(clean_db) as env:
        b = hold_booking(env, w)
        order = create_order(env, b["id"], w["customer_h"]).json()
        failed = env.gw.customer_pays(order["checkout"]["order_id"], status="failed")
        # a (genuinely signed) callback for a payment the gateway reports as failed
        r = env.api.post(f"{API}/payments/verify", json=verify_body(failed), headers=w["customer_h"])
        assert r.status_code == 200 and r.json()["confirmed"] is False and r.json()["status"] == "failed"
        assert rows(clean_db, "SELECT status FROM public.bookings")[0]["status"] != "confirmed"


# ------------------------------------------------------------------ network timeout talking to Razorpay
def test_gateway_timeout_while_verifying_never_confirms_and_never_errors_the_app(clean_db):
    w = seed_world(clean_db)
    with payment_app(clean_db, payment_status_check_seconds=0) as env:
        b = hold_booking(env, w)
        order = create_order(env, b["id"], w["customer_h"]).json()
        gp = env.gw.customer_pays(order["checkout"]["order_id"])
        env.gw.timeout = True
        r = env.api.post(f"{API}/payments/verify", json=verify_body(gp), headers=w["customer_h"])
        assert r.status_code == 200 and r.json()["confirmed"] is False
        # polling while Razorpay keeps timing out answers with the stored state, not a 5xx
        got = env.api.get(f"{API}/payments/{order['payment']['id']}", headers=w["customer_h"])
        assert got.status_code == 200 and got.json()["confirmed"] is False
        assert rows(clean_db, "SELECT status FROM public.bookings")[0]["status"] == "pending_payment"
        # Razorpay answers again: the next check confirms
        env.gw.timeout = False
        got = env.api.get(f"{API}/payments/{order['payment']['id']}", headers=w["customer_h"]).json()
        assert got["confirmed"] is True


# ------------------------------------------------------------------ late payment success
def test_late_success_found_by_the_sweep_after_the_hold_expired_is_flagged_not_confirmed(clean_db):
    w = seed_world(clean_db)
    with payment_app(clean_db, payment_reconcile_after_minutes=1) as env:
        b = hold_booking(env, w)
        order = create_order(env, b["id"], w["customer_h"]).json()
        sql(clean_db, "UPDATE public.bookings SET expires_at = now() - interval '1 minute'")
        env.api.get(f"{API}/bookings/{b['id']}", headers=w["customer_h"])  # settles the hold to `expired`
        env.gw.customer_pays(order["checkout"]["order_id"])  # paid on a slow UPI app; the webhook is lost
        age_payments(clean_db, "5 minutes")
        env.api.portal.call(sweep_once, env.api.app)
        p = rows(clean_db, "SELECT status, review_required, review_reason FROM public.payments")[0]
        assert (
            p["status"] == "captured" and p["review_required"] is True
        )  # the money is recorded, not discarded
        assert p["review_reason"] == "LATE_PAYMENT_BOOKING_EXPIRED"
        assert rows(clean_db, "SELECT status FROM public.bookings")[0]["status"] == "expired"  # not confirmed
        got = env.api.get(f"{API}/payments/{order['payment']['id']}", headers=w["customer_h"]).json()
        assert got["needs_review"] is True and got["confirmed"] is False
        types = [r["type"] for r in rows(clean_db, "SELECT type FROM public.notifications")]
        assert (
            types.count("payment.received") == 1
        )  # the customer is told we got the money and will review it
        assert "booking.confirmed" not in types


def test_late_success_inside_the_hold_still_confirms_through_the_app_poll(clean_db):
    w = seed_world(clean_db)
    with payment_app(clean_db) as env:
        b = hold_booking(env, w)
        order = create_order(env, b["id"], w["customer_h"]).json()
        # checkout reported "cancelled/closed" on the phone, but the UPI payment completed a moment later
        env.gw.customer_pays(order["checkout"]["order_id"])
        got = env.api.get(f"{API}/payments/{order['payment']['id']}", headers=w["customer_h"]).json()
        assert got["confirmed"] is True and got["booking_status"] == "confirmed"


# ------------------------------------------------------------------ commission snapshot failure is isolated
def test_commission_snapshot_failure_never_blocks_booking_payment_or_confirmation(clean_db, monkeypatch):
    async def broken(self, booking, *, at=None, source="booking_created"):
        await self.s.execute(
            text("SELECT 1 FROM public.table_that_does_not_exist")
        )  # e.g. migration not applied

    monkeypatch.setattr(CommissionService, "snapshot_for_booking", broken)
    seen: list[logging.LogRecord] = []

    class Grab(logging.Handler):
        def emit(self, record: logging.LogRecord) -> None:
            seen.append(record)

    log = logging.getLogger("app.services.commission")
    handler = Grab()
    log.addHandler(handler)
    try:
        w = seed_world(clean_db)
        with payment_app(clean_db) as env:
            b = hold_booking(env, w)  # booking creation
            order = create_order(env, b["id"], w["customer_h"])  # order creation
            assert order.status_code == 200
            gp = env.gw.customer_pays(order.json()["checkout"]["order_id"])
            r = env.api.post(f"{API}/payments/verify", json=verify_body(gp), headers=w["customer_h"])
            assert r.status_code == 200 and r.json()["confirmed"] is True  # payment + confirmation
            assert (
                rows(clean_db, "SELECT status, payment_status FROM public.bookings")[0]["status"]
                == "confirmed"
            )
            assert (
                rows(clean_db, "SELECT count(*) AS c FROM public.booking_commission_snapshots")[0]["c"] == 0
            )
    finally:
        log.removeHandler(handler)
    failed = [r for r in seen if r.getMessage() == "commission_snapshot_failed"]
    assert failed, "the failure must still be logged"
    assert failed[0].error_type == "ProgrammingError" and failed[0].sqlstate == "42P01"
