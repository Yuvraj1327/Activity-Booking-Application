// Feeds REAL FastAPI responses (test/fixtures/checkin_contract.json, written by the backend test
// `tests/test_checkin_e2e.py -k contract`) through the Customer and Venue Owner screens, so the apps
// are checked against what the server actually sends, not against hand-written fakes.
import 'dart:convert';
import 'dart:io';

import 'package:flutter_shared/flutter_shared.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:zuruv/customer/features/bookings/bookings_screen.dart' show StatusChip;
import 'package:zuruv/customer/features/bookings/checkin_qr_card.dart';
import 'package:zuruv/customer/shared/models/booking.dart';
import 'package:zuruv/owner/shared/models/models.dart';

import 'customer/helpers.dart' as customer;
import 'owner/helpers.dart' as owner;

Map<String, dynamic> _fixture() =>
    jsonDecode(File('test/fixtures/checkin_contract.json').readAsStringSync()) as Map<String, dynamic>;

ApiException _apiError(Map<String, dynamic> f) {
  final body = f['body'] as Map<String, dynamic>;
  return ApiException(
    statusCode: f['status'] as int,
    code: body['code'] as String,
    message: body['message'] as String,
    details: body['details'],
  );
}

/// Customer repository that answers with the recorded server JSON.
class _RecordedCustomerRepo extends customer.FakeBookingRepository {
  _RecordedCustomerRepo(this.qrJson, List<Booking> bookings) : super(bookings: bookings);
  final Map<String, dynamic> qrJson;

  @override
  Future<CheckinQr> checkinQr(String id) async {
    qrRequests.add(id);
    return CheckinQr.fromJson(qrJson);
  }
}

/// Owner repository whose check-in answers come from the recorded server responses, in order.
class _RecordedOwnerRepo extends owner.FakeOwnerRepository {
  final List<Object> answers = [];

  @override
  Future<CheckinResult> checkIn(String qrPayload) async {
    scans.add(qrPayload);
    final next = answers.removeAt(0);
    if (next is CheckinResult) return next;
    throw next;
  }
}

void main() {
  final f = _fixture();
  final payload = (f['customer_qr'] as Map<String, dynamic>)['qr_payload'] as String;

  test('the recorded server responses have the shape the apps rely on', () {
    final booking = Booking.fromJson(f['customer_booking_pending'] as Map<String, dynamic>);
    expect(booking.status, 'confirmed');
    expect(booking.paymentStatus, 'paid');
    expect(booking.hasCheckinQr, isTrue);
    expect(booking.isCheckedIn, isFalse);
    // the QR is "ZURUV1.<this booking's id>.<64 hex>"
    expect(RegExp(r'^ZURUV1\.[0-9a-f-]{36}\.[0-9a-f]{64}$').hasMatch(payload), isTrue);
    expect(payload.split('.')[1], booking.id);
    expect(f['customer_booking_pending'].toString(), isNot(contains(payload.split('.')[2]))); // booking never carries the secret

    final after = Booking.fromJson(f['customer_booking_checked_in'] as Map<String, dynamic>);
    expect(after.isCheckedIn, isTrue);
    expect(after.checkedInAt, isNotNull);
    expect(after.status, 'confirmed');

    final spent = CheckinQr.fromJson(f['customer_qr_after_checkin'] as Map<String, dynamic>);
    expect(spent.isCheckedIn, isTrue);
    expect(spent.qrPayload, isNull);

    final ownerBooking = OwnerBooking.fromJson(f['owner_booking_checked_in'] as Map<String, dynamic>);
    expect(ownerBooking.isCheckedIn, isTrue);
    final scan = CheckinResult.fromJson(f['scan_success'] as Map<String, dynamic>);
    expect(scan.bookingId, booking.id);
    expect(scan.checkedInAt, after.checkedInAt);
  });

  testWidgets('Customer app: shows the server QR, then flips to "Checked in" when the server says so', (tester) async {
    final pending = Booking.fromJson(f['customer_booking_pending'] as Map<String, dynamic>);
    final repo = _RecordedCustomerRepo(f['customer_qr'] as Map<String, dynamic>, [pending]);
    final env = customer.TestEnv(bookings: repo, checkinPoll: const Duration(seconds: 2));
    await env.pump(tester);
    await tester.tap(customer.inNavBar('Bookings'));
    await tester.pumpAndSettle();
    await tester.tap(find.text(pending.venueName));
    await tester.pumpAndSettle();

    expect(tester.widget<CheckinQrImage>(find.byType(CheckinQrImage)).payload, payload);
    expect(find.text('Show this QR code at the venue for check-in.'), findsOneWidget);
    expect(find.widgetWithText(StatusChip, 'Confirmed'), findsOneWidget);
    expect(find.text('Booking ${pending.code}'), findsWidgets);

    // the venue owner scans: the next read of the booking carries the server's checked-in state
    repo.bookings[0] = Booking.fromJson(f['customer_booking_checked_in'] as Map<String, dynamic>);
    await tester.pump(const Duration(seconds: 2));
    await tester.pumpAndSettle();
    expect(find.text('Checked in'), findsOneWidget);
    expect(find.byType(CheckinQrImage), findsNothing);
    expect(repo.qrRequests.length, 1); // the secret was fetched once, never again
  });

  testWidgets('Owner app: every real server answer maps to the right message', (tester) async {
    final repo = _RecordedOwnerRepo();
    final env = owner.TestEnv(repo: repo);
    await env.pump(tester);
    await tester.tap(owner.inNavBar('Bookings'));
    await tester.pumpAndSettle();
    await tester.tap(find.byTooltip('Scan check-in QR'));
    await tester.pumpAndSettle();

    final expected = <String, Object>{
      'error_invalid': 'Invalid QR code',
      'error_unpaid': 'Booking not paid',
      'error_not_eligible': 'Booking not active',
      'error_already_checked_in': 'Already checked in',
    };
    for (final entry in expected.entries) {
      repo.answers.add(_apiError(f[entry.key] as Map<String, dynamic>));
      env.scanner.emit(payload);
      await tester.pumpAndSettle();
      expect(find.text(entry.value as String), findsOneWidget, reason: entry.key);
      await tester.tap(find.text('Scan again'));
      await tester.pumpAndSettle();
    }

    // time-window refusals: the app has no special wording, so it must show the server's own clear message
    for (final key in ['error_too_early', 'error_window_closed']) {
      final failure = f[key] as Map<String, dynamic>;
      repo.answers.add(_apiError(failure));
      env.scanner.emit(payload);
      await tester.pumpAndSettle();
      expect(find.text('Could not check in'), findsOneWidget, reason: key);
      expect(find.text((failure['body'] as Map<String, dynamic>)['message'] as String), findsOneWidget, reason: key);
      await tester.tap(find.text('Scan again'));
      await tester.pumpAndSettle();
    }

    repo.answers.add(CheckinResult.fromJson(f['scan_success'] as Map<String, dynamic>));
    env.scanner.emit(payload);
    await tester.pumpAndSettle();
    expect(find.text('Checked in'), findsOneWidget);
    expect(find.text('Cathy Customer'), findsOneWidget);
    expect(find.text('Court 1'), findsOneWidget);
    final scanned = f['scan_success'] as Map<String, dynamic>;
    expect(find.text('${scanned['local_start']} – ${scanned['local_end']}'), findsOneWidget);
    expect(find.text('Paid'), findsOneWidget);
    expect(repo.scans.length, 7);
  });
}
