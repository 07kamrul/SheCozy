import 'dart:async';

import 'package:material_ui/material_ui.dart';
import 'package:flutter_bloc/flutter_bloc.dart';

import 'package:shecozy_app/core/api.dart';
import 'package:shecozy_app/core/links.dart';
import 'package:shecozy_app/core/models.dart';
import 'package:shecozy_app/core/widgets/common.dart';
import 'package:shecozy_app/core/widgets/product_tile.dart';
import 'package:shecozy_app/data/catalog_repository.dart';
import 'package:shecozy_app/features/catalog/product_list_page.dart';

const Duration kBannerAutoplay = Duration(seconds: 5);
const int kDefaultSectionLimit = 10;

/// Shape of the wide banner artwork (1920×600 hero, 1280×400 side banner).
const double kWideBannerAspect = 16 / 5;
const double kPhoneBannerAspect = 1;

/// From this width on, banners use the wide artwork and sit side by side.
const double kWideLayoutWidth = 640;

String bannerImage(HomeBanner banner, {required bool usePhoneArt}) =>
    usePhoneArt ? banner.phoneImageUrl ?? banner.imageUrl : banner.imageUrl;

/// Auto-advancing hero carousel with page dots.
class BannerCarousel extends StatefulWidget {
  const BannerCarousel({super.key, required this.banners, this.autoplay = true});
  final List<HomeBanner> banners;
  final bool autoplay;

  @override
  State<BannerCarousel> createState() => _BannerCarouselState();
}

class _BannerCarouselState extends State<BannerCarousel> {
  final _controller = PageController();
  Timer? _timer;
  int _index = 0;

  @override
  void initState() {
    super.initState();
    if (widget.autoplay && widget.banners.length > 1) {
      _timer = Timer.periodic(kBannerAutoplay, (_) => _advance());
    }
  }

  void _advance() {
    if (!_controller.hasClients) return;
    final next = (_index + 1) % widget.banners.length;
    _controller.animateToPage(next, duration: const Duration(milliseconds: 400), curve: Curves.easeOut);
  }

  @override
  void dispose() {
    _timer?.cancel();
    _controller.dispose();
    super.dispose();
  }

  /// All or none: a wide picture cropped to a square between square ones would lose its text.
  bool get _hasPhoneArt => widget.banners.every((b) => b.phoneImageUrl != null);

  @override
  Widget build(BuildContext context) {
    if (widget.banners.isEmpty) return const SizedBox.shrink();
    final usePhoneArt = _hasPhoneArt && MediaQuery.sizeOf(context).width < kWideLayoutWidth;
    final cs = Theme.of(context).colorScheme;
    return Padding(
      padding: const EdgeInsets.fromLTRB(16, 14, 16, 4),
      child: Column(
        children: [
          ClipRRect(
            borderRadius: BorderRadius.circular(20),
            child: AspectRatio(
              aspectRatio: usePhoneArt ? kPhoneBannerAspect : kWideBannerAspect,
              child: PageView.builder(
                controller: _controller,
                itemCount: widget.banners.length,
                onPageChanged: (i) => setState(() => _index = i),
                itemBuilder: (context, i) {
                  final b = widget.banners[i];
                  return GestureDetector(
                    onTap: () => openLink(context, b.linkUrl),
                    child: Semantics(
                      label: b.title ?? 'Banner',
                      child: NetImage(bannerImage(b, usePhoneArt: usePhoneArt), icon: Icons.image_outlined),
                    ),
                  );
                },
              ),
            ),
          ),
          if (widget.banners.length > 1)
            Padding(
              padding: const EdgeInsets.only(top: 10),
              child: Row(
                mainAxisAlignment: MainAxisAlignment.center,
                children: [
                  for (var i = 0; i < widget.banners.length; i++)
                    AnimatedContainer(
                      duration: const Duration(milliseconds: 220),
                      curve: Curves.easeOut,
                      width: i == _index ? 20 : 6,
                      height: 6,
                      margin: const EdgeInsets.symmetric(horizontal: 3),
                      decoration: BoxDecoration(
                        color: i == _index ? cs.primary : cs.outlineVariant.withValues(alpha: 0.7),
                        borderRadius: BorderRadius.circular(999),
                      ),
                    ),
                ],
              ),
            ),
        ],
      ),
    );
  }
}

