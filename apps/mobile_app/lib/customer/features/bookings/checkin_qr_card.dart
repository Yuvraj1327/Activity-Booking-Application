import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_shared/flutter_shared.dart';
import 'package:qr_flutter/qr_flutter.dart';

import 'package:zuruv/core/constants/tokens.dart';
import 'package:zuruv/core/network/api_helpers.dart';
import 'package:zuruv/customer/core/utils/dates.dart';
import 'package:zuruv/customer/features/booking/booking_providers.dart';
import 'package:zuruv/customer/shared/models/booking.dart';
import 'package:zuruv/customer/shared/repositories/booking_repository.dart';

/// The check-in section of the Booking Details screen.
///
/// * unpaid hold            -> a note that the code appears after payment (no request is made)
/// * paid + confirmed       -> the booking's QR code, fetched from the backend (never built on the device)
/// * checked in             -> a "Checked in" confirmation (no QR is requested or drawn)
/// * anything else          -> nothing
///
/// While the code is on screen the booking is re-read every few seconds (and when the app comes back
/// to the foreground) so the screen flips to "Checked in" as soon as the venue scans it. That poll
/// uses the plain booking endpoint, so the secret is not sent again on every tick.
class CheckinQrSection extends StatelessWidget {
  const CheckinQrSection({super.key, required this.booking});

  final Booking booking;

  @override
  Widget build(BuildContext context) {
    final b = booking;
    if (b.isHold) {
      return const _Panel(
        child: _Note(
            icon: Icons.qr_code_2_rounded,
            text:
                'Your check-in QR code appears here once the payment is complete.'),
      );
    }
    if (b.isCheckedIn && (b.status == 'confirmed' || b.status == 'completed')) {
      return _CheckedIn(booking: b);
    }
    if (b.hasCheckinQr) return _QrCard(booking: b);
    return const SizedBox.shrink();
  }
}

class _QrCard extends ConsumerStatefulWidget {
  const _QrCard({required this.booking});

  final Booking booking;

  @override
  ConsumerState<_QrCard> createState() => _QrCardState();
}

class _QrCardState extends ConsumerState<_QrCard> with WidgetsBindingObserver {
  Timer? _timer;
  bool _checking = false;
  bool _done = false;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    _startPolling();
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    _timer?.cancel();
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) {
      _startPolling();
      _check(); // the venue may have scanned the code while the app was in the background
    } else {
      _timer?.cancel(); // no polling while the app is not visible
    }
  }

  void _startPolling() {
    _timer?.cancel();
    if (_done) return;
    _timer =
        Timer.periodic(ref.read(checkinPollIntervalProvider), (_) => _check());
  }

  Future<void> _check() async {
    if (_checking || _done || !mounted) return;
    _checking = true;
    final id = widget.booking.id;
    try {
      final fresh = await ref.read(bookingRepositoryProvider).get(id);
      if (!mounted || _done) return;
      if (fresh.isCheckedIn || !fresh.hasCheckinQr) {
        // Checked in (or no longer eligible): reload the booking so the whole screen, and the
        // My Bookings tabs, show the new state. This card is replaced by the rebuilt screen, and the
        // auto-disposed QR provider (the secret) goes away with it.
        _done = true;
        _timer?.cancel();
        ref.invalidate(bookingDetailProvider(id));
        ref.read(bookingsRevisionProvider.notifier).state++;
      }
    } catch (_) {
      // A failed background check is ignored; the next tick (or the manual refresh) tries again.
    } finally {
      _checking = false;
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final b = widget.booking;
    final qr = ref.watch(checkinQrProvider(b.id));
    final payload = qr.valueOrNull?.qrPayload;

    Widget body;
    if (payload != null) {
      body = Column(children: [
        Semantics(
          label: 'Check-in QR code for booking ${b.code}',
          image: true,
          child: Container(
            padding: const EdgeInsets.all(Gap.md),
            // Always dark-on-white: scanners need the contrast, whatever the app theme is.
            decoration: BoxDecoration(
                color: Colors.white,
                borderRadius: BorderRadius.circular(Radii.image)),
            child: CheckinQrImage(payload: payload),
          ),
        ),
        const SizedBox(height: Gap.lg),
        Text('Show this QR code at the venue for check-in.',
            textAlign: TextAlign.center, style: theme.textTheme.titleSmall),
        const SizedBox(height: Gap.xs),
        Text('Booking ${b.code}', style: theme.textTheme.bodySmall),
      ]);
    } else if (qr.hasError) {
      final e = qr.error!;
      final unavailable =
          e is ApiException && e.code == 'CHECKIN_NOT_AVAILABLE';
      body = Column(children: [
        _Note(
          icon: Icons.error_outline,
          text: unavailable
              ? 'A check-in QR code is not available for this booking yet.'
              : errorMessage(e),
          error: !unavailable,
        ),
        const SizedBox(height: Gap.md),
        OutlinedButton(
            onPressed: () => ref.invalidate(checkinQrProvider(b.id)),
            child: const Text('Try again')),
      ]);
    } else if (qr.valueOrNull?.isCheckedIn ?? false) {
      body = const _Note(
          icon: Icons.verified_outlined,
          text: 'Checked in. Updating your booking…');
    } else {
      body = const Padding(
        padding: EdgeInsets.symmetric(vertical: Gap.xxl),
        child: SizedBox(
            width: 28,
            height: 28,
            child: CircularProgressIndicator(strokeWidth: 2.5)),
      );
    }
    return _Panel(child: body);
  }
}

