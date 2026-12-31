import 'package:material_ui/material_ui.dart';
import 'package:flutter_bloc/flutter_bloc.dart';

import 'package:shecozy_app/core/external.dart';
import 'package:shecozy_app/features/settings/settings_cubit.dart';

const Color kWhatsAppGreen = Color(0xFF25D366);

/// Floating WhatsApp chat button; hidden until `whatsapp_number` is configured.
class WhatsAppButton extends StatelessWidget {
  const WhatsAppButton({super.key, this.message, this.mini = false});
  final String? message;
  final bool mini;

  Future<void> _open(BuildContext context, Uri uri) async {
    final messenger = ScaffoldMessenger.of(context);
    final opened = await context.read<ExternalActions>().open(uri);
    if (!opened) {
      messenger.showSnackBar(const SnackBar(content: Text('WhatsApp is not available on this device.')));
    }
  }

  @override
  Widget build(BuildContext context) {
    final uri = context.select<SettingsCubit, Uri?>((c) => c.state.whatsappUri(message));
    if (uri == null) return const SizedBox.shrink();
    return FloatingActionButton(
      heroTag: 'whatsapp',
      mini: mini,
      tooltip: 'Chat on WhatsApp',
      backgroundColor: kWhatsAppGreen,
      foregroundColor: Colors.white,
      onPressed: () => _open(context, uri),
      child: const Icon(Icons.chat),
    );
  }
}
