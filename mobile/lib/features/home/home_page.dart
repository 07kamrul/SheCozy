import 'package:material_ui/material_ui.dart';
import 'package:flutter_bloc/flutter_bloc.dart';

import 'package:shecozy_app/app/theme.dart';
import 'package:shecozy_app/core/load_status.dart';
import 'package:shecozy_app/core/models.dart';
import 'package:shecozy_app/core/widgets/common.dart';
import 'package:shecozy_app/core/widgets/product_tile.dart';
import 'package:shecozy_app/core/widgets/shecozy_chrome.dart';
import 'package:shecozy_app/data/catalog_repository.dart';
import 'package:shecozy_app/features/catalog/product_list_cubit.dart';
import 'package:shecozy_app/features/home/home_cubit.dart';
import 'package:shecozy_app/features/home/home_sections.dart';

/// Pixels from the bottom at which "more to love" fetches the next page.
const double kInfiniteScrollThreshold = 600;
const int kMoreToLovePageSize = 20;

/// Home tab: admin-driven sections from `/home`, pull-to-refresh, infinite "more to love".
class HomePage extends StatelessWidget {
  const HomePage({super.key});

  @override
  Widget build(BuildContext context) {
    return BlocProvider(
      create: (context) => HomeCubit(context.read<CatalogRepository>())..load(),
      child: const _HomeView(),
    );
  }
}

class _HomeView extends StatefulWidget {
  const _HomeView();

  @override
  State<_HomeView> createState() => _HomeViewState();
}

class _HomeViewState extends State<_HomeView> {
  ProductListCubit? _more;

  @override
  void dispose() {
    _more?.close();
    super.dispose();
  }

  /// (Re)creates the "more to love" feed whenever home reloads.
  void _syncMore(HomeState state) {
    final section = state.payload.sections.where((s) => s.type == HomeSectionType.moreToLove).firstOrNull;
    _more?.close();
    _more = null;
    if (section == null) return;
    final query = ProductQuery(
      category: section.category,
      tag: section.tag,
      sort: SortKey.parse(section.sort ?? SortKey.bestSelling.apiValue),
      limit: kMoreToLovePageSize,
    );
    _more = ProductListCubit(context.read<CatalogRepository>(), query)..load();
  }