/// Up to two promotional banners under the hero: stacked on phones, side by side on wider screens.
class SideBanners extends StatelessWidget {
  const SideBanners({super.key, required this.banners});
  final List<HomeBanner> banners;

  static const int _maxBanners = 2;
  static const double _gap = 8;

  @override
  Widget build(BuildContext context) {
    final isWide = MediaQuery.sizeOf(context).width >= kWideLayoutWidth;
    final tiles = [for (final b in banners.take(_maxBanners)) _SideBanner(banner: b)];
    return Padding(
      padding: const EdgeInsets.fromLTRB(12, 12, 12, 0),
      child: isWide
          ? Row(spacing: _gap, children: [for (final tile in tiles) Expanded(child: tile)])
          : Column(spacing: _gap, children: tiles),
    );
  }
}

class _SideBanner extends StatelessWidget {
  const _SideBanner({required this.banner});
  final HomeBanner banner;

  @override
  Widget build(BuildContext context) => ClipRRect(
        borderRadius: BorderRadius.circular(16),
        child: AspectRatio(
          aspectRatio: kWideBannerAspect,
          child: GestureDetector(
            onTap: () => openLink(context, banner.linkUrl),
            child: NetImage(banner.imageUrl, icon: Icons.image_outlined),
          ),
        ),
      );
}

/// Horizontal row of round category shortcuts with soft blush rings.
class CategoryTiles extends StatelessWidget {
  const CategoryTiles({super.key, required this.categories, this.title});
  final List<Category> categories;
  final String? title;

  @override
  Widget build(BuildContext context) {
    if (categories.isEmpty) return const SizedBox.shrink();
    final cs = Theme.of(context).colorScheme;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        SectionHeader(title: title ?? 'Shop by category'),
        SizedBox(
          height: 108,
          child: ListView.separated(
            scrollDirection: Axis.horizontal,
            padding: const EdgeInsets.symmetric(horizontal: 16),
            itemCount: categories.length,
            separatorBuilder: (_, _) => const SizedBox(width: 14),
            itemBuilder: (context, i) {
              final c = categories[i];
              return InkWell(
                borderRadius: BorderRadius.circular(16),
                onTap: () => Navigator.of(context).pushNamed('/category/${c.slug}'),
                child: SizedBox(
                  width: 72,
                  child: Column(
                    children: [
                      Container(
                        padding: const EdgeInsets.all(2.5),
                        decoration: BoxDecoration(
                          shape: BoxShape.circle,
                          color: cs.surfaceContainerLowest,
                          border: Border.all(color: cs.outlineVariant.withValues(alpha: 0.65)),
                        ),
                        child: ClipOval(
                          child: SizedBox.square(
                            dimension: 58,
                            child: NetImage(c.imageUrl, icon: Icons.category),
                          ),
                        ),
                      ),
                      const SizedBox(height: 6),
                      Text(
                        c.name,
                        maxLines: 2,
                        textAlign: TextAlign.center,
                        overflow: TextOverflow.ellipsis,
                        style: Theme.of(context).textTheme.labelSmall?.copyWith(fontSize: 11),
                      ),
                    ],
                  ),
                ),
              );
            },
          ),
        ),
      ],
    );
  }
}

/// Live `HH:MM:SS` countdown to [endsAt].
class FlashCountdown extends StatefulWidget {
  const FlashCountdown({super.key, required this.endsAt, this.clock = DateTime.now});
  final DateTime endsAt;
  final DateTime Function() clock;

  @override
  State<FlashCountdown> createState() => _FlashCountdownState();
}

