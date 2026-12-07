import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_shared/flutter_shared.dart';

import 'package:zuruv/customer/shared/models/payment.dart';
import 'package:zuruv/customer/shared/repositories/payment_repository.dart';
import 'package:zuruv/customer/features/booking/booking_providers.dart';
import 'package:zuruv/customer/features/payments/checkout_launcher.dart';

/// Where the payment is. Only [success] means the BACKEND confirmed payment and booking.
enum PayPhase {
  idle,
  creatingOrder, // "Processing"
  checkout, // Razorpay sheet is open
  verifying, // "Verification in progress"
  pending, // "Payment pending": checked with the server, not confirmed yet
  success, // "Payment successful": backend says confirmed
  failed, // "Payment failed": retry is offered
  cancelled, // customer closed checkout: retry is offered
  expired, // the hold ran out: book again
  needsReview, // money taken, booking could not be confirmed
  offline, // network problem talking to OUR server: retry is safe
  error,
}

class PayState {
  const PayState({this.phase = PayPhase.idle, this.message, this.payment});

  final PayPhase phase;
  final String? message;
  final PaymentInfo? payment;

  bool get busy =>
      phase == PayPhase.creatingOrder || phase == PayPhase.checkout || phase == PayPhase.verifying;
}

/// How often / how long to ask the server while a payment is still being confirmed. Polling is always
/// bounded: it stops after [attempts] checks OR once [deadline] has passed, whichever comes first, and the
/// wait between checks grows by [backoff] up to [maxInterval]. Every check is one cheap call to OUR backend
/// (which itself limits how often it asks Razorpay).
class PollConfig {
  const PollConfig({
    this.interval = const Duration(seconds: 3),
    this.attempts = 8,
    this.backoff = 1.5,
    this.maxInterval = const Duration(seconds: 15),
    this.deadline = const Duration(seconds: 90),
    this.checkoutTimeout = const Duration(minutes: 11),
  });

  final Duration interval;
  final int attempts;
  final double backoff;
  final Duration maxInterval;
  final Duration deadline;

  /// Longest the screen waits for Checkout to report anything before it restores itself.
  final Duration checkoutTimeout;

  /// Wait before check number [attempt] (0-based): 3s, 4.5s, 6.75s, 10s, 15s, 15s...
  Duration delayFor(int attempt) {
    var micros = interval.inMicroseconds.toDouble();
    for (var i = 0; i < attempt; i++) {
      micros *= backoff;
    }
    final d = Duration(microseconds: micros.round());
    return d > maxInterval ? maxInterval : d;
  }
}

final pollConfigProvider = Provider<PollConfig>((ref) => const PollConfig());

/// Drives one booking's payment: create order -> Razorpay Checkout -> backend verification ->
/// (poll if the confirmation is delayed). Retries reuse the same order on the server, so tapping
/// "Pay" twice or after a failure or a cancellation can never create a second payment.
///
/// Whatever happens (success, failure, cancellation, no answer from Checkout, a network error, an
/// unexpected exception, the screen being closed) the flow always ends in a state that is not [PayState.busy]
/// and leaves no timer or listener behind.
class PaymentFlowController extends AutoDisposeFamilyNotifier<PayState, String> {
  CheckoutSuccess? _unverified; // a checkout result the server has not acknowledged yet
  String? _paymentId;
  bool _disposed = false;
  bool _inCheckout = false; // THIS controller is waiting on Checkout (so only it may abandon it)
  int _pollRun = 0; // bumping it ends any poll loop that is already running
  Timer? _sleepTimer;
  Completer<void>? _sleeping;

  // Read once: after disposal `ref` can no longer be used, but a flow that is still finishing needs them.
  late PaymentRepository _repo;
  late CheckoutLauncher _launcher;
  late PollConfig _cfg;

  @override
  PayState build(String bookingId) {
    _repo = ref.read(paymentRepositoryProvider);
    _launcher = ref.read(checkoutLauncherProvider);
    _cfg = ref.read(pollConfigProvider);
    ref.onDispose(_shutdown);
    return const PayState();
  }

  void _shutdown() {
    _disposed = true;
    _stopPolling();
    if (_inCheckout) _launcher.abandon();
  }

  void _set(PayState s) {
    if (!_disposed) state = s;
  }

  void _stopPolling() {
    _pollRun++;
    _sleepTimer?.cancel();
    _sleepTimer = null;
    final c = _sleeping;
    if (c != null && !c.isCompleted) c.complete();
    _sleeping = null;
  }