  bool _onScroll(ScrollNotification n) {
    if (n.metrics.extentAfter < kInfiniteScrollThreshold) _more?.loadMore();
    return false;
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: const Text('SheCozy'),
        actions: const [
          Padding(
            padding: EdgeInsets.only(right: 16),
            child: StatusPill(
              label: 'Plain-box COD',
              tone: StatusPillTone.success,
              icon: Icons.verified_user_outlined,
            ),
          ),
        ],
        bottom: PreferredSize(
          preferredSize: const Size.fromHeight(60),
          child: Padding(
            padding: const EdgeInsets.fromLTRB(16, 0, 16, 12),
            child: _SearchBarButton(onCamera: () => Navigator.of(context).pushNamed('/image-search')),
          ),
        ),
      ),
      body: BlocConsumer<HomeCubit, HomeState>(
        listenWhen: (a, b) => a.generation != b.generation,
        listener: (context, state) => setState(() => _syncMore(state)),
        builder: (context, state) {
          final cubit = context.read<HomeCubit>();
          if (state.status == LoadStatus.initial || state.status == LoadStatus.loading) {
            return ListView(
              padding: const EdgeInsets.all(16),
              children: const [
                SheCozySkeletonBox(height: 170, borderRadius: 20),
                SizedBox(height: 20),
                SheCozySkeletonBox(width: 160, height: 22),
                SizedBox(height: 14),
                Row(
                  children: [
                    Expanded(child: SheCozySkeletonBox(height: 240, borderRadius: 18)),
                    SizedBox(width: 14),
                    Expanded(child: SheCozySkeletonBox(height: 240, borderRadius: 18)),
                  ],
                ),
                SizedBox(height: 14),
                Row(
                  children: [
                    Expanded(child: SheCozySkeletonBox(height: 240, borderRadius: 18)),
                    SizedBox(width: 14),
                    Expanded(child: SheCozySkeletonBox(height: 240, borderRadius: 18)),
                  ],
                ),
              ],
            );
          }
          if (state.status == LoadStatus.failure) {
            return ErrorView(message: state.error ?? 'Could not load the home page.', onRetry: cubit.load);
          }
          return NotificationListener<ScrollNotification>(
            onNotification: _onScroll,
            child: RefreshIndicator(
              onRefresh: cubit.load,
              child: CustomScrollView(
                key: const PageStorageKey('home'),
                physics: const AlwaysScrollableScrollPhysics(),
                slivers: [..._buildSlivers(state), const SliverToBoxAdapter(child: SizedBox(height: 24))],
              ),
            ),
          );
        },
      ),
    );
  }

  List<Widget> _buildSlivers(HomeState state) {
    final payload = state.payload;
    final hasSliderSection = payload.sections.any((s) => s.type == HomeSectionType.bannerSlider);
    final gen = state.generation;
    Widget box(Widget child) => SliverToBoxAdapter(child: child);
    return [
      if (!hasSliderSection) box(BannerCarousel(banners: payload.banners)),
      if (payload.sideBanners.isNotEmpty) box(SideBanners(banners: payload.sideBanners)),
      if (payload.sections.isEmpty) box(CategoryTiles(categories: state.tileCategories)),
      for (final s in payload.sections)
        ...switch (s.type) {
          HomeSectionType.bannerSlider => [box(BannerCarousel(banners: payload.banners))],
          HomeSectionType.categoryTiles => [
              box(CategoryTiles(categories: state.tileCategories.take(s.limit ?? 20).toList(), title: s.title)),
            ],
          HomeSectionType.flashDeal ||
          HomeSectionType.productGrid ||
          HomeSectionType.productCarousel =>
            [box(ProductSection(key: ValueKey('section-${s.id}-$gen'), section: s))],
          HomeSectionType.moreToLove => _moreSlivers(s),
          HomeSectionType.unknown => const <Widget>[],
        },
    ];
  }

  List<Widget> _moreSlivers(HomeSection section) {
    final more = _more;
    if (more == null) return const [];
    return [
      SliverToBoxAdapter(child: SectionHeader(title: section.title ?? 'More to love')),
      BlocBuilder<ProductListCubit, ProductListState>(
        bloc: more,
        builder: (context, s) {
          if (s.status == LoadStatus.failure) {
            return SliverToBoxAdapter(child: ErrorView(message: s.error ?? 'Could not load products', onRetry: more.load));
          }
          if (s.items.isEmpty) {
            return const SliverToBoxAdapter(
              child: Padding(padding: EdgeInsets.all(24), child: Center(child: CircularProgressIndicator())),
            );
          }
          return SliverMainAxisGroup(slivers: [
            ProductSliverGrid(products: s.items),
            if (s.isLoadingMore)
              const SliverToBoxAdapter(
                child: Padding(padding: EdgeInsets.all(16), child: Center(child: CircularProgressIndicator())),
              ),
          ]);
        },
      ),
    ];
  }
}

/// Tappable faux search field that opens the search screen.
class _SearchBarButton extends StatelessWidget {
  const _SearchBarButton({required this.onCamera});
  final VoidCallback onCamera;

  @override
  Widget build(BuildContext context) {
    final cs = Theme.of(context).colorScheme;
    return Material(
      color: cs.surfaceContainerLow,
      shape: StadiumBorder(side: BorderSide(color: context.cozy.cardBorder)),
      child: InkWell(
        customBorder: const StadiumBorder(),
        onTap: () => Navigator.of(context).pushNamed('/search'),
        child: SizedBox(
          height: 44,
          child: Row(
            children: [
              const SizedBox(width: 14),
              Icon(Icons.search, size: 20, color: cs.onSurfaceVariant),
              const SizedBox(width: 10),
              Expanded(
                child: Text(
                  'Search bras, nighties, brands…',
                  style: Theme.of(context).textTheme.bodyMedium?.copyWith(color: cs.onSurfaceVariant),
                  overflow: TextOverflow.ellipsis,
                ),
              ),
              IconButton(
                tooltip: 'Search by image',
                icon: Icon(Icons.photo_camera_outlined, size: 20, color: cs.primary),
                onPressed: onCamera,
              ),
            ],
          ),
        ),
      ),
    );
  }
}