class _FlashCountdownState extends State<FlashCountdown> {
  Timer? _timer;

  @override
  void initState() {
    super.initState();
    _timer = Timer.periodic(const Duration(seconds: 1), (_) => setState(() {}));
  }

  @override
  void dispose() {
    _timer?.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final left = widget.endsAt.difference(widget.clock());
    final scheme = Theme.of(context).colorScheme;
    return DecoratedBox(
      decoration: BoxDecoration(color: scheme.primary, borderRadius: BorderRadius.circular(999)),
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
        child: Text(
          left.isNegative ? 'Ended' : 'Ends in ${countdown(left)}',
          maxLines: 1,
          overflow: TextOverflow.ellipsis,
          style: TextStyle(
            color: scheme.onPrimary,
            fontSize: 11.5,
            fontWeight: FontWeight.w600,
            fontFeatures: const [FontFeature.tabularFigures()],
          ),
        ),
      ),
    );
  }
}

/// End of the current day: the default flash-deal deadline when none is configured.
DateTime endOfToday(DateTime now) => DateTime(now.year, now.month, now.day + 1);

/// Query a product section's config maps to.
ProductQuery sectionQuery(HomeSection s) => ProductQuery(
      category: s.category,
      tag: s.tag,
      sort: SortKey.parse(s.sort),
      inStock: true,
      limit: s.limit ?? kDefaultSectionLimit,
    );

/// Product grid / carousel / flash deal: loads its own products from the section config.
class ProductSection extends StatefulWidget {
  const ProductSection({super.key, required this.section});
  final HomeSection section;

  @override
  State<ProductSection> createState() => _ProductSectionState();
}

class _ProductSectionState extends State<ProductSection> {
  late Future<ProductPage> _future = context.read<CatalogRepository>().products(sectionQuery(widget.section));

  void _viewAll() {
    final s = widget.section;
    final query = sectionQuery(s);
    Navigator.of(context).pushNamed('/products', arguments: ProductListArgs(title: s.title ?? 'Products', query: query.cleared()));
  }

  @override
  Widget build(BuildContext context) {
    final s = widget.section;
    return FutureBuilder<ProductPage>(
      future: _future,
      builder: (context, snap) {
        if (snap.connectionState != ConnectionState.done) {
          return const SizedBox(height: 120, child: Center(child: CircularProgressIndicator()));
        }
        if (snap.hasError) {
          final err = snap.error;
          return ErrorView(
            message: err is ApiException ? err.message : 'Could not load ${s.title ?? 'products'}',
            onRetry: () => setState(
              () => _future = context.read<CatalogRepository>().products(sectionQuery(s)),
            ),
          );
        }
        final items = snap.data?.items ?? const <ProductCard>[];
        if (items.isEmpty) return const SizedBox.shrink();
        final isFlash = s.type == HomeSectionType.flashDeal;
        return Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            SectionHeader(
              title: isFlash ? '⚡ ${s.title ?? 'Flash deal'}' : (s.title ?? ''),
              trailing: isFlash ? FlashCountdown(endsAt: s.endsAt ?? endOfToday(DateTime.now())) : null,
              onViewAll: _viewAll,
            ),
            if (s.type == HomeSectionType.productGrid) _StaticGrid(products: items) else ProductCarousel(products: items),
          ],
        );
      },
    );
  }
}

/// Non-scrolling 2-column grid for use inside the home scroll view.
class _StaticGrid extends StatelessWidget {
  const _StaticGrid({required this.products});
  final List<ProductCard> products;

  @override
  Widget build(BuildContext context) => GridView.builder(
        shrinkWrap: true,
        physics: const NeverScrollableScrollPhysics(),
        padding: const EdgeInsets.symmetric(horizontal: 12),
        gridDelegate: kProductGridDelegate,
        itemCount: products.length,
        itemBuilder: (context, i) => ProductTile(product: products[i]),
      );
}
