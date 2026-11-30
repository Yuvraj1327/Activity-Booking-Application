import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_shared/flutter_shared.dart';
import 'package:go_router/go_router.dart';

import 'package:zuruv/core/constants/tokens.dart';
import 'package:zuruv/core/network/api_helpers.dart';
import 'package:zuruv/owner/core/utils/format.dart';
import 'package:zuruv/owner/features/bookings/booking_details_screen.dart';
import 'package:zuruv/owner/features/bookings/qr_scanner_view.dart';
import 'package:zuruv/owner/shared/models/models.dart';
import 'package:zuruv/owner/shared/repositories/owner_repository.dart';

enum _Phase { scanning, verifying, success, failure }

/// How a refused scan is explained to the owner.
class _Refusal {
  const _Refusal(this.icon, this.title, this.message, {this.retryable = false});

  final IconData icon;
  final String title;
  final String message;
  final bool retryable; // only "no connection": the same code can safely be sent again
}

/// Scan a customer's booking QR code to check them in.
///
/// The app only reads the code and shows what the server decided. Whether the code is genuine, belongs
/// to one of THIS owner's venues, is paid and has not been used is decided by the backend, which also
/// makes the check-in once-only. While a code is being verified, and while a result is on screen, further
/// scans are ignored, and the camera is switched off.
class ScanCheckinScreen extends ConsumerStatefulWidget {
  const ScanCheckinScreen({super.key});

  @override
  ConsumerState<ScanCheckinScreen> createState() => _ScanCheckinScreenState();
}

class _ScanCheckinScreenState extends ConsumerState<ScanCheckinScreen> {
  _Phase _phase = _Phase.scanning;
  CheckinResult? _result;
  _Refusal? _refusal;
  String? _pendingCode; // kept in memory only, and only so a lost connection can be retried

  Future<void> _verify(String code) async {
    if (_phase != _Phase.scanning && _phase != _Phase.failure) return; // one code at a time
    setState(() {
      _phase = _Phase.verifying;
      _pendingCode = code;
    });
    try {
      final result = await ref.read(ownerRepositoryProvider).checkIn(code);
      if (!mounted) return;
      _pendingCode = null;
      ref.invalidate(bookingDetailProvider(result.bookingId));
      HapticFeedback.mediumImpact();
      setState(() {
        _result = result;
        _phase = _Phase.success;
      });
    } catch (e) {
      if (!mounted) return;
      final refusal = _explain(e);
      if (!refusal.retryable) _pendingCode = null;
      HapticFeedback.heavyImpact();
      setState(() {
        _refusal = refusal;
        _phase = _Phase.failure;
      });
    }
  }

  void _scanNext() => setState(() {
        _phase = _Phase.scanning;
        _result = null;
        _refusal = null;
        _pendingCode = null;
      });

  static _Refusal _explain(Object e) {
    if (e is ApiException) {
      if (e.isNetworkError) {
        return const _Refusal(Icons.wifi_off_rounded, 'No connection', 'Could not reach the server. Check your connection and try again.', retryable: true);
      }
      switch (e.code) {
        case 'CHECKIN_TOKEN_INVALID':
          return const _Refusal(Icons.qr_code_2_rounded, 'Invalid QR code', 'This is not a valid check-in code for your venues. Ask the customer to open their booking and show the QR code again.');
        case 'ALREADY_CHECKED_IN':
          final d = e.details;
          final code = d is Map ? d['booking_code'] as String? : null;
          final at = d is Map && d['checked_in_at'] is String ? DateTime.tryParse(d['checked_in_at'] as String) : null;
          return _Refusal(
            Icons.how_to_reg_outlined,
            'Already checked in',
            '${code == null ? 'This booking' : 'Booking $code'} was already checked in${at == null ? '' : ' at ${_clock(at.toLocal())}'}. A code can only be used once.',
          );
        case 'CHECKIN_UNPAID':
          return const _Refusal(Icons.payments_outlined, 'Booking not paid', 'This booking is not paid, so it cannot be checked in.');
        case 'CHECKIN_NOT_ELIGIBLE':
          return const _Refusal(Icons.event_busy_outlined, 'Booking not active', 'This booking was cancelled or is no longer active, so it cannot be checked in.');
      }
      if (e.statusCode == 429) {
        return const _Refusal(Icons.hourglass_top_rounded, 'Too many scans', 'Please wait a moment and scan again.');
      }
      return _Refusal(Icons.error_outline, 'Could not check in', errorMessage(e));
    }
    return const _Refusal(Icons.error_outline, 'Could not check in', 'Something went wrong. Please try again.');
  }

