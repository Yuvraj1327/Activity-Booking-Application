import 'package:flutter_shared/flutter_shared.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  const web = 'web-1.apps.googleusercontent.com';
  const ios = 'ios-2.apps.googleusercontent.com';
  const android = 'and-3.apps.googleusercontent.com';

  test('three distinct, well-formed IDs pass; empty IDs are allowed', () {
    expect(AppEnv.validateGoogleClientIds(web: web, android: android, ios: ios), isEmpty);
    expect(AppEnv.validateGoogleClientIds(web: web, android: '', ios: ios), isEmpty);
  });

  test('malformed or duplicated IDs are reported', () {
    expect(AppEnv.validateGoogleClientIds(web: 'abc', android: '', ios: ios), hasLength(1));
    expect(AppEnv.validateGoogleClientIds(web: web, android: web, ios: ios), hasLength(1));
  });
}
