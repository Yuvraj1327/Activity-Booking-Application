import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_shared/flutter_shared.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:zuruv/owner/features/bookings/qr_scanner_view.dart';
import 'package:zuruv/owner/shared/models/models.dart';

import 'helpers.dart';

void main() {
  const goodCode = 'ZURUV1.b1.0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef';

  CheckinResult resultFor(String id, {String code = 'ZUR-ABCD2345'}) => CheckinResult(
        bookingId: id,
        code: code,
        customerName: 'Cathy Customer',
        venueName: 'Ace Arena',
        courtName: 'Court 1',
        bookingDate: '2030-01-07',
        localStart: '09:00',
        localEnd: '10:00',
        durationMinutes: 60,
        currency: 'INR',
        totalAmountPaise: 50000,
        paymentStatus: 'paid',
        status: 'confirmed',
        checkedInAt: DateTime.utc(2030, 1, 7, 3, 35),
      );

  Future<TestEnv> openScanner(WidgetTester tester, {FakeOwnerRepository? repo}) async {
    final r = repo ?? FakeOwnerRepository();
    r.scanCodes.putIfAbsent(goodCode, () => resultFor('b1'));
    final env = TestEnv(repo: r);
    await env.pump(tester);
    await tester.tap(inNavBar('Bookings'));
    await tester.pumpAndSettle();
    await tester.tap(find.byTooltip('Scan check-in QR'));
    await tester.pumpAndSettle();
    return env;
  }

  testWidgets('the Bookings screen opens a scanner with a clear instruction', (tester) async {
    final env = await openScanner(tester);
    expect(find.text('Scan check-in QR'), findsOneWidget);
    expect(find.text("Point the camera at the customer's booking QR code."), findsOneWidget);
    expect(env.scanner.cameraOn, isTrue);
  });

  testWidgets('a valid code checks the customer in and shows the booking details', (tester) async {
    final env = await openScanner(tester);
    env.scanner.emit(goodCode);
    await tester.pumpAndSettle();
    expect(env.repo.scans, [goodCode]);
    expect(find.text('Checked in'), findsOneWidget);
    expect(find.text('Cathy Customer'), findsOneWidget);
    expect(find.text('Booking ZUR-ABCD2345'), findsOneWidget);
    expect(find.text('Ace Arena'), findsOneWidget);
    expect(find.text('Court 1'), findsOneWidget);
    expect(find.text('09:00 – 10:00'), findsOneWidget);
    expect(find.text('7 Jan 2030'), findsOneWidget);
    expect(find.text('₹500'), findsOneWidget);
    expect(find.text('Paid'), findsOneWidget);
    // the camera is switched off while the result is shown, and the secret is nowhere on screen
    expect(env.scanner.cameraOn, isFalse);
    expect(find.textContaining('ZURUV1'), findsNothing);
  });

  testWidgets('"Scan next" returns to the camera for the next customer', (tester) async {
    final env = await openScanner(tester);
    env.scanner.emit(goodCode);
    await tester.pumpAndSettle();
    await tester.tap(find.text('Scan next'));
    await tester.pumpAndSettle();
    expect(env.scanner.cameraOn, isTrue);
    expect(find.text('Checked in'), findsNothing);
  });

  testWidgets('repeated reads while a code is being verified send only one request', (tester) async {
    final repo = FakeOwnerRepository()..checkInGate = Completer<void>();
    final env = await openScanner(tester, repo: repo);
    env.scanner.emit(goodCode);
    await tester.pump();
    expect(find.text('Verifying booking…'), findsOneWidget);
    env.scanner.emit(goodCode); // the camera keeps seeing the same code; the screen no longer listens
    env.scanner.emit(goodCode);
    repo.checkInGate!.complete();
    await tester.pumpAndSettle();
    expect(repo.scans.length, 1);
    expect(find.text('Checked in'), findsOneWidget);
  });

  testWidgets('a code that was already used says so, with the booking and time', (tester) async {
    final env = await openScanner(tester);
    env.scanner.emit(goodCode);
    await tester.pumpAndSettle();
    await tester.tap(find.text('Scan next'));
    await tester.pumpAndSettle();
    env.scanner.emit(goodCode);
    await tester.pumpAndSettle();
    expect(find.text('Already checked in'), findsOneWidget);
    expect(find.textContaining('Booking ZUR-ABCD2345 was already checked in at'), findsOneWidget);
    expect(find.text('Checked in'), findsNothing);
    expect(env.repo.checkedIn.length, 1);
  });

  testWidgets('an unknown or foreign code shows "Invalid QR code" and offers to scan again', (tester) async {
    final env = await openScanner(tester);
    env.scanner.emit('https://example.com/not-ours');
    await tester.pumpAndSettle();
    expect(find.text('Invalid QR code'), findsOneWidget);
    expect(find.text('Checked in'), findsNothing);
    await tester.tap(find.text('Scan again'));
    await tester.pumpAndSettle();
    expect(env.scanner.cameraOn, isTrue);
    expect(find.text('Invalid QR code'), findsNothing);
  });

  testWidgets('an unpaid booking and a cancelled booking each get their own message', (tester) async {
    final repo = FakeOwnerRepository()
      ..checkInError = const ApiException(statusCode: 409, code: 'CHECKIN_UNPAID', message: 'raw');
    final env = await openScanner(tester, repo: repo);
    env.scanner.emit(goodCode);
    await tester.pumpAndSettle();
    expect(find.text('Booking not paid'), findsOneWidget);
    expect(find.text('raw'), findsNothing);

    repo.checkInError = const ApiException(statusCode: 409, code: 'CHECKIN_NOT_ELIGIBLE', message: 'raw');
    await tester.tap(find.text('Scan again'));
    await tester.pumpAndSettle();
    env.scanner.emit(goodCode);
    await tester.pumpAndSettle();
    expect(find.text('Booking not active'), findsOneWidget);
  });

  testWidgets('losing the connection offers a safe retry of the same code', (tester) async {
    final repo = FakeOwnerRepository()..checkInError = const ApiException(statusCode: 0, code: 'NETWORK', message: 'offline');
    final env = await openScanner(tester, repo: repo);
    env.scanner.emit(goodCode);
    await tester.pumpAndSettle();
    expect(find.text('No connection'), findsOneWidget);
    await tester.tap(find.text('Try again'));
    await tester.pumpAndSettle();
    expect(repo.scans, [goodCode, goodCode]);
    expect(find.text('Checked in'), findsOneWidget);
  });

  testWidgets('"View booking" opens the booking, which now shows the check-in', (tester) async {
    final repo = FakeOwnerRepository()
      ..bookingList = [bookingOf('b1', paymentStatus: 'paid', checkinStatus: 'checked_in', checkedInAt: DateTime.utc(2030, 1, 7, 3, 35))];
    final env = await openScanner(tester, repo: repo);
    env.scanner.emit(goodCode);
    await tester.pumpAndSettle();
    await tester.tap(find.text('View booking'));
    await tester.pumpAndSettle();
    expect(find.text('Booking details'), findsOneWidget);
    expect(find.textContaining('Checked in at'), findsOneWidget);
  });

  testWidgets('a paid booking that has not been scanned yet says so on its details', (tester) async {
    final repo = FakeOwnerRepository()..bookingList = [bookingOf('b1', paymentStatus: 'paid')];
    await TestEnv(repo: repo).pump(tester);
    await tester.tap(inNavBar('Bookings'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('Cathy Customer'));
    await tester.pumpAndSettle();
    expect(find.text('Not checked in yet'), findsOneWidget);
  });

  testWidgets('camera permission refused: an explanation and a way to open settings', (tester) async {
    await tester.pumpWidget(const MaterialApp(home: Scaffold(body: ScannerProblem(denied: true))));
    expect(find.text('Camera access is needed'), findsOneWidget);
    expect(find.text('Open settings'), findsOneWidget);
    await tester.pumpWidget(const MaterialApp(home: Scaffold(body: ScannerProblem(denied: false))));
    expect(find.text('The camera is not available'), findsOneWidget);
    expect(find.text('Open settings'), findsNothing);
  });

  testWidgets('the check-in models read the server fields', (tester) async {
    final r = CheckinResult.fromJson({
      'booking_id': 'b1', 'booking_code': 'ZUR-1', 'customer_name': 'Cathy', 'venue_name': 'V',
      'resource_name': 'C', 'booking_date': '2030-01-07', 'local_start': '09:00', 'local_end': '10:00',
      'duration_minutes': 60, 'currency': 'INR', 'total_amount_paise': 100, 'payment_status': 'paid',
      'status': 'confirmed', 'checked_in_at': '2030-01-07T03:35:00Z',
    }); // fmt: skip
    expect(r.checkedInAt, DateTime.utc(2030, 1, 7, 3, 35));
    final b = OwnerBooking.fromJson({
      'id': 'b1', 'booking_code': 'Z', 'status': 'confirmed', 'payment_status': 'paid', 'venue_name': 'V',
      'resource_name': 'C', 'booking_date': '2030-01-07', 'local_start': '09:00', 'local_end': '10:00',
    }); // fmt: skip
    expect(b.isCheckedIn, isFalse); // an older server without the field reads as "pending"
  });
}
