// Razorpay payment flow: cancellation, retry, no-answer / timeout, bounded polling, duplicate callbacks, late
// success and cleanup. Everything is faked: no Razorpay, no network, no real keys.
import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_shared/flutter_shared.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:razorpay_flutter/razorpay_flutter.dart';
import 'package:zuruv/customer/features/payments/checkout_launcher.dart';
import 'package:zuruv/customer/features/payments/payment_flow.dart';
import 'package:zuruv/customer/shared/models/payment.dart';
import 'package:zuruv/customer/shared/repositories/booking_repository.dart';
import 'package:zuruv/customer/shared/repositories/payment_repository.dart';

import 'helpers.dart';

void main() {
  const alreadyPaid = ApiException(statusCode: 409, code: 'ALREADY_PAID', message: 'This booking is already paid.');

  final payButton = find.widgetWithText(FilledButton, 'Pay ₹500');
  final tryAgain = find.widgetWithText(FilledButton, 'Try again');
  final spinner = find.byType(CircularProgressIndicator);

  Future<TestEnv> openPayment(
    WidgetTester tester, {
    FakePaymentRepository? payments,
    FakeCheckoutLauncher? checkout,
    PollConfig pollConfig = const PollConfig(interval: Duration.zero, attempts: 3),
  }) async {
    final env = TestEnv(
      bookings: FakeBookingRepository(bookings: [bookingOf('b1', status: 'pending_payment')]),
      payments: payments,
      checkout: checkout,
      pollConfig: pollConfig,
    );
    await env.pump(tester);
    await tester.tap(inNavBar('Bookings'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Ace Arena'));
    await tester.pumpAndSettle();
    await tester.tap(payButton);
    await tester.pumpAndSettle();
    return env;
  }

  Future<void> pay(WidgetTester tester) async {
    await tester.tap(payButton);
    await tester.pumpAndSettle();
  }

  /// Nothing on screen says "working": no spinner, no "Processing", no "Verification in progress".
  void expectNoLoader() {
    expect(spinner, findsNothing);
    expect(find.text('Processing'), findsNothing);
    expect(find.text('Verification in progress'), findsNothing);
  }

  // ------------------------------------------------------------------ cancellation
  group('customer cancels checkout', () {
    testWidgets('the loader is dismissed the moment checkout is closed and nothing is polled', (tester) async {
      final checkout = FakeCheckoutLauncher()..gate = Completer<CheckoutResult>();
      final gate = checkout.gate!;
      final payments = FakePaymentRepository();
      await openPayment(tester, payments: payments, checkout: checkout);
      await tester.tap(payButton);
      await tester.pump();
      await tester.pump();
      // while the payment window is open the screen says so and the button is busy
      expect(find.text('Processing'), findsOneWidget);
      expect(spinner, findsOneWidget);

      gate.complete(const CheckoutCancelled()); // customer closes Razorpay
      await tester.pump();
      await tester.pump();

      expectNoLoader();
      expect(find.text('Payment cancelled'), findsOneWidget);
      expect(find.text('Payment failed'), findsNothing); // a cancellation is not a failure
      expect(tryAgain, findsOneWidget);
      expect(payments.verifies, isEmpty);
      expect(payments.gets, 0); // no polling and no server lookups after a plain cancel
    });

    testWidgets('cancel, then retry: the same order is used and exactly one payment is verified', (tester) async {
      final checkout = FakeCheckoutLauncher([const CheckoutCancelled(), okCheckout()]);
      final payments = FakePaymentRepository();
      await openPayment(tester, payments: payments, checkout: checkout);
      await pay(tester);
      expect(find.text('Payment cancelled'), findsOneWidget);

      await tester.tap(tryAgain);
      await tester.pumpAndSettle();

      expect(find.text('Payment successful'), findsOneWidget);
      expectNoLoader();
      expect(payments.orders, ['b1', 'b1']); // the server hands back the SAME order for the booking
      expect(checkout.opened.map((c) => c.orderId).toSet(), {'order_1'}); // both checkouts used one order
      expect(payments.verifies.length, 1);
    });

    testWidgets('cancelling twice in a row keeps restoring the screen', (tester) async {
      final checkout = FakeCheckoutLauncher([const CheckoutCancelled(), const CheckoutCancelled(), okCheckout()]);
      final payments = FakePaymentRepository();
      await openPayment(tester, payments: payments, checkout: checkout);
      await pay(tester);
      await tester.tap(tryAgain);
      await tester.pumpAndSettle();
      expect(find.text('Payment cancelled'), findsOneWidget);
      expectNoLoader();
      await tester.tap(tryAgain);
      await tester.pumpAndSettle();
      expect(find.text('Payment successful'), findsOneWidget);
      expect(payments.verifies.length, 1);
    });
  });

  // ------------------------------------------------------------------ checkout gives no answer
  group('checkout never answers (timeout)', () {
    const quick = PollConfig(interval: Duration.zero, attempts: 3, checkoutTimeout: Duration(seconds: 30));

    testWidgets('after the time limit the screen is restored and the open checkout is abandoned', (tester) async {
      final checkout = FakeCheckoutLauncher()..gate = Completer<CheckoutResult>(); // never completed
      final payments = FakePaymentRepository()..getResults = [paymentOf(status: 'created')];
      await openPayment(tester, payments: payments, checkout: checkout, pollConfig: quick);
      await tester.tap(payButton);
      await tester.pump();
      await tester.pump(const Duration(seconds: 10));
      expect(find.text('Processing'), findsOneWidget); // still within the limit

      await tester.pump(const Duration(seconds: 25));
      await tester.pump();

      expectNoLoader();
      expect(find.text('Payment cancelled'), findsOneWidget);
      expect(find.textContaining('closed without a result'), findsOneWidget);
      expect(tryAgain, findsOneWidget);
      expect(checkout.abandoned, 1);
      expect(payments.gets, 1); // ONE look in case the money did move; never a polling loop
      expect(payments.verifies, isEmpty);
    });

    testWidgets('if that one look finds the payment captured, it is shown as paid (not lost)', (tester) async {
      final checkout = FakeCheckoutLauncher()..gate = Completer<CheckoutResult>();
      final payments = FakePaymentRepository(); // default: the server says captured + confirmed
      await openPayment(tester, payments: payments, checkout: checkout, pollConfig: quick);
      await tester.tap(payButton);
      await tester.pump();
      await tester.pump(const Duration(seconds: 40));
      await tester.pumpAndSettle();
      expect(find.text('Payment successful'), findsOneWidget);
      expectNoLoader();
    });

    testWidgets('a network drop inside checkout polls a bounded number of times, then stops', (tester) async {
      final payments = FakePaymentRepository()..getResults = [paymentOf(status: 'pending')];
      await openPayment(
        tester,
        payments: payments,
        checkout: FakeCheckoutLauncher([const CheckoutNetworkError()]),
        pollConfig: const PollConfig(interval: Duration.zero, attempts: 4),
      );
      await pay(tester);
      expect(payments.gets, 4); // exactly the budget, not "until it works"
      expect(find.text('Payment pending'), findsOneWidget);
      expect(find.textContaining('still being confirmed'), findsOneWidget);
      expectNoLoader();
      expect(find.widgetWithText(FilledButton, 'Check again'), findsOneWidget);
    });

    testWidgets('polling survives our own server being unreachable and still stops', (tester) async {
      final repo = _AlwaysOfflineGets();
      await openPayment(
        tester,
        payments: repo,
        checkout: FakeCheckoutLauncher([const CheckoutNetworkError()]),
        pollConfig: const PollConfig(interval: Duration.zero, attempts: 5),
      );
      await pay(tester);
      expect(repo.gets, 5);
      expect(find.text('Payment pending'), findsOneWidget);
      expectNoLoader();
    });

    testWidgets('"Check again" asks the server exactly once per tap', (tester) async {
      final payments = FakePaymentRepository()..getResults = [paymentOf(status: 'pending')];
      await openPayment(
        tester,
        payments: payments,
        checkout: FakeCheckoutLauncher([const CheckoutNetworkError()]),
        pollConfig: const PollConfig(interval: Duration.zero, attempts: 2),
      );
      await pay(tester);
      final before = payments.gets;
      await tester.tap(find.widgetWithText(FilledButton, 'Check again'));
      await tester.pumpAndSettle();
      expect(payments.gets, before + 1);
      expectNoLoader();
    });
  });

  // ------------------------------------------------------------------ failure, success, late success
  group('result states', () {
    testWidgets('failed payment: clear message, retry offered, no loader', (tester) async {
      final payments = FakePaymentRepository()..getResults = [paymentOf(status: 'failed')];
      await openPayment(
        tester,
        payments: payments,
        checkout: FakeCheckoutLauncher([const CheckoutFailure('Payment failed at bank')]),
      );
      await pay(tester);
      expect(find.text('Payment failed'), findsOneWidget);
      expect(find.text('Payment failed at bank'), findsOneWidget);
      expect(find.text('Payment cancelled'), findsNothing);
      expectNoLoader();
      expect(tryAgain, findsOneWidget);
      expect(payments.verifies, isEmpty);
    });

    testWidgets('successful payment: only the server confirmation shows success, no loader left', (tester) async {
      final payments = FakePaymentRepository();
      await openPayment(tester, payments: payments);
      await pay(tester);
      expect(find.text('Payment successful'), findsOneWidget);
      expectNoLoader();
      expect(payments.verifies.length, 1);
    });

    testWidgets('late success: cancelled screen, then retry finds the booking was paid -> success', (tester) async {
      // The customer closed Checkout but the UPI payment completed in the background.
      final payments = FakePaymentRepository()..getResults = [confirmedPayment()];
      await openPayment(tester, payments: payments, checkout: FakeCheckoutLauncher([const CheckoutCancelled()]));
      await pay(tester);
      expect(find.text('Payment cancelled'), findsOneWidget);

      payments.createError = alreadyPaid; // the server now knows the booking is paid
      await tester.tap(tryAgain);
      await tester.pumpAndSettle();

      expect(find.text('Payment successful'), findsOneWidget);
      expectNoLoader();
      expect(payments.verifies, isEmpty);
    });

    testWidgets('late success after the hold expired: shown as "received, under review", never as confirmed',
        (tester) async {
      final payments = FakePaymentRepository()
        ..getResults = [paymentOf(status: 'captured', needsReview: true, bookingStatus: 'expired')];
      await openPayment(tester, payments: payments, checkout: FakeCheckoutLauncher([const CheckoutNetworkError()]));
      await pay(tester);
      expect(find.text('Payment received'), findsOneWidget);
      expect(find.textContaining('could not confirm the booking'), findsOneWidget);
      expect(find.text('Payment successful'), findsNothing);
      expect(find.text('Time ran out'), findsNothing); // the money must not be reported as "nothing happened"
      expect(find.widgetWithText(FilledButton, 'Book again'), findsNothing);
      expectNoLoader();
    });

    testWidgets('an unpaid expired hold says time ran out and offers to book again', (tester) async {
      final payments = FakePaymentRepository()..getResults = [paymentOf(status: 'created', bookingStatus: 'expired')];
      await openPayment(tester, payments: payments, checkout: FakeCheckoutLauncher([const CheckoutNetworkError()]));
      await pay(tester);
      expect(find.text('Time ran out'), findsOneWidget);
      expect(find.widgetWithText(FilledButton, 'Book again'), findsOneWidget);
      expectNoLoader();
    });

    testWidgets('an unexpected exception can never leave the spinner on', (tester) async {
      final payments = FakePaymentRepository()..createError = StateError('boom'); // not an ApiException
      await openPayment(tester, payments: payments);
      await pay(tester);
      expect(find.text('Something went wrong'), findsOneWidget);
      expectNoLoader();
      expect(tryAgain, findsOneWidget);
    });

    testWidgets('a checkout that throws while opening is a failure, not an endless spinner', (tester) async {
      final payments = FakePaymentRepository()..getResults = [paymentOf(status: 'failed')];
      await openPayment(tester, payments: payments, checkout: _ThrowingLauncher());
      await pay(tester);
      expect(find.text('Payment failed'), findsOneWidget);
      expectNoLoader();
    });
  });

  // ------------------------------------------------------------------ disposal
  group('leaving the screen', () {
    ProviderContainer make(FakePaymentRepository payments, FakeCheckoutLauncher checkout, PollConfig cfg) =>
        ProviderContainer(overrides: [
          bookingRepositoryProvider.overrideWithValue(FakeBookingRepository(bookings: [bookingOf('b1')])),
          paymentRepositoryProvider.overrideWithValue(payments),
          checkoutLauncherProvider.overrideWithValue(checkout),
          pollConfigProvider.overrideWithValue(cfg),
        ]);

    testWidgets('disposing while checkout is open abandons it and ignores a late result', (tester) async {
      final checkout = FakeCheckoutLauncher()..gate = Completer<CheckoutResult>();
      final gate = checkout.gate!;
      final payments = FakePaymentRepository();
      final c = make(payments, checkout, const PollConfig(interval: Duration.zero, attempts: 3));
      final sub = c.listen(paymentFlowProvider('b1'), (_, __) {});
      unawaited(c.read(paymentFlowProvider('b1').notifier).start());
      await tester.pump();
      await tester.pump();
      expect(sub.read().phase, PayPhase.checkout);

      sub.close(); // the screen is gone: the provider auto-disposes on the next tick
      await tester.pump(const Duration(milliseconds: 1));
      expect(checkout.abandoned, 1);

      gate.complete(okCheckout()); // a late callback must neither verify nor throw
      await tester.pump(const Duration(milliseconds: 1));
      expect(payments.verifies, isEmpty);
      c.dispose();
    });

    testWidgets('disposing while polling cancels the timer: no more server calls, nothing pending', (tester) async {
      final payments = FakePaymentRepository()..getResults = [paymentOf(status: 'pending')];
      final checkout = FakeCheckoutLauncher([const CheckoutNetworkError()]);
      final c = make(payments, checkout, const PollConfig(interval: Duration(seconds: 30), attempts: 8));
      final sub = c.listen(paymentFlowProvider('b1'), (_, __) {});
      unawaited(c.read(paymentFlowProvider('b1').notifier).start());
      await tester.pump(const Duration(seconds: 1));
      expect(sub.read().phase, PayPhase.pending);
      expect(payments.gets, 0);

      sub.close();
      await tester.pump();
      c.dispose();
      await tester.pump(const Duration(minutes: 10));
      expect(payments.gets, 0); // the loop ended with the screen
      expect(checkout.abandoned, 0); // checkout was already finished: nothing to abandon
      // (testWidgets itself fails the test if a Timer is still pending here)
    });

    testWidgets('a second Pay tap while verifying never opens a second checkout', (tester) async {
      final gate = Completer<void>();
      final payments = FakePaymentRepository()..verifyGate = gate;
      final checkout = FakeCheckoutLauncher();
      final c = make(payments, checkout, const PollConfig(interval: Duration.zero, attempts: 3));
      final sub = c.listen(paymentFlowProvider('b1'), (_, __) {});
      final ctl = c.read(paymentFlowProvider('b1').notifier);
      unawaited(ctl.start());
      await tester.pump();
      await tester.pump();
      expect(sub.read().phase, PayPhase.verifying);
      await ctl.start(); // double tap
      await ctl.start();
      gate.complete();
      await tester.pump();
      await tester.pump();
      expect(checkout.opened.length, 1);
      expect(payments.orders.length, 1);
      expect(payments.verifies.length, 1);
      expect(sub.read().phase, PayPhase.success);
      sub.close();
      await tester.pump(const Duration(milliseconds: 1)); // let Riverpod finish its own scheduled clean-up
      await tester.pump(const Duration(milliseconds: 1));
      c.dispose();
    });
  });

  // ------------------------------------------------------------------ plugin events and duplicate callbacks
  group('checkout events', () {
    test('Razorpay error codes map to the right result', () {
      expect(checkoutResultFromError(Razorpay.PAYMENT_CANCELLED, 'Payment processing cancelled by user'),
          isA<CheckoutCancelled>());
      expect(checkoutResultFromError(Razorpay.NETWORK_ERROR, 'Network error'), isA<CheckoutNetworkError>());
      // some Checkout versions report a closed window under the network-error code
      expect(checkoutResultFromError(Razorpay.NETWORK_ERROR, 'Payment Cancelled'), isA<CheckoutCancelled>());
      final failed = checkoutResultFromError(Razorpay.UNKNOWN_ERROR, 'Card declined');
      expect(failed, isA<CheckoutFailure>());
      expect((failed as CheckoutFailure).message, 'Card declined');
      expect((checkoutResultFromError(null, null) as CheckoutFailure).message, isNotEmpty);
      // a bank message that merely mentions "cancel" is still a failure unless it is the network-error code
      expect(checkoutResultFromError(Razorpay.UNKNOWN_ERROR, 'Cancelled by bank'), isA<CheckoutFailure>());
    });

    test('an incomplete success callback is never treated as a payment', () {
      expect(checkoutResultFromSuccess('o', 'p', null), isA<CheckoutFailure>());
      expect(checkoutResultFromSuccess(null, 'p', 's'), isA<CheckoutFailure>());
      expect(checkoutResultFromSuccess('o', 'p', 's'), isA<CheckoutSuccess>());
    });

    test('duplicate callbacks: the first result wins and the rest are ignored', () async {
      final s = CheckoutSession(timeout: const Duration(minutes: 5), resumeGrace: const Duration(seconds: 5))..start();
      expect(s.deliver(okCheckout()), isTrue);
      expect(s.deliver(okCheckout()), isFalse); // the same success twice
      expect(s.deliver(const CheckoutCancelled()), isFalse); // a contradicting late event
      expect(s.ignoredResults, 2);
      expect(await s.result, isA<CheckoutSuccess>());
      s.dispose();
    });

    test('a session with no answer ends by itself after the time limit', () async {
      final s = CheckoutSession(timeout: const Duration(milliseconds: 30), resumeGrace: const Duration(seconds: 5))
        ..start();
      expect(await s.result.timeout(const Duration(seconds: 2)), isA<CheckoutNoResult>());
      s.dispose();
    });

    test('coming back to the app with no result ends the session after the grace period', () async {
      final s = CheckoutSession(timeout: const Duration(minutes: 5), resumeGrace: const Duration(milliseconds: 30))
        ..start();
      s.appResumed();
      expect(await s.result.timeout(const Duration(seconds: 2)), isA<CheckoutNoResult>());
      s.dispose();
    });

    test('a result that arrives during the grace period wins and the watchdog is cancelled', () async {
      final s = CheckoutSession(timeout: const Duration(minutes: 5), resumeGrace: const Duration(milliseconds: 50))
        ..start();
      s.appResumed();
      expect(s.deliver(const CheckoutCancelled()), isTrue);
      await Future<void>.delayed(const Duration(milliseconds: 120));
      expect(s.ignoredResults, 0); // the watchdog never fired
      expect(await s.result, isA<CheckoutCancelled>());
    });

    test('leaving the app again cancels the watchdog', () async {
      final s = CheckoutSession(timeout: const Duration(minutes: 5), resumeGrace: const Duration(milliseconds: 40))
        ..start();
      s.appResumed();
      s.appLeft();
      await Future<void>.delayed(const Duration(milliseconds: 100));
      expect(s.isDone, isFalse);
      s.dispose();
    });
  });

  group('poll schedule', () {
    test('waits grow and are capped', () {
      const c = PollConfig();
      final waits = [for (var i = 0; i < 8; i++) c.delayFor(i)];
      expect(waits.first, const Duration(seconds: 3));
      for (var i = 1; i < waits.length; i++) {
        expect(waits[i] >= waits[i - 1], isTrue);
      }
      expect(waits.last, const Duration(seconds: 15));
      // the whole schedule is bounded: a couple of minutes at most
      expect(waits.fold<Duration>(Duration.zero, (a, b) => a + b) < const Duration(minutes: 3), isTrue);
    });
  });
}

/// Our own server cannot be reached while polling.
class _AlwaysOfflineGets extends FakePaymentRepository {
  @override
  Future<PaymentInfo> get(String paymentId) async {
    gets++;
    throw const ApiException(statusCode: 0, code: 'NETWORK', message: 'offline');
  }
}

class _ThrowingLauncher extends FakeCheckoutLauncher {
  @override
  Future<CheckoutResult> open(CheckoutConfig config) async => throw StateError('plugin not available');
}
