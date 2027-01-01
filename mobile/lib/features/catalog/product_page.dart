import 'package:material_ui/material_ui.dart';
import 'package:flutter_bloc/flutter_bloc.dart';

import 'package:shecozy_app/core/api.dart';
import 'package:shecozy_app/core/external.dart';
import 'package:shecozy_app/core/models.dart';
import 'package:shecozy_app/core/widgets/common.dart';
import 'package:shecozy_app/core/widgets/shecozy_chrome.dart';
import 'package:shecozy_app/data/catalog_repository.dart';
import 'package:shecozy_app/features/account/wishlist_actions.dart';
import 'package:shecozy_app/features/auth/auth_bloc.dart';
import 'package:shecozy_app/features/cart/cart_bloc.dart';
import 'package:shecozy_app/features/catalog/product_sections.dart';
import 'package:shecozy_app/features/catalog/variant_picker.dart';
import 'package:shecozy_app/features/settings/whatsapp_button.dart';

/// Product detail: gallery, variant picker, size chart, reviews, Q&A, related,
/// add to cart / buy now, and notify-me for sold-out variants.
class ProductPage extends StatelessWidget {
  const ProductPage({super.key, required this.slug});
  final String slug;

  @override
  Widget build(BuildContext context) {
    return AsyncLoader<ProductDetail>(
      load: () => context.read<CatalogRepository>().product(slug),
      builder: (context, product, _) => _ProductView(product: product),
      frame: (context, child) => Scaffold(appBar: AppBar(), body: child),
    );
  }
}

class _ProductView extends StatefulWidget {
  const _ProductView({required this.product});
  final ProductDetail product;

  @override
  State<_ProductView> createState() => _ProductViewState();
}

class _ProductViewState extends State<_ProductView> {
  late Map<int, int> _selection = initialSelection(widget.product);
  late int? _variantId = (widget.product.variants.where((v) => v.inStock).firstOrNull ??
          widget.product.variants.firstOrNull)
      ?.id;
  int _qty = 1;

  ProductDetail get _product => widget.product;

  Variant? get _variant => _product.attributes.isEmpty
      ? _product.variants.where((v) => v.id == _variantId).firstOrNull ??
          (_product.variants.length == 1 ? _product.variants.first : null)
      : resolveVariant(_product, _selection);

  ProductCard get _asCard => ProductCard(
        id: _product.id,
        slug: _product.slug,
        name: _product.name,
        price: _product.priceMin,
        compareAtPrice: _product.compareAtPrice,
        imageUrl: _product.imageUrls.firstOrNull,
        inStock: _product.inStock,
      );

  void _toast(String message) => ScaffoldMessenger.of(context)
    ..hideCurrentSnackBar()
    ..showSnackBar(SnackBar(content: Text(message)));

  bool _addToCart() {
    final v = _variant;
    if (v == null) {
      _toast('Please choose your options first');
      return false;
    }
    context.read<CartBloc>().add(CartItemAdded(CartLine(
          variantId: v.id,
          title: _product.name,
          price: v.price,
          qty: _qty,
          imageUrl: _product.imageUrls.firstOrNull,
          variantLabel: v.label.isEmpty ? null : v.label,
        )));
    return true;
  }

  void _buyNow() {
    if (_addToCart()) Navigator.of(context).pushNamed('/checkout');
  }

  Future<void> _share() => context.read<ExternalActions>().share(
        '${_product.name} — ${context.read<ExternalActions>().productUrl(_product.slug)}',
        subject: _product.name,
      );

