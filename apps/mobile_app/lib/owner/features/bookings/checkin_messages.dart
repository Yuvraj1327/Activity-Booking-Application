import 'package:flutter/material.dart';
import 'package:flutter_shared/flutter_shared.dart';

import 'package:zuruv/core/network/api_helpers.dart';

/// How a refused check-in is explained to the owner. Shared by the QR scanner and the manual
/// "Mark as Checked In" button so both say exactly the same thing for the same server answer.
class CheckinRefusal {
  const CheckinRefusal(this.icon, this.title, this.message, {this.retryable = false});

  final IconData icon;
  final String title;
  final String message;
  final bool retryable; // only "no connection": the same request can safely be sent again
}

String clockHm(DateTime t) => '${t.hour.toString().padLeft(2, '0')}:${t.minute.toString().padLeft(2, '0')}';

CheckinRefusal explainCheckinError(Object e) {
  if (e is ApiException) {
    if (e.isNetworkError) {
      return const CheckinRefusal(Icons.wifi_off_rounded, 'No connection', 'Could not reach the server. Check your connection and try again.', retryable: true);
    }
    switch (e.code) {
      case 'CHECKIN_TOKEN_INVALID':
        return const CheckinRefusal(Icons.qr_code_2_rounded, 'Invalid QR code', 'This is not a valid check-in code for your venues. Ask the customer to open their booking and show the QR code again.');
      case 'BOOKING_NOT_FOUND':
        return const CheckinRefusal(Icons.search_off_rounded, 'Booking not found', 'This booking was not found at your venues.');
      case 'ALREADY_CHECKED_IN':
        final d = e.details;
        final code = d is Map ? d['booking_code'] as String? : null;
        final at = d is Map && d['checked_in_at'] is String ? DateTime.tryParse(d['checked_in_at'] as String) : null;
        return CheckinRefusal(
          Icons.how_to_reg_outlined,
          'Already checked in',
          '${code == null ? 'This booking' : 'Booking $code'} was already checked in${at == null ? '' : ' at ${clockHm(at.toLocal())}'}. A booking can only be checked in once.',
        );
      case 'CHECKIN_UNPAID':
        return const CheckinRefusal(Icons.payments_outlined, 'Booking not paid', 'This booking is not paid, so it cannot be checked in.');
      case 'CHECKIN_NOT_ELIGIBLE':
        return const CheckinRefusal(Icons.event_busy_outlined, 'Booking not active', 'This booking was cancelled or is no longer active, so it cannot be checked in.');
    }
    if (e.statusCode == 429) {
      return const CheckinRefusal(Icons.hourglass_top_rounded, 'Too many attempts', 'Please wait a moment and try again.');
    }
    return CheckinRefusal(Icons.error_outline, 'Could not check in', errorMessage(e));
  }
  return const CheckinRefusal(Icons.error_outline, 'Could not check in', 'Something went wrong. Please try again.');
}