  /// A wait that [_stopPolling] / disposal can cut short (a plain Future.delayed cannot be cancelled).
  Future<void> _sleep(Duration d) {
    final c = Completer<void>();
    _sleeping = c;
    _sleepTimer = Timer(d, () {
      if (!c.isCompleted) c.complete();
    });
    return c.future;
  }

  Future<void> start() async {
    if (_disposed || state.busy) return; // ignore double taps
    // If a checkout result is still waiting for the server, finish that instead of paying again.
    if (_unverified != null && _paymentId != null) return retryVerification();
    _stopPolling();
    try {
      await _pay();
    } catch (_) {
      _set(PayState(
        phase: PayPhase.error,
        message: 'Something went wrong. Please try again.',
        payment: state.payment,
      ));
    }
    _neverStayBusy();
  }

  /// Last line of defence: a spinner must never outlive the flow that started it.
  void _neverStayBusy() {
    if (!_disposed && state.busy) {
      _set(PayState(
        phase: PayPhase.error,
        message: 'Something went wrong. Please try again.',
        payment: state.payment,
      ));
    }
  }

  Future<void> _pay() async {
    _set(const PayState(phase: PayPhase.creatingOrder));
    final CreateOrderResult order;
    try {
      order = await _repo.createOrder(arg);
    } on ApiException catch (e) {
      _set(_fromCreateError(e));
      if (e.code == 'ALREADY_PAID') await _alreadyPaid();
      return;
    } catch (_) {
      _set(const PayState(phase: PayPhase.error, message: 'Something went wrong. Please try again.'));
      return;
    }
    if (_disposed) return;
    _paymentId = order.payment.id;
    _set(PayState(phase: PayPhase.checkout, payment: order.payment));

    CheckoutResult result;
    _inCheckout = true;
    try {
      result = await _launcher.open(order.checkout).timeout(_cfg.checkoutTimeout, onTimeout: () {
        _launcher.abandon();
        return const CheckoutNoResult();
      });
    } catch (_) {
      result = const CheckoutFailure('The payment window could not be opened. Please try again.');
    } finally {
      _inCheckout = false;
    }
    if (_disposed) return;

    switch (result) {
      case CheckoutSuccess():
        _unverified = result;
        await _verify(result);
      case CheckoutFailure(:final message):
        _set(PayState(phase: PayPhase.failed, message: message, payment: order.payment));
        // The webhook may still report something different; look once without blocking the user.
        await _look(order.payment.id);
      case CheckoutCancelled():
        // The customer closed the window: restore the screen at once. Nothing was charged that we know of, so
        // nothing is polled; the same order is reused if they pay again.
        _set(PayState(phase: PayPhase.cancelled, payment: order.payment));
      case CheckoutNoResult():
        // Checkout ended without saying how. Restore the screen first, then ask the server ONCE in case the
        // payment did go through (it then flips to success / "received" by itself).
        _set(PayState(
          phase: PayPhase.cancelled,
          message: 'The payment window closed without a result. If money was deducted your booking '
              'will be confirmed automatically; otherwise you can try again.',
          payment: order.payment,
        ));
        await _look(order.payment.id);
      case CheckoutNetworkError():
        // The payment may have gone through even though the device lost connection.
        await _poll(order.payment.id);
    }
  }

  /// "This booking is already paid" from create-order: the money is in, so confirm it from the server record
  /// instead of leaving the customer on a dead end.
  Future<void> _alreadyPaid() async {
    if (_disposed) return;
    ref.invalidate(bookingDetailProvider(arg));
    final id = _paymentId;
    if (id != null) await _look(id);
  }

  PayState _fromCreateError(ApiException e) {
    if (e.isNetworkError) {
      return const PayState(
        phase: PayPhase.offline,
        message: 'Cannot reach the server. Check your connection and try again.',
      );
    }
    return switch (e.code) {
      'HOLD_EXPIRED' || 'BOOKING_NOT_PAYABLE' => PayState(phase: PayPhase.expired, message: e.message),
      'ALREADY_PAID' => const PayState(phase: PayPhase.pending, message: 'This booking is already paid.'),
      _ => PayState(phase: PayPhase.error, message: e.message),
    };
  }

  Future<void> retryVerification() async {
    final s = _unverified;
    if (s == null || state.busy || _disposed) return;
    try {
      await _verify(s);
    } catch (_) {
      _set(PayState(phase: PayPhase.offline, message: 'Please try again.', payment: state.payment));
    }
    _neverStayBusy();
  }

