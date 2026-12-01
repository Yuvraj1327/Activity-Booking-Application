import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_shared/flutter_shared.dart';

import 'package:zuruv/core/constants/tokens.dart';
import 'package:zuruv/core/network/api_helpers.dart';
import 'package:zuruv/core/theme/owner_theme.dart';
import 'package:zuruv/owner/core/utils/format.dart';
import 'package:zuruv/owner/features/bookings/checkin_messages.dart';
import 'package:zuruv/owner/shared/models/models.dart';
import 'package:zuruv/owner/shared/repositories/owner_repository.dart';
import 'package:zuruv/owner/shared/widgets/common_widgets.dart';

/// Results of the Bookings search (booking reference, customer name or phone), each with a
/// "Mark as Checked In" button when the server says the booking can be checked in right now.
///
/// The app only displays what the server decided: eligibility, the reasons it is blocked, and the check-in
/// itself all come from the backend, with the same rules as a QR scan.
class BookingSearchResults extends ConsumerStatefulWidget {
  const BookingSearchResults({super.key, required this.query});

  final String query;

  @override
  ConsumerState<BookingSearchResults> createState() => _BookingSearchResultsState();
}

class _BookingSearchResultsState extends ConsumerState<BookingSearchResults> {
  List<OwnerBooking> _items = const [];
  bool _loading = true;
  String? _error;
  String? _busyId; // the booking being checked in: its button is disabled, others cannot start a second one
  int _generation = 0; // ignores answers to a query the owner has already changed

  @override
  void initState() {
    super.initState();
    _load();
  }

  @override
  void didUpdateWidget(BookingSearchResults old) {
    super.didUpdateWidget(old);
    if (old.query != widget.query) _load();
  }

  Future<void> _load({bool quiet = false}) async {
    final mine = ++_generation;
    if (!quiet) {
      setState(() {
        _loading = true;
        _error = null;
      });
    }
    try {
      final page = await ref.read(ownerRepositoryProvider).searchBookings(widget.query);
      if (!mounted || mine != _generation) return;
      setState(() {
        _items = page.items;
        _loading = false;
        _error = null;
      });
    } catch (e) {
      if (!mounted || mine != _generation) return;
      setState(() {
        _loading = false;
        _error = errorMessage(e);
      });
    }
  }

  Future<void> _checkIn(OwnerBooking b) async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (dialogContext) => AlertDialog(
        title: const Text('Mark as checked in?'),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(b.customerName, style: const TextStyle(fontWeight: FontWeight.w700)),
            const SizedBox(height: 4),
            Text('Booking ${b.code}'),
            Text('${b.courtName} · ${time12(b.localStart)} – ${time12(b.localEnd)}'),
            const SizedBox(height: Gap.md),
            const Text('This records the check-in under your account and cannot be undone.'),
          ],
        ),
        actions: [
          TextButton(onPressed: () => Navigator.of(dialogContext).pop(false), child: const Text('Cancel')),
          FilledButton(onPressed: () => Navigator.of(dialogContext).pop(true), child: const Text('Check in')),
        ],
      ),
    );
    if (confirmed != true || !mounted) return;
    setState(() => _busyId = b.id);
    CheckinResult? done;
    CheckinRefusal? refused;
    try {
      done = await ref.read(ownerRepositoryProvider).checkInBooking(b.id);
    } catch (e) {
      refused = explainCheckinError(e);
    }
    if (!mounted) return;
    setState(() => _busyId = null); // stop the spinner before any message is shown
    if (done != null) {
      ScaffoldMessenger.of(context).showSnackBar(
        SnackBar(content: Text('${done.customerName} checked in at ${clockHm(done.checkedInAt.toLocal())}. Booking ${done.code}.')),
      );
    } else if (refused != null) {
      await showDialog<void>(
        context: context,
        builder: (dialogContext) => AlertDialog(
          icon: Icon(refused!.icon, color: Theme.of(dialogContext).colorScheme.error),
          title: Text(refused.title),
          content: Text(refused.message),
          actions: [TextButton(onPressed: () => Navigator.of(dialogContext).pop(), child: const Text('OK'))],
        ),
      );
    }
    if (mounted) await _load(quiet: true); // show what the server now says, success or not
  }

  @override
  Widget build(BuildContext context) {
    if (_loading) return const LoadingView();
    if (_error != null) return ErrorView(message: _error!, onRetry: _load);
    if (_items.isEmpty) {
      return const EmptyState(
        icon: Icons.search_off_rounded,
        title: 'No bookings found',
        message: 'Try the booking ID, the customer\'s name or their phone number. Only bookings at your venues are searched.',
      );
    }
    return RefreshIndicator(
      onRefresh: () => _load(quiet: true),
      child: ListView.separated(
        padding: const EdgeInsets.fromLTRB(Gap.page, Gap.sm, Gap.page, Gap.xxl),
        itemCount: _items.length,
        separatorBuilder: (_, __) => const SizedBox(height: Gap.md),
        itemBuilder: (_, i) => _ResultCard(booking: _items[i], busy: _busyId == _items[i].id, anyBusy: _busyId != null, onCheckIn: () => _checkIn(_items[i])),
      ),
    );
  }
}

