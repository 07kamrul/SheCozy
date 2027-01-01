import 'package:material_ui/material_ui.dart';
import 'package:flutter_bloc/flutter_bloc.dart';

import 'package:shecozy_app/core/models.dart';
import 'package:shecozy_app/features/account/wishlist_cubit.dart';
import 'package:shecozy_app/features/auth/auth_bloc.dart';

/// Toggles [product] in the wishlist, sending guests to sign in first.
Future<void> toggleWishlist(BuildContext context, ProductCard product) async {
  final messenger = ScaffoldMessenger.of(context);
  if (!context.read<AuthBloc>().state.isSignedIn) {
    await Navigator.of(context).pushNamed('/login');
    return;
  }
  final error = await context.read<WishlistCubit>().toggle(product);
  if (error != null) {
    messenger
      ..hideCurrentSnackBar()
      ..showSnackBar(SnackBar(content: Text(error)));
  }
}

/// Heart button bound to [WishlistCubit].
class WishlistButton extends StatelessWidget {
  const WishlistButton({super.key, required this.product, this.compact = false});
  final ProductCard product;
  final bool compact;

  @override
  Widget build(BuildContext context) {
    final isSaved = context.select<WishlistCubit, bool>((c) => c.state.contains(product.id));
    final icon = Icon(
      isSaved ? Icons.favorite : Icons.favorite_border,
      color: isSaved ? Theme.of(context).colorScheme.primary : null,
      size: compact ? 20 : 24,
    );
    return IconButton(
      tooltip: isSaved ? 'Remove from wishlist' : 'Add to wishlist',
      visualDensity: compact ? VisualDensity.compact : null,
      style: compact ? IconButton.styleFrom(
              backgroundColor: Theme.of(context).colorScheme.surfaceContainerLowest.withValues(alpha: 0.7),
            ) : null,
      onPressed: () => toggleWishlist(context, product),
      icon: icon,
    );
  }
}
