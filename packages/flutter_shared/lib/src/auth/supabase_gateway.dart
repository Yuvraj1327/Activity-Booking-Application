import 'package:dio/dio.dart';
import 'package:flutter/foundation.dart' show TargetPlatform, debugPrint, defaultTargetPlatform, kDebugMode;
import 'package:flutter/services.dart' show PlatformException;
import 'package:google_sign_in/google_sign_in.dart';
import 'package:supabase_flutter/supabase_flutter.dart' as sb;

import '../config/app_env.dart';
import '../network/api_client.dart';
import 'gateway.dart';
import 'models.dart';

/// Production [AuthGateway]: Supabase Auth for credentials and sessions (stored securely and
/// refreshed automatically by the SDK), the ZURUV API for the profile, role and status.
class SupabaseAuthGateway implements AuthGateway {
  SupabaseAuthGateway(this._dio);

  final Dio _dio;

  sb.GoTrueClient get _auth => sb.Supabase.instance.client.auth;

  String? get _redirect => AppEnv.authRedirectUrl.isEmpty ? null : AppEnv.authRedirectUrl;

  @override
  bool get hasSession => AppEnv.supabaseConfigured && _auth.currentSession != null;

  @override
  Map<String, dynamic> get userMetadata => _auth.currentUser?.userMetadata ?? const {};

  @override
  String? get authProvider => _auth.currentUser?.appMetadata['provider'] as String?;

  @override
  Stream<GatewayEvent> get events {
    if (!AppEnv.supabaseConfigured) return const Stream.empty();
    return _auth.onAuthStateChange.map<GatewayEvent?>((state) {
      switch (state.event) {
        case sb.AuthChangeEvent.passwordRecovery:
          return GatewayEvent.passwordRecovery;
        case sb.AuthChangeEvent.signedIn:
        case sb.AuthChangeEvent.initialSession:
          return state.session != null ? GatewayEvent.signedIn : GatewayEvent.signedOut;
        case sb.AuthChangeEvent.signedOut:
          return GatewayEvent.signedOut;
        default:
          return null; // token refreshes etc. do not change who is signed in
      }
    }).where((e) => e != null).cast<GatewayEvent>();
  }

  Future<T> _guard<T>(Future<T> Function() action) async {
    if (!AppEnv.supabaseConfigured) {
      throw const AuthActionException('The app is not configured (missing Supabase settings).');
    }
    try {
      return await action();
    } on sb.AuthException catch (e) {
      throw AuthActionException(_friendly(e));
    }
  }

  static String _friendly(sb.AuthException e) {
    final code = e.code ?? '';
    if (code == 'invalid_credentials') return 'Incorrect e-mail or password.';
    if (code == 'email_not_confirmed') return 'Please verify your e-mail first. Check your inbox.';
    if (code == 'user_already_exists' || code == 'email_exists') {
      return 'An account with this e-mail already exists. Try signing in.';
    }
    if (code == 'weak_password') return 'Password is too weak. Use at least 8 characters.';
    if (code == 'over_request_rate_limit' || code == 'over_email_send_rate_limit') {
      return 'Too many attempts. Please wait a moment and try again.';
    }
    return e.message.isEmpty ? 'Something went wrong. Please try again.' : e.message;
  }

  @override
  Future<SignUpOutcome> signUp({
    required String email,
    required String password,
    required Map<String, dynamic> metadata,
  }) =>
      _guard(() async {
        final res = await _auth.signUp(
          email: email,
          password: password,
          data: metadata,
          emailRedirectTo: _redirect,
        );
        return res.session != null ? SignUpOutcome.signedIn : SignUpOutcome.confirmationRequired;
      });

  @override
  Future<void> signIn({required String email, required String password}) =>
      _guard(() => _auth.signInWithPassword(email: email, password: password));

  @override
  Future<void> signInWithOAuth(OAuthKind kind) => _guard(() async {
        if (kind == OAuthKind.google && AppEnv.googleWebClientId.isNotEmpty) {
          await _signInWithGoogleNative();
          return;
        }
        await _auth.signInWithOAuth(
          kind == OAuthKind.google ? sb.OAuthProvider.google : sb.OAuthProvider.apple,
          redirectTo: _redirect,
        );
      });