class _ResultCard extends StatelessWidget {
  const _ResultCard({required this.booking, required this.busy, required this.anyBusy, required this.onCheckIn});

  final OwnerBooking booking;
  final bool busy;
  final bool anyBusy;
  final VoidCallback onCheckIn;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final b = booking;
    Widget line(String k, String v) => Padding(
          padding: const EdgeInsets.symmetric(vertical: 3),
          child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
            SizedBox(width: 78, child: Text(k, style: theme.textTheme.bodySmall?.copyWith(color: ZuruvColors.textSecondary))),
            Expanded(child: Text(v, style: theme.textTheme.bodyMedium)),
          ]),
        );
    return OwnerCard(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(children: [
            Expanded(
              child: Text(b.customerName, maxLines: 1, overflow: TextOverflow.ellipsis, style: theme.textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w800)),
            ),
            const SizedBox(width: Gap.sm),
            _Pill(b.statusLabel, _statusColors(b.status)),
          ]),
          const SizedBox(height: 2),
          Text('Booking ${b.code}', style: theme.textTheme.bodySmall?.copyWith(color: ZuruvColors.textSecondary)),
          const SizedBox(height: Gap.md),
          line('Venue', b.venueName),
          line('Court', b.courtName),
          line('Date', formatDate(DateTime.parse(b.bookingDate))),
          line('Time slot', '${time12(b.localStart)} – ${time12(b.localEnd)}'),
          Padding(
            padding: const EdgeInsets.symmetric(vertical: 3),
            child: Row(children: [
              SizedBox(width: 78, child: Text('Payment', style: theme.textTheme.bodySmall?.copyWith(color: ZuruvColors.textSecondary))),
              _Pill(_paymentLabel(b.paymentStatus), _paymentColors(b.paymentStatus)),
            ]),
          ),
          const SizedBox(height: Gap.md),
          if (b.isCheckedIn)
            Row(children: [
              const Icon(Icons.check_circle_rounded, size: 20, color: ZuruvColors.success),
              const SizedBox(width: 6),
              Expanded(
                child: Text(
                  b.checkedInAt == null ? 'Checked in' : 'Checked in at ${clockHm(b.checkedInAt!.toLocal())}',
                  style: theme.textTheme.bodyMedium?.copyWith(fontWeight: FontWeight.w700, color: ZuruvColors.success),
                ),
              ),
            ])
          else if (b.canCheckIn)
            SizedBox(
              width: double.infinity,
              child: FilledButton.icon(
                onPressed: anyBusy ? null : onCheckIn,
                icon: busy
                    ? const SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white))
                    : const Icon(Icons.how_to_reg_rounded),
                label: const Text('Mark as Checked In'),
              ),
            )
          else
            Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Icon(Icons.info_outline_rounded, size: 18, color: theme.colorScheme.onSurfaceVariant),
              const SizedBox(width: 6),
              Expanded(child: Text(b.checkinBlockMessage ?? 'This booking cannot be checked in.', style: theme.textTheme.bodySmall)),
            ]),
        ],
      ),
    );
  }

  static (Color, Color) _statusColors(String status) => switch (status) {
        'confirmed' => (ZuruvColors.success, const Color(0xFFE6F7EE)),
        'completed' => (OwnerColors.blue, OwnerColors.tint),
        'refund_pending' => (const Color(0xFFB26A00), const Color(0xFFFFF3E0)),
        'cancelled_by_customer' || 'cancelled_by_owner' || 'cancelled_by_admin' || 'payment_failed' || 'expired' => (ZuruvColors.error, const Color(0xFFFDE8EC)),
        _ => (ZuruvColors.textSecondary, const Color(0xFFF0F0F4)),
      };

  static String _paymentLabel(String s) => switch (s) {
        'paid' => 'Paid',
        'pending' => 'Payment pending',
        'failed' => 'Payment failed',
        'refunded' => 'Refunded',
        'partially_refunded' => 'Partly refunded',
        _ => 'Not paid',
      };

  static (Color, Color) _paymentColors(String s) => switch (s) {
        'paid' => (ZuruvColors.success, const Color(0xFFE6F7EE)),
        'pending' => (const Color(0xFFB26A00), const Color(0xFFFFF3E0)),
        'failed' => (ZuruvColors.error, const Color(0xFFFDE8EC)),
        _ => (ZuruvColors.textSecondary, const Color(0xFFF0F0F4)),
      };
}

class _Pill extends StatelessWidget {
  const _Pill(this.label, this.colors);

  final String label;
  final (Color, Color) colors;

  @override
  Widget build(BuildContext context) => Container(
        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
        decoration: BoxDecoration(color: colors.$2, borderRadius: BorderRadius.circular(20)),
        child: Text(label, maxLines: 1, overflow: TextOverflow.ellipsis, style: TextStyle(fontSize: 11.5, fontWeight: FontWeight.w700, color: colors.$1)),
      );
}