/// Draws the QR code. Kept as its own widget so tests can check what is encoded without the secret
/// ever being shown as text.
class CheckinQrImage extends StatelessWidget {
  const CheckinQrImage({super.key, required this.payload});

  final String payload;

  @override
  Widget build(BuildContext context) => QrImageView(
        data: payload,
        size: 220,
        backgroundColor: Colors.white,
        errorCorrectionLevel: QrErrorCorrectLevel.M,
        semanticsLabel: 'Check-in QR code',
      );
}

class _CheckedIn extends StatelessWidget {
  const _CheckedIn({required this.booking});

  final Booking booking;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final at = booking.checkedInAt;
    return _Panel(
      child: Column(children: [
        const Icon(Icons.check_circle_rounded,
            size: 48, color: ZuruvColors.success),
        const SizedBox(height: Gap.sm),
        Text('Checked in', style: theme.textTheme.titleMedium),
        if (at != null) ...[
          const SizedBox(height: Gap.xs),
          Text('Verified by the venue at ${clockTime(at.toLocal())}',
              style: theme.textTheme.bodySmall),
        ],
      ]),
    );
  }
}

class _Panel extends StatelessWidget {
  const _Panel({required this.child});

  final Widget child;

  @override
  Widget build(BuildContext context) {
    final dark = Theme.of(context).brightness == Brightness.dark;
    return Container(
      width: double.infinity,
      margin: const EdgeInsets.only(bottom: Gap.lg),
      padding: const EdgeInsets.all(Gap.xl),
      decoration: BoxDecoration(
        color: dark ? ZuruvColors.darkSurface : ZuruvColors.customerTint,
        borderRadius: BorderRadius.circular(Radii.card),
        border: Border.all(
            color: dark ? ZuruvColors.darkBorder : ZuruvColors.customerBorder),
      ),
      child: child,
    );
  }
}

class _Note extends StatelessWidget {
  const _Note({required this.icon, required this.text, this.error = false});

  final IconData icon;
  final String text;
  final bool error;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Row(children: [
      Icon(icon,
          size: 22,
          color: error ? theme.colorScheme.error : ZuruvColors.textSecondary),
      const SizedBox(width: Gap.md),
      Expanded(child: Text(text, style: theme.textTheme.bodyMedium)),
    ]);
  }
}
