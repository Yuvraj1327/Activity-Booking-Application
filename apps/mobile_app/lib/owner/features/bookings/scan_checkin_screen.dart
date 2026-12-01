import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_shared/flutter_shared.dart';
import 'package:go_router/go_router.dart';

import 'package:zuruv/core/constants/tokens.dart';
import 'package:zuruv/owner/core/utils/format.dart';
import 'package:zuruv/owner/features/bookings/booking_details_screen.dart';
import 'package:zuruv/owner/features/bookings/checkin_messages.dart';
import 'package:zuruv/owner/features/bookings/qr_scanner_view.dart';
import 'package:zuruv/owner/shared/models/models.dart';
import 'package:zuruv/owner/shared/repositories/owner_repository.dart';

enum _Phase { scanning, verifying, success, failure }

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
  CheckinRefusal? _refusal;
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
      final refusal = explainCheckinError(e);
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
        Text('Verified at ${clockHm(r.checkedInAt.toLocal())}', textAlign: TextAlign.center, style: theme.textTheme.bodySmall),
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

  final CheckinRefusal refusal;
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
