import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_shared/flutter_shared.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:zuruv/customer/core/utils/dates.dart';
import 'package:zuruv/customer/features/bookings/checkin_qr_card.dart';
import 'package:zuruv/customer/shared/models/booking.dart';

import 'helpers.dart';

void main() {
  const instruction = 'Show this QR code at the venue for check-in.';

  Booking paid(
          {String id = 'b1',
          String checkin = 'pending',
          DateTime? checkedInAt}) =>
      bookingOf(
        id,
        status: 'confirmed',
        paymentStatus: 'paid',
        canCancel: false,
        checkinStatus: checkin,
        checkedInAt: checkedInAt,
      );

  Future<TestEnv> openDetails(
    WidgetTester tester,
    List<Booking> bookings, {
    FakeBookingRepository? repo,
    Duration poll = const Duration(hours: 1),
  }) async {
    final fake = repo ?? FakeBookingRepository(bookings: bookings);
    final env = TestEnv(bookings: fake, checkinPoll: poll);
    await env.pump(tester);
    await tester.tap(inNavBar('Bookings'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Ace Arena'));
    await tester.pumpAndSettle();
    return env;
  }

  testWidgets(
      'a paid, confirmed booking shows its QR code with the instruction and booking details',
      (tester) async {
    final env = await openDetails(tester, [paid()]);
    expect(find.byType(CheckinQrImage), findsOneWidget);
    expect(tester.widget<CheckinQrImage>(find.byType(CheckinQrImage)).payload,
        fakeQrPayload);
    expect(find.text(instruction), findsOneWidget);
    // booking id (code), venue, date, time and status are all on the screen
    expect(find.text('Booking ZUR-ABCD2345'), findsWidgets);
    expect(find.text('Ace Arena'), findsWidgets);
    expect(find.text(prettyDate('2030-01-07')), findsOneWidget);
    expect(find.text('09:00 – 10:00'), findsOneWidget);
    expect(find.text('Confirmed'), findsOneWidget);
    expect(env.bookings.qrRequests, ['b1']);
    // the secret is drawn, never printed as text
    expect(find.textContaining('ZURUV1'), findsNothing);
  });

  testWidgets(
      'an unpaid hold shows no QR code, explains why, and asks the server for nothing',
      (tester) async {
    final env = await openDetails(tester, [bookingOf('b1')]);
    expect(find.byType(CheckinQrImage), findsNothing);
    expect(find.textContaining('appears here once the payment is complete'),
        findsOneWidget);
    expect(find.widgetWithText(FilledButton, 'Pay ₹500'), findsOneWidget);
    expect(env.bookings.qrRequests, isEmpty);
  });

  testWidgets(
      'a confirmed booking that is not paid, and cancelled or expired ones, get no QR code',
      (tester) async {
    for (final b in [
      bookingOf('b1', status: 'confirmed', paymentStatus: 'pending'),
      bookingOf('b1',
          status: 'cancelled_by_customer',
          paymentStatus: 'paid',
          canCancel: false),
      bookingOf('b1',
          status: 'expired', paymentStatus: 'unpaid', canCancel: false),
    ]) {
      final env = TestEnv(bookings: FakeBookingRepository(bookings: [b]));
      await env.pump(tester);
      await tester.tap(inNavBar('Bookings'));
      await tester.pumpAndSettle();
      // cancelled / expired bookings live on other tabs
      if (b.status == 'cancelled_by_customer') {
        await tester.tap(find.text('Cancelled').first);
        await tester.pumpAndSettle();
      } else if (b.status == 'expired') {
        await tester.tap(find.text('Past').first);
        await tester.pumpAndSettle();
      }
      await tester.tap(find.text('Ace Arena'));
      await tester.pumpAndSettle();
      expect(find.byType(CheckinQrImage), findsNothing, reason: b.status);
      expect(env.bookings.qrRequests, isEmpty, reason: b.status);
      await tester.pumpWidget(const SizedBox());
    }
  });

  testWidgets('shows a loading indicator while the code is fetched',
      (tester) async {
    final repo = FakeBookingRepository(bookings: [paid()])
      ..qrGate = Completer<void>();
    final env = TestEnv(bookings: repo);
    tester.view.physicalSize = const Size(900, 1800);
    tester.view.devicePixelRatio = 1;
    addTearDown(tester.view.reset);
    await tester.pumpWidget(await env.app());
    await tester.pump();
    await tester.pump(const Duration(seconds: 3));
    await tester.pumpAndSettle();
    await tester.tap(inNavBar('Bookings'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Ace Arena'));
    await tester.pump();
    await tester.pump(const Duration(milliseconds: 100));
    expect(find.byType(CheckinQrImage), findsNothing);
    expect(find.byType(CircularProgressIndicator), findsWidgets);
    repo.qrGate!.complete();
    await tester.pumpAndSettle();
    expect(find.byType(CheckinQrImage), findsOneWidget);
  });

  testWidgets('an API error is explained and can be retried', (tester) async {
    final repo = FakeBookingRepository(bookings: [paid()])
      ..qrError = const ApiException(
          statusCode: 500, code: 'INTERNAL_ERROR', message: 'Server hiccup.');
    await openDetails(tester, [], repo: repo);
    expect(find.byType(CheckinQrImage), findsNothing);
    expect(find.text('Server hiccup.'), findsOneWidget);
    await tester.tap(find.widgetWithText(OutlinedButton, 'Try again'));
    await tester.pumpAndSettle();
    expect(find.byType(CheckinQrImage), findsOneWidget);
    expect(repo.qrRequests.length, 2);
  });

  testWidgets('a network failure and "not available" are shown in plain words',
      (tester) async {
    final repo = FakeBookingRepository(bookings: [paid()])
      ..qrError = const ApiException(
          statusCode: 0, code: 'NETWORK', message: 'offline');
    await openDetails(tester, [], repo: repo);
    expect(find.text('Cannot reach the server. Check your connection.'),
        findsOneWidget);

    final repo2 = FakeBookingRepository(bookings: [paid()])
      ..qrError = const ApiException(
          statusCode: 409,
          code: 'CHECKIN_NOT_AVAILABLE',
          message: 'raw server text');
    await tester.pumpWidget(const SizedBox());
    await openDetails(tester, [], repo: repo2);
    expect(
        find.text('A check-in QR code is not available for this booking yet.'),
        findsOneWidget);
    expect(find.text('raw server text'), findsNothing);
  });

  testWidgets(
      'a checked-in booking shows "Checked in" and never requests or draws a QR code',
      (tester) async {
    final env = await openDetails(tester, [
      paid(checkin: 'checked_in', checkedInAt: DateTime.utc(2030, 1, 7, 9, 5))
    ]);
    expect(find.text('Checked in'), findsOneWidget);
    expect(find.byType(CheckinQrImage), findsNothing);
    expect(find.text(instruction), findsNothing);
    expect(env.bookings.qrRequests, isEmpty);
  });

  testWidgets(
      'the screen flips to "Checked in" by itself when the venue scans the code',
      (tester) async {
    final repo = FakeBookingRepository(bookings: [paid()]);
    await openDetails(tester, [], repo: repo, poll: const Duration(seconds: 2));
    expect(find.byType(CheckinQrImage), findsOneWidget);
    expect(find.text('Checked in'), findsNothing);

    // nothing yet: still the QR code, and the secret was not requested again
    await tester.pump(const Duration(seconds: 2));
    await tester.pump();
    expect(find.byType(CheckinQrImage), findsOneWidget);
    expect(repo.qrRequests.length, 1);

    // the venue scans it
    repo.bookings[0] = paid(
        checkin: 'checked_in', checkedInAt: DateTime.utc(2030, 1, 7, 9, 5));
    await tester.pump(const Duration(seconds: 2));
    await tester.pumpAndSettle();
    expect(find.text('Checked in'), findsOneWidget);
    expect(find.byType(CheckinQrImage), findsNothing);
    expect(repo.qrRequests.length, 1);
  });

  testWidgets('polling stops when the screen is left', (tester) async {
    final repo = FakeBookingRepository(bookings: [paid()]);
    await openDetails(tester, [], repo: repo, poll: const Duration(seconds: 2));
    await tester.pageBack();
    await tester.pumpAndSettle();
    // would throw "A Timer is still pending" / keep calling the API if the poll were still running
    await tester.pump(const Duration(seconds: 10));
    expect(find.byType(CheckinQrImage), findsNothing);
  });

  testWidgets('the booking models read the check-in fields', (tester) async {
    final b = Booking.fromJson({
      'id': 'b1',
      'booking_code': 'ZUR-1',
      'status': 'confirmed',
      'payment_status': 'paid',
      'venue_id': 'v',
      'venue_name': 'V',
      'resource_name': 'C',
      'booking_date': '2030-01-07',
      'starts_at': '2030-01-07T03:30:00Z',
      'ends_at': '2030-01-07T04:30:00Z',
      'local_start': '09:00',
      'local_end': '10:00',
      'duration_minutes': 60,
      'total_amount_paise': 100,
      'checkin_status': 'checked_in',
      'checked_in_at': '2030-01-07T03:35:00Z',
    }); // fmt: skip
    expect(b.isCheckedIn, isTrue);
    expect(b.checkedInAt, DateTime.utc(2030, 1, 7, 3, 35));
    final old = Booking.fromJson({
      ...{
        'id': 'b1',
        'booking_code': 'ZUR-1',
        'status': 'confirmed',
        'payment_status': 'paid',
        'venue_id': 'v',
        'venue_name': 'V',
        'resource_name': 'C',
        'booking_date': '2030-01-07',
        'starts_at': '2030-01-07T03:30:00Z',
        'ends_at': '2030-01-07T04:30:00Z',
        'local_start': '09:00',
        'local_end': '10:00',
        'duration_minutes': 60,
        'total_amount_paise': 100,
      }
    }); // fmt: skip
    expect(old.isCheckedIn,
        isFalse); // an older server without the field behaves as "pending"
    expect(old.hasCheckinQr, isTrue);
    final qr = CheckinQr.fromJson({
      'booking_id': 'b1',
      'booking_code': 'Z',
      'checkin_status': 'pending',
      'qr_payload': 'ZURUV1.x.y'
    });
    expect(qr.toString(), isNot(contains('ZURUV1')));
  });
}