  Future<void> _notifyMe(Variant variant) async {
    final phone = await showDialog<String>(context: context, builder: (_) => const _NotifyDialog());
    if (phone == null || !mounted) return;
    try {
      await context.read<CatalogRepository>().stockAlert(_product.slug, variantId: variant.id, phone: phone);
      _toast("We'll SMS you when it's back in stock");
    } on ApiException catch (e) {
      _toast(e.message);
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final variant = _variant;
    final soldOut = variant != null ? !variant.inStock : !_product.inStock;
    final chart = _product.sizeChart;
    return Scaffold(
      appBar: AppBar(
        leading: const SheCozyBackButton(),
        title: Text(_product.name, overflow: TextOverflow.ellipsis, style: theme.textTheme.titleLarge),
        actions: [
          WishlistButton(product: _asCard),
          Padding(
            padding: const EdgeInsets.only(right: 12),
            child: SheCozyIconButton(tooltip: 'Share', icon: Icons.share_outlined, onPressed: _share),
          ),
        ],
      ),
      floatingActionButton: WhatsAppButton(message: 'Hi! I have a question about ${_product.name}', mini: true),
      body: ListView(
        children: [
          ProductGallery(imageUrls: _product.imageUrls),
          Padding(
            padding: const EdgeInsets.all(16),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    if (_product.brand != null) ...[
                      Text(_product.brand!, style: theme.textTheme.labelMedium),
                      const SizedBox(width: 8),
                    ],
                    StatusPill(
                      label: soldOut ? 'Out of stock' : 'In stock',
                      tone: soldOut ? StatusPillTone.error : StatusPillTone.success,
                    ),
                  ],
                ),
                const SizedBox(height: 6),
                Text(_product.name, style: theme.textTheme.headlineLarge),
                const SizedBox(height: 8),
                PriceText(
                  price: variant?.price ?? _product.priceMin,
                  compareAt: variant?.compareAtPrice ?? _product.compareAtPrice,
                  large: true,
                ),
                const SizedBox(height: 12),
                const DiscreetTrustBanner(
                  icon: Icons.inventory_2_outlined,
                  usePrimaryIcon: true,
                  text: 'Packed discreetly in a plain box · Pay via Cash on Delivery',
                ),
                VariantPicker(
                  product: _product,
                  selection: _selection,
                  onSelectValue: (a, v) => setState(() => _selection = {..._selection, a: v}),
                  selectedVariantId: _variantId,
                  onSelectVariant: (id) => setState(() => _variantId = id),
                  onSizeChart: chart == null ? null : () => showSizeChart(context, chart),
                ),
                if (chart != null && !_product.attributes.any((a) => a.code == 'size'))
                  TextButton.icon(
                    onPressed: () => showSizeChart(context, chart),
                    icon: const Icon(Icons.straighten),
                    label: const Text('Size chart'),
                  ),
                const SizedBox(height: 8),
                _QtyStepper(qty: _qty, onChanged: (q) => setState(() => _qty = q)),
                if (_product.shortDescription != null) Text(_product.shortDescription!),
                if (_product.descriptionHtml.isNotEmpty) ...[
                  const SizedBox(height: 8),
                  HtmlText(_product.descriptionHtml),
                ],
              ],
            ),
          ),
          ReviewsSection(slug: _product.slug, rating: _product.rating, count: _product.reviewCount),
          QuestionsSection(slug: _product.slug, isSignedIn: context.watch<AuthBloc>().state.isSignedIn),
          RelatedSection(slug: _product.slug),
          const SizedBox(height: 24),
        ],
      ),
      bottomNavigationBar: StickyActionDock(
        child: soldOut
            ? SizedBox(
                width: double.infinity,
                child: FilledButton.icon(
                  onPressed: variant == null ? null : () => _notifyMe(variant),
                  icon: const Icon(Icons.notifications_active_outlined),
                  label: const Text('Notify me when available'),
                ),
              )
            : Row(
                children: [
                  Expanded(
                    child: OutlinedButton(
                      onPressed: () {
                        if (_addToCart()) _toast('Added to cart');
                      },
                      child: const Text('Add to cart'),
                    ),
                  ),
                  const SizedBox(width: 12),
                  Expanded(child: FilledButton(onPressed: _buyNow, child: const Text('Buy now'))),
                ],
              ),
      ),
    );
  }
}

class _QtyStepper extends StatelessWidget {
  const _QtyStepper({required this.qty, required this.onChanged});
  final int qty;
  final ValueChanged<int> onChanged;

  @override
  Widget build(BuildContext context) {
    final cs = Theme.of(context).colorScheme;
    final theme = Theme.of(context);
    return Row(
      children: [
        Text('Quantity', style: theme.textTheme.titleMedium),
        const SizedBox(width: 14),
        Container(
          decoration: BoxDecoration(
            color: cs.surfaceContainerLow,
            borderRadius: BorderRadius.circular(999),
            border: Border.all(color: cs.outlineVariant.withValues(alpha: 0.6)),
          ),
          child: Row(
            mainAxisSize: MainAxisSize.min,
            children: [
              IconButton(
                tooltip: 'Decrease',
                constraints: const BoxConstraints(minWidth: 42, minHeight: 42),
                padding: EdgeInsets.zero,
                icon: const Icon(Icons.remove, size: 18),
                onPressed: qty > 1 ? () => onChanged(qty - 1) : null,
              ),
              Padding(
                padding: const EdgeInsets.symmetric(horizontal: 10),
                child: Text(
                  '$qty',
                  style: theme.textTheme.titleMedium?.copyWith(
                    fontFeatures: const [FontFeature.tabularFigures()],
                  ),
                ),
              ),
              IconButton(
                tooltip: 'Increase',
                constraints: const BoxConstraints(minWidth: 42, minHeight: 42),
                padding: EdgeInsets.zero,
                icon: const Icon(Icons.add, size: 18),
                onPressed: qty < CartBloc.maxQty ? () => onChanged(qty + 1) : null,
              ),
            ],
          ),
        ),
      ],
    );
  }
}

/// Collects a phone number for the back-in-stock SMS.
class _NotifyDialog extends StatefulWidget {
  const _NotifyDialog();

  @override
  State<_NotifyDialog> createState() => _NotifyDialogState();
}

class _NotifyDialogState extends State<_NotifyDialog> {
  final _phone = TextEditingController();
  String? _error;

  @override
  void dispose() {
    _phone.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => AlertDialog(
        title: const Text('Notify me'),
        content: TextField(
          controller: _phone,
          keyboardType: TextInputType.phone,
          autofocus: true,
          decoration: InputDecoration(labelText: 'Mobile number', hintText: '01XXXXXXXXX', errorText: _error),
        ),
        actions: [
          TextButton(onPressed: () => Navigator.pop(context), child: const Text('Cancel')),
          FilledButton(
            onPressed: () {
              final phone = _phone.text.trim();
              if (!isValidBdPhone(phone)) {
                setState(() => _error = 'Enter a valid mobile number');
                return;
              }
              Navigator.pop(context, phone);
            },
            child: const Text('Notify me'),
          ),
        ],
      );
}
