import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:material_ui/material_ui.dart';

import 'package:shecozy_app/app/theme.dart';
import 'package:shecozy_app/core/widgets/shecozy_chrome.dart';
import 'package:shecozy_app/features/auth/auth_bloc.dart';

/// Editorial order confirmation screen aligned with web `/order/:code/success`.
class OrderSuccessPage extends StatelessWidget {
  const OrderSuccessPage({super.key, required this.code});
  final String code;

  @override
  Widget build(BuildContext context) {
    final cs = Theme.of(context).colorScheme;
    final theme = Theme.of(context);
    // Only customers who are signed in have an order page. Guests track the order with their phone number.
    final isSignedIn = context.select<AuthBloc, bool>((b) => b.state.isSignedIn);
    return Scaffold(
      appBar: AppBar(
        leading: const SheCozyBackButton(),
        title: const Text('Order placed'),
      ),
      body: Center(
        child: SingleChildScrollView(
          padding: const EdgeInsets.all(24),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Container(
                width: 68,
                height: 68,
                decoration: BoxDecoration(color: cs.tertiaryContainer, shape: BoxShape.circle),
                child: Icon(Icons.check_rounded, size: 34, color: cs.onTertiaryContainer),
              ),
              const SizedBox(height: 16),
              Text('Thank you for your order', style: theme.textTheme.headlineLarge, textAlign: TextAlign.center),
              const SizedBox(height: 8),
              Text(code, style: SheCozyTheme.mono(context, fontSize: 16, color: cs.primary, weight: FontWeight.w600)),
              const SizedBox(height: 14),
              const DiscreetTrustBanner(
                text: 'We will call you to confirm. Your order ships discreetly in a plain box.',
              ),
              const SizedBox(height: 24),
              SizedBox(
                width: double.infinity,
                child: FilledButton(
                  onPressed: () => Navigator.of(context).pushReplacementNamed(isSignedIn ? '/order/$code' : '/track'),
                  child: Text(isSignedIn ? 'View order' : 'Track order'),
                ),
              ),
              const SizedBox(height: 10),
              SizedBox(
                width: double.infinity,
                child: OutlinedButton(
                  onPressed: () => Navigator.of(context).popUntil((r) => r.isFirst),
                  child: const Text('Continue shopping'),
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
