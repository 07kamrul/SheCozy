import 'package:material_ui/material_ui.dart';
import 'package:flutter_bloc/flutter_bloc.dart';

import 'package:shecozy_app/app/theme.dart';
import 'package:shecozy_app/core/format.dart';
import 'package:shecozy_app/core/widgets/shecozy_chrome.dart';
import 'package:shecozy_app/features/auth/auth_bloc.dart';

const int kOtpLength = 6;

/// Phone → OTP sign-in (`/auth/otp/request` + `/auth/otp/verify`); pops on success.
class LoginPage extends StatefulWidget {
  const LoginPage({super.key});

  @override
  State<LoginPage> createState() => _LoginPageState();
}

class _LoginPageState extends State<LoginPage> {
  final _phone = TextEditingController();
  final _code = TextEditingController();
  final _name = TextEditingController();
  String? _phoneError;

  @override
  void initState() {
    super.initState();
    _phone.text = context.read<AuthBloc>().state.phone ?? '';
  }

  @override
  void dispose() {
    _phone.dispose();
    _code.dispose();
    _name.dispose();
    super.dispose();
  }

  void _requestCode() {
    final phone = _phone.text.trim();
    if (!isValidBdPhone(phone)) {
      setState(() => _phoneError = 'Enter a valid mobile number (01XXXXXXXXX)');
      return;
    }
    setState(() => _phoneError = null);
    context.read<AuthBloc>().add(AuthOtpRequested(phone));
  }

  void _verify(String phone) {
    final code = _code.text.trim();
    if (!RegExp('^\\d{$kOtpLength}\$').hasMatch(code)) return;
    final name = _name.text.trim();
    context.read<AuthBloc>().add(AuthOtpVerified(phone: phone, code: code, fullName: name.isEmpty ? null : name));
  }

  @override
  Widget build(BuildContext context) {
    return BlocConsumer<AuthBloc, AuthState>(
      listenWhen: (a, b) => a.status != b.status,
      listener: (context, state) {
        if (state.isSignedIn) Navigator.of(context).maybePop(true);
      },
      builder: (context, state) {
        final onCodeStep = state.status == AuthStatus.codeSent || state.status == AuthStatus.signingIn;
        final busy = state.status == AuthStatus.requestingCode || state.status == AuthStatus.signingIn;
        final error = state.error;
        return Scaffold(
          appBar: AppBar(
            leading: const SheCozyBackButton(),
            title: const Text('Sign in'),
          ),
          body: ListView(
            padding: const EdgeInsets.fromLTRB(16, 20, 16, 28),
            children: [
              Column(
                children: [
                  Container(
                    width: 60,
                    height: 60,
                    decoration: BoxDecoration(
                      color: Theme.of(context).colorScheme.surfaceContainerLow,
                      shape: BoxShape.circle,
                      border: Border.all(color: context.cozy.cardBorder),
                    ),
                    child: Icon(
                      Icons.spa_outlined,
                      size: 28,
                      color: Theme.of(context).colorScheme.primary,
                    ),
                  ),
                  const SizedBox(height: 12),
                  Text('SheCozy', style: Theme.of(context).textTheme.displayLarge),
                  const SizedBox(height: 4),
                  Text(
                    'Comfort that feels like you',
                    style: Theme.of(context).textTheme.bodySmall,
                  ),
                ],
              ),
              const SizedBox(height: 22),
              SheCozyCard(
                padding: const EdgeInsets.all(22),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Text(
                      onCodeStep ? 'Enter verification code' : 'Sign in with your mobile number',
                      style: Theme.of(context).textTheme.headlineMedium,
                    ),
                    if (onCodeStep) ...[
                      const SizedBox(height: 4),
                      Text(
                        'Enter the 6-digit code sent to ${state.phone}',
                        style: Theme.of(context).textTheme.bodyMedium?.copyWith(
                              color: Theme.of(context).colorScheme.onSurfaceVariant,
                            ),
                      ),
                    ],
                    const SizedBox(height: 16),
                    if (!onCodeStep)
                      TextField(
                        key: const Key('login-phone'),
                        controller: _phone,
                        style: SheCozyTheme.mono(context, fontSize: 15),
                        keyboardType: TextInputType.phone,
                        decoration: InputDecoration(
                          labelText: 'Mobile number',
                          hintText: '01XXXXXXXXX',
                          errorText: _phoneError,
                        ),
                        onSubmitted: (_) => _requestCode(),
                      )
                    else ...[
                      TextField(
                        key: const Key('login-code'),
                        controller: _code,
                        style: SheCozyTheme.mono(context, fontSize: 16),
                        keyboardType: TextInputType.number,
                        maxLength: kOtpLength,
                        autofocus: true,
                        decoration: const InputDecoration(labelText: 'Verification code'),
                        onSubmitted: (_) => _verify(state.phone ?? ''),
                      ),
                      const SizedBox(height: 10),
                      TextField(
                        controller: _name,
                        textCapitalization: TextCapitalization.words,
                        decoration: const InputDecoration(labelText: 'Your name (new customers)'),
                      ),
                    ],
                    if (error != null) ...[
                      const SizedBox(height: 12),
                      Text(error, style: TextStyle(color: Theme.of(context).colorScheme.error)),
                    ],
                    const SizedBox(height: 20),
                    FilledButton(
                      onPressed: busy ? null : (onCodeStep ? () => _verify(state.phone ?? '') : _requestCode),
                      child: busy
                          ? const SizedBox(height: 20, width: 20, child: CircularProgressIndicator(strokeWidth: 2))
                          : Text(onCodeStep ? 'Verify & sign in' : 'Send code'),
                    ),
                    if (onCodeStep) ...[
                      const SizedBox(height: 8),
                      TextButton(
                        onPressed: busy ? null : () => context.read<AuthBloc>().add(const AuthCodeReset()),
                        child: const Text('Change number'),
                      ),
                    ],
                  ],
                ),
              ),
              const SizedBox(height: 14),
              const DiscreetTrustBanner(
                text: 'We only use your number for order updates and discreet delivery confirmation.',
              ),
            ],
          ),
        );
      },
    );
  }
}
