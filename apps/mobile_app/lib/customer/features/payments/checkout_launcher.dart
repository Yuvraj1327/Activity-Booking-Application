import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:flutter/widgets.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:razorpay_flutter/razorpay_flutter.dart';

import 'package:zuruv/customer/shared/models/payment.dart';

/// What Razorpay Checkout reported. A [CheckoutSuccess] is only a CLAIM from the device: it is sent
/// to the backend for verification and never treated as a confirmed payment by itself.
sealed class CheckoutResult {
  const CheckoutResult();
}

class CheckoutSuccess extends CheckoutResult {
  const CheckoutSuccess({required this.orderId, required this.paymentId, required this.signature});

  final String orderId;
  final String paymentId;
  final String signature;
}

class CheckoutFailure extends CheckoutResult {
  const CheckoutFailure(this.message);

  final String message;
}

class CheckoutCancelled extends CheckoutResult {
  const CheckoutCancelled();
}

/// The connection dropped inside Checkout: the payment may or may not have gone through.
class CheckoutNetworkError extends CheckoutResult {
  const CheckoutNetworkError();
}

/// Checkout ended without telling us how: no answer within the time limit, the plugin lost its reply, or the
/// app came back to the foreground with nothing delivered. The payment may or may not have gone through, so
/// the server is asked once; the screen is restored either way.
class CheckoutNoResult extends CheckoutResult {
  const CheckoutNoResult();
}

abstract class CheckoutLauncher {
  Future<CheckoutResult> open(CheckoutConfig config);

  /// Stops waiting for a checkout that is still open (the screen is gone). Late results are dropped; the
  /// backend webhook still confirms a payment that went through.
  void abandon();
}

// ------------------------------------------------------------------ plugin events -> results

/// Razorpay's own error codes (razorpay_flutter): NETWORK_ERROR = 0, PAYMENT_CANCELLED = 2.
CheckoutResult checkoutResultFromError(int? code, String? message) {
  if (code == Razorpay.PAYMENT_CANCELLED) return const CheckoutCancelled();
  if (code == Razorpay.NETWORK_ERROR) {
    // Some Checkout versions report a closed window under the network-error code; the message says which it is.
    final closed = (message ?? '').toLowerCase().contains('cancel');
    return closed ? const CheckoutCancelled() : const CheckoutNetworkError();
  }
  return CheckoutFailure(
    (message == null || message.trim().isEmpty) ? 'The payment did not go through.' : message,
  );
}

CheckoutResult checkoutResultFromSuccess(String? orderId, String? paymentId, String? signature) {
  if (orderId == null || paymentId == null || signature == null) {
    return const CheckoutFailure('Payment could not be confirmed. If money was deducted it will be reconciled.');
  }
  return CheckoutSuccess(orderId: orderId, paymentId: paymentId, signature: signature);
}

/// One checkout attempt. The FIRST result wins; anything after it (a duplicated callback, a late event) is
/// ignored and counted. It can never wait for ever: a time limit and an app-resumed watchdog both end it.
class CheckoutSession {
  CheckoutSession({required this.timeout, required this.resumeGrace});

  /// Longest we wait for Checkout to answer (a little longer than the 10 minutes Checkout allows itself).
  final Duration timeout;

  /// After the app returns to the foreground, how long to wait for a reply that should already be there.
  final Duration resumeGrace;

  final Completer<CheckoutResult> _done = Completer<CheckoutResult>();
  Timer? _timeoutTimer;
  Timer? _graceTimer;

  /// Results that arrived after the first one.
  int ignoredResults = 0;

  Future<CheckoutResult> get result => _done.future;
  bool get isDone => _done.isCompleted;

  void start() {
    _timeoutTimer = Timer(timeout, () => deliver(const CheckoutNoResult()));
  }

  /// Returns true only for the result that ended the session.
  bool deliver(CheckoutResult r) {
    if (_done.isCompleted) {
      ignoredResults++;
      return false;
    }
    _timeoutTimer?.cancel();
    _graceTimer?.cancel();
    _timeoutTimer = _graceTimer = null;
    _done.complete(r);
    return true;
  }

  /// Checkout normally answers before the app is shown again. If it did not, it is not going to.
  void appResumed() {
    if (_done.isCompleted) return;
    _graceTimer?.cancel();
    _graceTimer = Timer(resumeGrace, () => deliver(const CheckoutNoResult()));
  }

  void appLeft() {
    _graceTimer?.cancel();
    _graceTimer = null;
  }

  void dispose() {
    _timeoutTimer?.cancel();
    _graceTimer?.cancel();
    _timeoutTimer = _graceTimer = null;
  }
}

/// Real Razorpay Checkout. Only the PUBLIC key id is used here; the order id comes from the backend.
class RazorpayCheckoutLauncher with WidgetsBindingObserver implements CheckoutLauncher {
  RazorpayCheckoutLauncher({
    this.timeout = const Duration(minutes: 11),
    this.resumeGrace = const Duration(seconds: 5),
  });

  final Duration timeout;
  final Duration resumeGrace;
  CheckoutSession? _session;

  @override
  Future<CheckoutResult> open(CheckoutConfig c) {
    abandon(); // never two checkouts at once
    final session = CheckoutSession(timeout: timeout, resumeGrace: resumeGrace)..start();
    _session = session;
    final razorpay = Razorpay();
    WidgetsBinding.instance.addObserver(this);

    razorpay.on(Razorpay.EVENT_PAYMENT_SUCCESS, (PaymentSuccessResponse r) {
      session.deliver(checkoutResultFromSuccess(r.orderId, r.paymentId, r.signature));
    });
    razorpay.on(Razorpay.EVENT_PAYMENT_ERROR, (PaymentFailureResponse r) {
      session.deliver(checkoutResultFromError(r.code, r.message));
    });
    razorpay.on(Razorpay.EVENT_EXTERNAL_WALLET, (ExternalWalletResponse r) {
      // The wallet app takes over; the final result is confirmed by the backend/webhook.
      session.deliver(const CheckoutNetworkError());
    });

    // The plugin's open() is `async void`: a failure inside it is NOT thrown to us. Catch it in a zone, or the
    // screen would wait for ever for a checkout that never opened.
    runZonedGuarded(
      () => razorpay.open({
        'key': c.keyId,
        'order_id': c.orderId,
        'name': c.name,
        'description': c.description,
        'prefill': {
          if (c.prefillName != null) 'name': c.prefillName,
          if (c.prefillEmail != null) 'email': c.prefillEmail,
          if (c.prefillContact != null) 'contact': c.prefillContact,
        },
        'timeout': 600,
      }),
      (error, stack) => session.deliver(const CheckoutFailure('The payment window could not be opened. Please try again.')),
    );

    return session.result.whenComplete(() {
      session.dispose();
      WidgetsBinding.instance.removeObserver(this);
      razorpay.clear();
      if (identical(_session, session)) _session = null;
    });
  }

  @override
  void abandon() => _session?.deliver(const CheckoutNoResult());

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    final s = _session;
    if (s == null) return;
    // Only Android shows Checkout in its own Activity, so only there does "back in the foreground" mean
    // "Checkout is closed". On iOS Checkout is a sheet over the app and the app can come and go while it is open.
    if (defaultTargetPlatform != TargetPlatform.android) return;
    if (state == AppLifecycleState.resumed) {
      s.appResumed();
    } else {
      s.appLeft();
    }
  }
}

final checkoutLauncherProvider = Provider<CheckoutLauncher>((ref) => RazorpayCheckoutLauncher());