  /// Native Google account picker, then the ID token is exchanged for a Supabase session.
  /// The SDK emits `signedIn`, which makes the auth controller fetch/create the profile.
  Future<void> _signInWithGoogleNative() async {
    final problems = AppEnv.validateGoogleClientIds();
    if (problems.isNotEmpty) {
      debugPrint('Google client ID configuration problem: ${problems.join('; ')}');
      throw AuthActionException(kDebugMode ? problems.join('. ') : 'Google sign-in is not available right now.');
    }
    // serverClientId = WEB client (token audience Supabase checks). clientId = IOS client, iOS only: on
    // Android the plugin ignores clientId and matches package + SHA-1 to the ANDROID client.
    final google = GoogleSignIn(
      scopes: const ['email', 'profile'],
      serverClientId: AppEnv.googleWebClientId,
      clientId: defaultTargetPlatform == TargetPlatform.iOS && AppEnv.googleIosClientId.isNotEmpty
          ? AppEnv.googleIosClientId
          : null,
    );
    final GoogleSignInAccount? account;
    try {
      account = await google.signIn();
    } on PlatformException catch (e) {
      if (e.code == GoogleSignIn.kSignInCanceledError) throw const AuthCancelledException();
      if (e.code == GoogleSignIn.kNetworkError) {
        throw const AuthActionException('Cannot reach Google. Check your connection.');
      }
      // Never swallow the real cause: keep code + message in the logs (no tokens are involved here).
      debugPrint('Google sign-in PlatformException code=${e.code} message=${e.message} details=${e.details}');
      throw AuthActionException(_googleFailure(e));
    }
    if (account == null) throw const AuthCancelledException();
    final tokens = await account.authentication;
    final idToken = tokens.idToken;
    if (idToken == null) {
      throw const AuthActionException('Google did not return a sign-in token. Please try again.');
    }
    await _auth.signInWithIdToken(
      provider: sb.OAuthProvider.google,
      idToken: idToken,
      accessToken: tokens.accessToken,
    );
  }

  /// ApiException 10 / 12500 / 12501 are Google Play services codes: 10 = DEVELOPER_ERROR (package name or
  /// signing SHA-1 not registered for an Android OAuth client), 12500 = sign-in failed (consent screen).
  static String _googleFailure(PlatformException e) {
    final raw = '${e.code} ${e.message} ${e.details}';
    if (raw.contains('ApiException: 10')) {
      return kDebugMode
          ? 'Google sign-in is misconfigured (DEVELOPER_ERROR 10): register this app\'s package name and SHA-1 on an Android OAuth client.'
          : 'Google sign-in is not available right now. Please use e-mail or try again later.';
    }
    if (raw.contains('ApiException: 12500')) return 'Google sign-in could not complete. Check the OAuth consent screen setup.';
    if (raw.contains('ApiException: 7') || e.code == 'network_error') {
      return 'Cannot reach Google. Check your connection.';
    }
    return kDebugMode ? 'Google sign-in failed (${e.code}: ${e.message}).' : 'Google sign-in failed. Please try again.';
  }

  @override
  Future<void> sendPhoneOtp(String phone) => _guard(() => _auth.signInWithOtp(phone: phone));

  @override
  Future<void> verifyPhoneOtp({required String phone, required String code}) =>
      _guard(() => _auth.verifyOTP(phone: phone, token: code, type: sb.OtpType.sms));

  @override
  Future<void> sendPasswordReset(String email) =>
      _guard(() => _auth.resetPasswordForEmail(email, redirectTo: _redirect));

  @override
  Future<void> updatePassword(String newPassword) =>
      _guard(() => _auth.updateUser(sb.UserAttributes(password: newPassword)));

  @override
  Future<void> signOut() async {
    if (!AppEnv.supabaseConfigured) return;
    try {
      if (AppEnv.googleWebClientId.isNotEmpty) await GoogleSignIn().signOut(); // forget the picked account
    } catch (_) {}
    await _auth.signOut();
  }

  @override
  Future<void> signOutEverywhere() async {
    if (!AppEnv.supabaseConfigured) return;
    try {
      if (AppEnv.googleWebClientId.isNotEmpty) await GoogleSignIn().signOut();
    } catch (_) {}
    await _auth.signOut(scope: sb.SignOutScope.global);
  }

  @override
  DateTime? get sessionStartedAt {
    final raw = _auth.currentUser?.lastSignInAt;
    return raw == null ? null : DateTime.tryParse(raw)?.toLocal();
  }

  @override
  Future<MeResponse> fetchMe() async {
    try {
      final res = await _dio.get<Map<String, dynamic>>('/auth/me');
      return MeResponse.fromJson(res.data!);
    } catch (e) {
      throw toApiException(e);
    }
  }

  @override
  Future<UserProfile> createProfile(CreateProfileRequest request) async {
    try {
      final res = await _dio.post<Map<String, dynamic>>('/auth/profile', data: request.toJson());
      return UserProfile.fromJson(res.data!);
    } catch (e) {
      throw toApiException(e);
    }
  }
}
