import 'package:material_ui/material_ui.dart';
import 'package:flutter_bloc/flutter_bloc.dart';

import 'package:shecozy_app/core/api.dart';
import 'package:shecozy_app/core/load_status.dart';
import 'package:shecozy_app/core/models.dart';
import 'package:shecozy_app/core/widgets/common.dart';
import 'package:shecozy_app/core/widgets/product_tile.dart';
import 'package:shecozy_app/core/widgets/shecozy_chrome.dart';
import 'package:shecozy_app/data/account_repository.dart';
import 'package:shecozy_app/features/account/address_form_page.dart';
import 'package:shecozy_app/features/account/wishlist_cubit.dart';

/// `/profile`: edit name and email.
class ProfilePage extends StatelessWidget {
  const ProfilePage({super.key});

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(leading: const SheCozyBackButton(), title: const Text('Profile')),
      body: AsyncLoader<AppUser>(
        load: () => context.read<AccountRepository>().me(),
        builder: (context, user, _) => _ProfileForm(user: user),
      ),
    );
  }
}

class _ProfileForm extends StatefulWidget {
  const _ProfileForm({required this.user});
  final AppUser user;

  @override
  State<_ProfileForm> createState() => _ProfileFormState();
}

class _ProfileFormState extends State<_ProfileForm> {
  final _formKey = GlobalKey<FormState>();
  late final _name = TextEditingController(text: widget.user.fullName ?? '');
  late final _email = TextEditingController(text: widget.user.email ?? '');
  bool _saving = false;

  @override
  void dispose() {
    _name.dispose();
    _email.dispose();
    super.dispose();
  }

  Future<void> _save() async {
    if (!(_formKey.currentState?.validate() ?? false)) return;
    final messenger = ScaffoldMessenger.of(context);
    setState(() => _saving = true);
    try {
      await context.read<AccountRepository>().updateProfile(fullName: _name.text.trim(), email: _email.text.trim());
      messenger.showSnackBar(const SnackBar(content: Text('Profile saved')));
    } on ApiException catch (e) {
      messenger.showSnackBar(SnackBar(content: Text(e.message)));
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Form(
      key: _formKey,
      child: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          ListTile(
            contentPadding: EdgeInsets.zero,
            leading: const Icon(Icons.phone_android),
            title: Text(widget.user.phone ?? ''),
            subtitle: const Text('Mobile number (used to sign in)'),
          ),
          TextFormField(
            key: const Key('profile-name'),
            controller: _name,
            textCapitalization: TextCapitalization.words,
            decoration: const InputDecoration(labelText: 'Full name'),
            validator: (v) => (v ?? '').trim().length < 2 ? 'Enter your name' : null,
          ),
          TextFormField(
            controller: _email,
            keyboardType: TextInputType.emailAddress,
            decoration: const InputDecoration(labelText: 'Email (optional)'),
            validator: (v) {
              final s = (v ?? '').trim();
              return s.isEmpty || RegExp(r'^[^@\s]+@[^@\s]+\.[^@\s]+$').hasMatch(s) ? null : 'Enter a valid email';
            },
          ),
          const SizedBox(height: 16),
          FilledButton(onPressed: _saving ? null : _save, child: const Text('Save')),
        ],
      ),
    );
  }
}

/// `/addresses`: list, add, edit, delete.
class AddressesPage extends StatefulWidget {
  const AddressesPage({super.key});

  @override
  State<AddressesPage> createState() => _AddressesPageState();
}

class _AddressesPageState extends State<AddressesPage> {
  Key _loaderKey = UniqueKey();

  void _refresh() => setState(() => _loaderKey = UniqueKey());

  Future<void> _edit([Address? address]) async {
    final saved = await Navigator.of(context).push<bool>(
      MaterialPageRoute(builder: (_) => AddressFormPage(address: address)),
    );
    if (saved == true) _refresh();
  }

  Future<void> _delete(Address address) async {
    final messenger = ScaffoldMessenger.of(context);
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: const Text('Delete this address?'),
        content: Text('${address.label}: ${address.addressLine}'),
        actions: [
          TextButton(onPressed: () => Navigator.pop(context, false), child: const Text('Keep')),
          FilledButton(onPressed: () => Navigator.pop(context, true), child: const Text('Delete')),
        ],
      ),
    );
    if (confirmed != true || !mounted) return;
    try {
      await context.read<AccountRepository>().deleteAddress(address.id);
      _refresh();
    } on ApiException catch (e) {
      messenger.showSnackBar(SnackBar(content: Text(e.message)));
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(leading: const SheCozyBackButton(), title: const Text('Addresses')),
      floatingActionButton: FloatingActionButton.extended(
        onPressed: _edit,
        icon: const Icon(Icons.add_location_alt_outlined),
        label: const Text('Add address'),
      ),
      body: AsyncLoader<List<Address>>(
        key: _loaderKey,
        load: () => context.read<AccountRepository>().addresses(),
        builder: (context, list, _) {
          if (list.isEmpty) return const EmptyView(message: 'No saved addresses yet.', icon: Icons.location_off);
          return ListView(
            padding: const EdgeInsets.only(bottom: 88),
            children: [
              for (final a in list)
                ListTile(
                  leading: Icon(a.isDefault ? Icons.home : Icons.location_on_outlined),
                  title: Text('${a.label}${a.isDefault ? ' (default)' : ''} · ${a.recipientName}'),
                  subtitle: Text('${a.addressLine}${a.landmark == null ? '' : ', ${a.landmark}'}\n${a.phone}'),
                  isThreeLine: true,
                  onTap: () => _edit(a),
                  trailing: IconButton(
                    tooltip: 'Delete',
                    icon: const Icon(Icons.delete_outline),
                    onPressed: () => _delete(a),
                  ),
                ),
            ],
          );
        },
      ),
    );
  }
}

/// `/wishlist`: saved products from [WishlistCubit].
class WishlistPage extends StatelessWidget {
  const WishlistPage({super.key});

  @override
  Widget build(BuildContext context) {
    final savedCount = context.select<WishlistCubit, int>((c) => c.state.items.length);
    return Scaffold(
      appBar: AppBar(
        leading: const SheCozyBackButton(),
        title: const Text('Wishlist'),
        actions: [
          if (savedCount > 0)
            Padding(
              padding: const EdgeInsets.only(right: 16),
              child: Center(
                child: Text(
                  '$savedCount saved',
                  style: Theme.of(context).textTheme.labelMedium?.copyWith(
                        fontFeatures: const [FontFeature.tabularFigures()],
                      ),
                ),
              ),
            ),
        ],
      ),
      body: BlocBuilder<WishlistCubit, WishlistState>(
        builder: (context, state) {
          final cubit = context.read<WishlistCubit>();
          if (state.status == LoadStatus.loading && state.items.isEmpty) {
            return const Center(child: CircularProgressIndicator());
          }
          if (state.status == LoadStatus.failure && state.items.isEmpty) {
            return ErrorView(message: state.error ?? 'Could not load your wishlist', onRetry: cubit.load);
          }
          if (state.items.isEmpty) {
            return const EmptyView(message: 'Tap the heart on any product to save it here.', icon: Icons.favorite_border);
          }
          return RefreshIndicator(
            onRefresh: cubit.load,
            child: CustomScrollView(
              slivers: [
                const SliverToBoxAdapter(child: SizedBox(height: 12)),
                ProductSliverGrid(products: state.items),
              ],
            ),
          );
        },
      ),
    );
  }
}
