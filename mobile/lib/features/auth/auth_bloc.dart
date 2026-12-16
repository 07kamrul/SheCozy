import 'package:flutter_bloc/flutter_bloc.dart';

import 'package:shecozy_app/core/api.dart';

/// Events for [AuthBloc].
sealed class AuthEvent {
  const AuthEvent();
}

class AuthOtpRequested extends AuthEvent {
  const AuthOtpRequested(this.phone);
  final String phone;
}

class AuthOtpVerified extends AuthEvent {
  const AuthOtpVerified({required this.phone, required this.code, this.fullName});
  final String phone;
  final String code;
  final String? fullName;
}

class AuthLoggedOut extends AuthEvent {
  const AuthLoggedOut();
}

/// Go back from the code step to edit the phone number.
class AuthCodeReset extends AuthEvent {
  const AuthCodeReset();
}

class AuthStatusChecked extends AuthEvent {
  const AuthStatusChecked();
}

/// Immutable auth state.
class AuthState {
  const AuthState({this.phone, this.status = AuthStatus.signedOut, this.error});
  final String? phone;
  final AuthStatus status;
  final String? error;

  bool get isSignedIn => status == AuthStatus.signedIn;

  AuthState copyWith({String? phone, AuthStatus? status, String? error}) => AuthState(
        phone: phone ?? this.phone,
        status: status ?? this.status,
        error: error,
      );
}

enum AuthStatus { signedOut, requestingCode, codeSent, signingIn, signedIn }

/// Phone + OTP login against `/auth/otp/*`.
class AuthBloc extends Bloc<AuthEvent, AuthState> {
  AuthBloc({required this._api, required this._tokens}) : super(const AuthState()) {
    on<AuthOtpRequested>(_onOtpRequested);
    on<AuthOtpVerified>(_onOtpVerified);
    on<AuthLoggedOut>(_onLoggedOut);
    on<AuthStatusChecked>(_onStatusChecked);
    on<AuthCodeReset>((_, emit) => emit(state.copyWith(status: AuthStatus.signedOut, error: null)));
  }

  final ApiClient _api;
  final TokenStore _tokens;

  Future<void> _onOtpRequested(AuthOtpRequested event, Emitter<AuthState> emit) async {
    emit(state.copyWith(phone: event.phone, status: AuthStatus.requestingCode, error: null));
    try {
      await _api.post('/auth/otp/request', body: {'phone': event.phone, 'purpose': 'login'});
      emit(state.copyWith(status: AuthStatus.codeSent, error: null));
    } on ApiException catch (e) {
      emit(state.copyWith(status: AuthStatus.signedOut, error: e.message));
    }
  }

  Future<void> _onOtpVerified(AuthOtpVerified event, Emitter<AuthState> emit) async {
    emit(state.copyWith(status: AuthStatus.signingIn, error: null));
    try {
      final pair = await _api.post('/auth/otp/verify', body: {
        'phone': event.phone,
        'code': event.code,
        'purpose': 'login',
        if (event.fullName != null) 'full_name': event.fullName,
      }) as Map<String, dynamic>;
      await _tokens.save(
        accessToken: pair['access_token'] as String,
        refreshToken: pair['refresh_token'] as String,
      );
      emit(state.copyWith(status: AuthStatus.signedIn, error: null));
    } on ApiException catch (e) {
      emit(state.copyWith(status: AuthStatus.codeSent, error: e.message));
    }
  }

  Future<void> _onLoggedOut(AuthLoggedOut event, Emitter<AuthState> emit) async {
    try {
      await _api.post('/auth/logout');
    } on ApiException {
      // Server-side revoke is best-effort; local session is cleared regardless.
    }
    await _tokens.clear();
    emit(const AuthState());
  }

  Future<void> _onStatusChecked(AuthStatusChecked event, Emitter<AuthState> emit) async {
    if (await _tokens.access() != null) {
      emit(state.copyWith(status: AuthStatus.signedIn));
    }
  }
}