  static String _clock(DateTime t) => '${t.hour.toString().padLeft(2, '0')}:${t.minute.toString().padLeft(2, '0')}';

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Scan check-in QR')),
      body: switch (_phase) {
        _Phase.scanning => _Scanning(builder: ref.watch(qrScannerBuilderProvider), onCode: _verify),
        _Phase.verifying => const _Verifying(),
        _Phase.success => _Success(result: _result!, onNext: _scanNext),
        _Phase.failure => _Failure(
            refusal: _refusal!,
            onRetry: _pendingCode == null ? null : () => _verify(_pendingCode!),
            onNext: _scanNext,
          ),
      },
    );
  }
}

class _Scanning extends StatelessWidget {
  const _Scanning({required this.builder, required this.onCode});

  final QrScannerBuilder builder;
  final void Function(String code) onCode;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Column(
      children: [
        Expanded(child: builder(context, onCode)),
        Container(
          width: double.infinity,
          padding: const EdgeInsets.all(Gap.xl),
          color: theme.colorScheme.surface,
          child: Text(
            "Point the camera at the customer's booking QR code.",
            textAlign: TextAlign.center,
            style: theme.textTheme.titleSmall,
          ),
        ),
      ],
    );
  }
}

class _Verifying extends StatelessWidget {
  const _Verifying();

  @override
  Widget build(BuildContext context) {
    return Center(
      child: Column(mainAxisSize: MainAxisSize.min, children: [
        const CircularProgressIndicator(),
        const SizedBox(height: Gap.lg),
        Text('Verifying booking…', style: Theme.of(context).textTheme.bodyLarge),
      ]),
    );
  }
}

class _Success extends StatelessWidget {
  const _Success({required this.result, required this.onNext});

  final CheckinResult result;
  final VoidCallback onNext;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final r = result;
    Widget line(String k, String v) => Padding(
          padding: const EdgeInsets.symmetric(vertical: 6),
          child: Row(
            mainAxisAlignment: MainAxisAlignment.spaceBetween,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(k, style: theme.textTheme.bodySmall),
              const SizedBox(width: Gap.lg),
              Flexible(child: Text(v, textAlign: TextAlign.end)),
            ],
          ),
        );
    return ListView(
      padding: const EdgeInsets.all(Gap.page),
      children: [
        const SizedBox(height: Gap.lg),
        const Icon(Icons.check_circle_rounded, size: 72, color: ZuruvColors.success),
        const SizedBox(height: Gap.md),
        Text('Checked in', textAlign: TextAlign.center, style: theme.textTheme.headlineSmall),
        const SizedBox(height: Gap.xs),
        Text('Verified at ${_ScanCheckinScreenState._clock(r.checkedInAt.toLocal())}', textAlign: TextAlign.center, style: theme.textTheme.bodySmall),
        const SizedBox(height: Gap.xxl),
        Text(r.customerName, style: theme.textTheme.titleLarge),
        const SizedBox(height: 4),
        Text('Booking ${r.code}', style: theme.textTheme.bodySmall),
        const SizedBox(height: Gap.lg),
        line('Venue', r.venueName),
        line('Court', r.courtName),
        line('Date', formatDate(DateTime.parse(r.bookingDate))),
        line('Time', '${r.localStart} – ${r.localEnd}'),
        line('Duration', '${r.durationMinutes} min'),
        line('Amount', formatMoney(r.totalAmountPaise, currency: r.currency)),
        line('Payment', r.paymentStatus == 'paid' ? 'Paid' : r.paymentStatus),
        const SizedBox(height: Gap.xxl),
        FilledButton.icon(onPressed: onNext, icon: const Icon(Icons.qr_code_scanner_rounded), label: const Text('Scan next')),
        const SizedBox(height: Gap.sm),
        OutlinedButton(onPressed: () => context.push('/owner/bookings/${r.bookingId}'), child: const Text('View booking')),
      ],
    );
  }
}

class _Failure extends StatelessWidget {
  const _Failure({required this.refusal, required this.onRetry, required this.onNext});

  final _Refusal refusal;
  final VoidCallback? onRetry;
  final VoidCallback onNext;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(Gap.xxl),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(refusal.icon, size: 64, color: theme.colorScheme.error),
            const SizedBox(height: Gap.lg),
            Text(refusal.title, style: theme.textTheme.titleLarge, textAlign: TextAlign.center),
            const SizedBox(height: Gap.sm),
            Text(refusal.message, style: theme.textTheme.bodyMedium, textAlign: TextAlign.center),
            const SizedBox(height: Gap.xxl),
            if (onRetry != null) ...[
              FilledButton(onPressed: onRetry, child: const Text('Try again')),
              const SizedBox(height: Gap.sm),
              OutlinedButton(onPressed: onNext, child: const Text('Scan another code')),
            ] else
              FilledButton.icon(onPressed: onNext, icon: const Icon(Icons.qr_code_scanner_rounded), label: const Text('Scan again')),
          ],
        ),
      ),
    );
  }
}
