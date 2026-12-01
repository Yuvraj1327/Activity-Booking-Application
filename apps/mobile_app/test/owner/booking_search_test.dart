import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_shared/flutter_shared.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:zuruv/owner/shared/models/models.dart';

import 'helpers.dart';

void main() {
  const goodCode = 'ZURUV1.b1.0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';

  OwnerBooking ready(String id, {String customer = 'Cathy Customer', String code = 'ZUR-ABCD2345'}) =>
      bookingOf(id, customer: customer, code: code, paymentStatus: 'paid', canCheckIn: true);

  Future<TestEnv> openBookings(WidgetTester tester, FakeOwnerRepository repo) async {
    final env = TestEnv(repo: repo);
    await env.pump(tester);
    await tester.tap(inNavBar('Bookings'));
    await tester.pumpAndSettle();
    return env;
  }

  /// Types into the search bar and waits out the typing pause.
  Future<void> search(WidgetTester tester, String text) async {
    await tester.enterText(find.byType(TextField), text);
    await tester.pump(const Duration(milliseconds: 450));
    await tester.pumpAndSettle();
  }

  testWidgets('the Bookings page has a search bar above the tabs, and the QR scan button is still there', (tester) async {
    await openBookings(tester, FakeOwnerRepository());
    expect(find.byType(TextField), findsOneWidget);
    expect(find.text('Search booking ID, customer name or phone'), findsOneWidget);
    for (final tab in ['Upcoming', 'Past', 'Cancelled']) {
      expect(find.text(tab), findsOneWidget);
    }
    expect(find.byTooltip('Scan check-in QR'), findsOneWidget);
  });

  testWidgets('searching shows the booking details: customer, venue, court, date, time slot, payment and status', (tester) async {
    final repo = FakeOwnerRepository()..bookingList = [ready('b1')];
    await openBookings(tester, repo);
    await search(tester, 'Cathy');
    expect(repo.searches, ['Cathy']);
    expect(find.text('Cathy Customer'), findsOneWidget);
    expect(find.text('Booking ZUR-ABCD2345'), findsOneWidget);
    expect(find.text('Ace Arena'), findsOneWidget);
    expect(find.text('Court 1'), findsOneWidget);
    expect(find.text('7 Jan 2030'), findsOneWidget);
    expect(find.text('9:00 AM – 10:00 AM'), findsOneWidget);
    expect(find.text('Paid'), findsOneWidget);
    expect(find.text('Confirmed'), findsOneWidget);
    expect(find.text('Mark as Checked In'), findsOneWidget);
    // the tabs give way to the results
    expect(find.text('Upcoming'), findsNothing);
  });

  testWidgets('a booking can be found by reference, by customer name and by phone number', (tester) async {
    final repo = FakeOwnerRepository()
      ..bookingList = [ready('b1'), ready('b2', customer: 'Ravi Kumar', code: 'ZUR-WXYZ9876')]
      ..phones['b2'] = '+919812345678';
    await openBookings(tester, repo);
    for (final (query, who) in [('WXYZ', 'Ravi Kumar'), ('ravi', 'Ravi Kumar'), ('98123 45678', 'Ravi Kumar'), ('ZUR-ABCD', 'Cathy Customer')]) {
      await search(tester, query);
      expect(find.text(who), findsOneWidget, reason: query);
      expect(find.text('Mark as Checked In'), findsOneWidget, reason: query);
    }
    expect(repo.searches, ['WXYZ', 'ravi', '98123 45678', 'ZUR-ABCD']);
  });

  testWidgets('short input asks for more characters and sends nothing; typing fast sends one request', (tester) async {
    final repo = FakeOwnerRepository()..bookingList = [ready('b1')];
    await openBookings(tester, repo);
    await search(tester, 'ab');
    expect(find.text('Keep typing'), findsOneWidget);
    expect(repo.searches, isEmpty);
    await tester.enterText(find.byType(TextField), 'Cat');
    await tester.pump(const Duration(milliseconds: 100));
    await tester.enterText(find.byType(TextField), 'Cath');
    await tester.pump(const Duration(milliseconds: 100));
    await tester.enterText(find.byType(TextField), 'Cathy');
    await tester.pump(const Duration(milliseconds: 450));
    await tester.pumpAndSettle();
    expect(repo.searches, ['Cathy']);
  });

  testWidgets('no match, a failing server, and clearing the search', (tester) async {
    final repo = FakeOwnerRepository()..bookingList = [ready('b1')];
    await openBookings(tester, repo);
    await search(tester, 'nobody');
    expect(find.text('No bookings found'), findsOneWidget);

    repo.searchError = const ApiException(statusCode: 0, code: 'NETWORK', message: 'offline');
    await search(tester, 'Cathy');
    expect(find.textContaining('Cannot reach the server'), findsOneWidget);
    repo.searchError = null;
    await tester.tap(find.text('Try again'));
    await tester.pumpAndSettle();
    expect(find.text('Cathy Customer'), findsOneWidget);

    await tester.tap(find.byTooltip('Clear search'));
    await tester.pumpAndSettle();
    expect(find.text('Upcoming'), findsOneWidget); // back to the normal tabs
    expect(find.text('Cathy Customer'), findsOneWidget); // the Upcoming list itself
  });

  testWidgets('the button appears only for bookings the server says can be checked in; others say why', (tester) async {
    final repo = FakeOwnerRepository()
      ..bookingList = [
        ready('b1', customer: 'Alice Ready', code: 'ZUR-READY111'),
        bookingOf('b2', customer: 'Alice Early', code: 'ZUR-EARLY222', paymentStatus: 'paid', checkinBlockMessage: 'Too early to check in. Check-in opens at 08:30 on 07 Jan 2030, 30 minutes before the 09:00 start.'),
        bookingOf('b3', customer: 'Alice Unpaid', code: 'ZUR-UNPAID33', paymentStatus: 'refunded', checkinBlockMessage: 'This booking is not paid, so it cannot be checked in.'),
        bookingOf('b4', customer: 'Alice Done', code: 'ZUR-DONE4444', paymentStatus: 'paid', checkinStatus: 'checked_in', checkedInAt: DateTime.utc(2030, 1, 7, 3, 35)),
      ];
    await openBookings(tester, repo);
    await search(tester, 'Alice');
    expect(find.text('Mark as Checked In'), findsOneWidget);
    expect(find.textContaining('Too early to check in'), findsOneWidget);
    expect(find.text('This booking is not paid, so it cannot be checked in.'), findsOneWidget);
    expect(find.textContaining('Checked in at'), findsOneWidget);
    expect(find.text('Refunded'), findsOneWidget);
  });

  testWidgets('confirmation first: cancelling the dialog checks nobody in', (tester) async {
    final repo = FakeOwnerRepository()..bookingList = [ready('b1')];
    await openBookings(tester, repo);
    await search(tester, 'Cathy');
    await tester.tap(find.text('Mark as Checked In'));
    await tester.pumpAndSettle();
    expect(find.text('Mark as checked in?'), findsOneWidget);
    expect(find.text('This records the check-in under your account and cannot be undone.'), findsOneWidget);
    await tester.tap(find.text('Cancel'));
    await tester.pumpAndSettle();
    expect(repo.manualCheckIns, isEmpty);
    expect(find.text('Mark as Checked In'), findsOneWidget);
  });

  testWidgets('confirming checks the customer in, says so, and the result shows Checked in with no button', (tester) async {
    final repo = FakeOwnerRepository()..bookingList = [ready('b1')];
    await openBookings(tester, repo);
    await search(tester, 'Cathy');
    await tester.tap(find.text('Mark as Checked In'));
    await tester.pumpAndSettle();
    await tester.tap(find.widgetWithText(FilledButton, 'Check in'));
    await tester.pumpAndSettle();
    expect(repo.manualCheckIns, ['b1']);
    expect(find.textContaining('Cathy Customer checked in at'), findsOneWidget); // success message
    expect(find.textContaining('Checked in at'), findsWidgets);
    expect(find.text('Mark as Checked In'), findsNothing); // cannot be pressed again
    expect(repo.searches.length, 2); // the list was reloaded from the server
  });

  testWidgets('a double tap sends one request while it is in flight', (tester) async {
    final repo = FakeOwnerRepository()
      ..bookingList = [ready('b1'), ready('b2', customer: 'Cathy Second', code: 'ZUR-SECOND22')]
      ..manualGate = Completer<void>();
    await openBookings(tester, repo);
    await search(tester, 'Cathy');
    await tester.tap(find.text('Mark as Checked In').first);
    await tester.pumpAndSettle();
    await tester.tap(find.widgetWithText(FilledButton, 'Check in'));
    for (var i = 0; i < 4; i++) {
      await tester.pump(const Duration(milliseconds: 200)); // let the dialog finish closing (the spinner never settles)
    }
    // while waiting for the server every button is disabled
    for (final b in tester.widgetList<FilledButton>(find.bySubtype<FilledButton>())) {
      expect(b.onPressed, isNull);
    }
    repo.manualGate!.complete();
    await tester.pumpAndSettle();
    expect(repo.manualCheckIns.length, 1);
  });

  testWidgets('server refusals are explained clearly and the list is refreshed', (tester) async {
    final repo = FakeOwnerRepository()..bookingList = [ready('b1')];
    await openBookings(tester, repo);
    await search(tester, 'Cathy');

    // someone else (e.g. the QR scanner) checked the customer in a moment ago
    repo.manualError = ApiException(
      statusCode: 409,
      code: 'ALREADY_CHECKED_IN',
      message: 'raw',
      details: {'booking_code': 'ZUR-ABCD2345', 'checked_in_at': DateTime.utc(2030, 1, 7, 3, 35).toIso8601String()},
    );
    await tester.tap(find.text('Mark as Checked In'));
    await tester.pumpAndSettle();
    await tester.tap(find.widgetWithText(FilledButton, 'Check in'));
    await tester.pumpAndSettle();
    expect(find.text('Already checked in'), findsOneWidget);
    expect(find.textContaining('Booking ZUR-ABCD2345 was already checked in at'), findsOneWidget);
    expect(find.text('raw'), findsNothing);
    await tester.tap(find.text('OK'));
    await tester.pumpAndSettle();

    // the window had not opened yet: the server's own message is shown
    repo.manualError = const ApiException(statusCode: 409, code: 'CHECKIN_TOO_EARLY', message: 'Too early to check in. Check-in opens at 08:30 on 07 Jan 2030, 30 minutes before the 09:00 start.');
    await tester.tap(find.text('Mark as Checked In'));
    await tester.pumpAndSettle();
    await tester.tap(find.widgetWithText(FilledButton, 'Check in'));
    await tester.pumpAndSettle();
    expect(find.text('Could not check in'), findsOneWidget);
    expect(find.textContaining('Too early to check in. Check-in opens at 08:30'), findsOneWidget);
    await tester.tap(find.text('OK'));
    await tester.pumpAndSettle();

    repo.manualError = const ApiException(statusCode: 409, code: 'CHECKIN_UNPAID', message: 'raw');
    await tester.tap(find.text('Mark as Checked In'));
    await tester.pumpAndSettle();
    await tester.tap(find.widgetWithText(FilledButton, 'Check in'));
    await tester.pumpAndSettle();
    expect(find.text('Booking not paid'), findsOneWidget);
  });

  testWidgets('QR and manual check-in cannot both succeed: manual then scan, and scan then manual', (tester) async {
    final repo = FakeOwnerRepository()
      ..bookingList = [ready('b1'), ready('b2', customer: 'Dev Second', code: 'ZUR-SECOND22')];
    repo.scanCodes[goodCode] = CheckinResult.fromJson({
      'booking_id': 'b1', 'booking_code': 'ZUR-ABCD2345', 'customer_name': 'Cathy Customer', 'venue_name': 'Ace Arena',
      'resource_name': 'Court 1', 'booking_date': '2030-01-07', 'local_start': '09:00', 'local_end': '10:00',
      'duration_minutes': 60, 'currency': 'INR', 'total_amount_paise': 50000, 'payment_status': 'paid',
      'status': 'confirmed', 'checked_in_at': '2030-01-07T03:35:00Z',
    }); // fmt: skip
    repo.scanCodes['ZURUV1.b2.${'ab' * 32}'] = CheckinResult.fromJson({
      'booking_id': 'b2', 'booking_code': 'ZUR-SECOND22', 'customer_name': 'Dev Second', 'venue_name': 'Ace Arena',
      'resource_name': 'Court 1', 'booking_date': '2030-01-07', 'local_start': '09:00', 'local_end': '10:00',
      'duration_minutes': 60, 'currency': 'INR', 'total_amount_paise': 50000, 'payment_status': 'paid',
      'status': 'confirmed', 'checked_in_at': '2030-01-07T03:36:00Z',
    }); // fmt: skip
    final env = await openBookings(tester, repo);

    // b2 checked in by hand, then its QR code is scanned: refused
    await search(tester, 'Dev Second');
    await tester.tap(find.text('Mark as Checked In'));
    await tester.pumpAndSettle();
    await tester.tap(find.widgetWithText(FilledButton, 'Check in'));
    await tester.pumpAndSettle();
    await tester.tap(find.byTooltip('Clear search'));
    await tester.pumpAndSettle();
    await tester.tap(find.byTooltip('Scan check-in QR'));
    await tester.pumpAndSettle();
    env.scanner.emit('ZURUV1.b2.${'ab' * 32}');
    await tester.pumpAndSettle();
    expect(find.text('Already checked in'), findsOneWidget);
    await tester.tap(find.text('Scan again'));
    await tester.pumpAndSettle();

    // b1 checked in by QR: the search now shows it checked in, with no button
    env.scanner.emit(goodCode);
    await tester.pumpAndSettle();
    expect(find.text('Checked in'), findsOneWidget);
    await tester.pageBack();
    await tester.pumpAndSettle();
    await search(tester, 'Cathy');
    expect(find.textContaining('Checked in at'), findsOneWidget);
    expect(find.text('Mark as Checked In'), findsNothing);
  });

  testWidgets('the booking models read the search fields; older servers read as "cannot check in"', (tester) async {
    final hit = OwnerBooking.fromJson({
      'id': 'b1', 'booking_code': 'Z', 'status': 'confirmed', 'payment_status': 'paid', 'venue_name': 'V',
      'resource_name': 'C', 'booking_date': '2030-01-07', 'local_start': '09:00', 'local_end': '10:00',
      'can_check_in': true,
    }); // fmt: skip
    expect(hit.canCheckIn, isTrue);
    final blocked = OwnerBooking.fromJson({
      'id': 'b1', 'booking_code': 'Z', 'status': 'confirmed', 'payment_status': 'paid', 'venue_name': 'V',
      'resource_name': 'C', 'booking_date': '2030-01-07', 'local_start': '09:00', 'local_end': '10:00',
      'can_check_in': false, 'checkin_block_message': 'Too early to check in.',
    }); // fmt: skip
    expect(blocked.canCheckIn, isFalse);
    expect(blocked.checkinBlockMessage, 'Too early to check in.');
    final old = OwnerBooking.fromJson({
      'id': 'b1', 'booking_code': 'Z', 'status': 'confirmed', 'payment_status': 'paid', 'venue_name': 'V',
      'resource_name': 'C', 'booking_date': '2030-01-07', 'local_start': '09:00', 'local_end': '10:00',
    }); // fmt: skip
    expect(old.canCheckIn, isFalse);
  });
}