  Future<void> _verify(CheckoutSuccess s) async {
    final id = _paymentId!;
    _set(PayState(phase: PayPhase.verifying, payment: state.payment));
    try {
      final p = await _repo.verify(orderId: s.orderId, paymentId: s.paymentId, signature: s.signature);
      _unverified = null;
      await _settle(p);
    } on ApiException catch (e) {
      if (e.isNetworkError) {
        // Keep the checkout result so "Try again" re-sends the same verification.
        _set(PayState(
          phase: PayPhase.offline,
          message: 'Payment received by the gateway. Reconnect so we can confirm it.',
          payment: state.payment,
        ));
      } else if (e.code == 'PAYMENT_SIGNATURE_INVALID') {
        _unverified = null;
        _set(PayState(phase: PayPhase.failed, message: 'The payment could not be verified.', payment: state.payment));
      } else {
        _unverified = null;
        await _poll(id); // the server could not decide right now: check its record
      }
    }
  }

  /// Turns the server's answer into a screen state. Success requires `confirmed == true`.
  /// [poll] false = a person asked for this one check: if it is still undecided, say so and stop.
  Future<void> _settle(PaymentInfo p, {bool poll = true}) async {
    if (_disposed) return;
    if (p.confirmed) {
      ref.read(bookingsRevisionProvider.notifier).state++;
      ref.invalidate(bookingDetailProvider(arg));
      _set(PayState(phase: PayPhase.success, payment: p));
    } else if (p.needsReview) {
      ref.invalidate(bookingDetailProvider(arg));
      _set(PayState(
        phase: PayPhase.needsReview,
        message: 'We received your payment but could not confirm the booking. Our team will review it.',
        payment: p,
      ));
    } else if (p.isFailed) {
      _set(PayState(phase: PayPhase.failed, message: p.failureReason ?? 'The payment did not go through.', payment: p));
    } else if (p.bookingStatus == 'expired') {
      _set(PayState(phase: PayPhase.expired, message: 'The payment time for this booking ran out.', payment: p));
    } else if (poll) {
      await _poll(p.id, first: p);
    } else {
      _set(PayState(
        phase: PayPhase.pending,
        message: 'Still waiting for the bank. Please check again in a moment.',
        payment: p,
      ));
    }
  }

  /// Polls the server record while confirmation is delayed: bounded by attempts AND a deadline, with growing
  /// waits, cancelled by disposal or by a newer poll. Ends in [PayPhase.pending] if it is still undecided: the
  /// webhook will confirm later and "Check again" re-asks.
  Future<void> _poll(String paymentId, {PaymentInfo? first}) async {
    final run = ++_pollRun;
    _set(PayState(phase: PayPhase.pending, payment: first ?? state.payment));
    final clock = Stopwatch()..start();
    for (var i = 0; i < _cfg.attempts; i++) {
      await _sleep(_cfg.delayFor(i));
      if (_disposed || run != _pollRun) return;
      if (clock.elapsed >= _cfg.deadline) break;
      try {
        final p = await _repo.get(paymentId);
        if (_disposed || run != _pollRun) return;
        if (p.confirmed || p.needsReview || p.isFailed || p.bookingStatus == 'expired') {
          await _settle(p, poll: false);
          return;
        }
        _set(PayState(phase: PayPhase.pending, payment: p));
      } catch (_) {
        // Network blip: keep polling; the state stays "pending".
      }
    }
    if (_disposed || run != _pollRun) return;
    _set(PayState(
      phase: PayPhase.pending,
      message: 'Your payment is still being confirmed. We will notify you as soon as it is.',
      payment: state.payment,
    ));
  }

  /// One quiet look at the server record that only ever UPGRADES the screen (paid / needs review).
  Future<void> _look(String paymentId) async {
    try {
      final p = await _repo.get(paymentId);
      if (p.confirmed || p.needsReview) await _settle(p, poll: false);
    } catch (_) {
      // Best effort: the screen already shows the right retry state.
    }
  }

  /// "Check again" on the pending screen: exactly one check per tap.
  Future<void> checkAgain() async {
    final id = _paymentId ?? state.payment?.id;
    if (id == null || state.busy || _disposed) return;
    _stopPolling();
    _set(PayState(phase: PayPhase.verifying, payment: state.payment));
    try {
      await _settle(await _repo.get(id), poll: false);
    } catch (_) {
      _set(PayState(
        phase: PayPhase.pending,
        message: 'Still unable to confirm. Please try again in a moment.',
        payment: state.payment,
      ));
    }
    _neverStayBusy();
  }
}

final paymentFlowProvider =
    NotifierProvider.autoDispose.family<PaymentFlowController, PayState, String>(PaymentFlowController.new);
