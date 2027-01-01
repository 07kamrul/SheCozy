import 'package:material_ui/material_ui.dart';
import 'package:flutter_bloc/flutter_bloc.dart';

import 'package:shecozy_app/core/load_status.dart';
import 'package:shecozy_app/core/models.dart';
import 'package:shecozy_app/core/widgets/common.dart';
import 'package:shecozy_app/core/widgets/product_tile.dart';
import 'package:shecozy_app/core/widgets/shecozy_chrome.dart';
import 'package:shecozy_app/data/catalog_repository.dart';
import 'package:shecozy_app/features/catalog/filter_sheet.dart';
import 'package:shecozy_app/features/catalog/product_list_cubit.dart';

const double kListScrollThreshold = 600;

/// Route arguments for `/products`.
class ProductListArgs {
  const ProductListArgs({required this.title, required this.query});
  final String title;
  final ProductQuery query;
}

/// Filterable, sortable, infinitely scrolling product listing.
class ProductListPage extends StatelessWidget {
  const ProductListPage({super.key, required this.title, required this.query});
  final String title;
  final ProductQuery query;

  @override
  Widget build(BuildContext context) {
    return BlocProvider(
      create: (context) => ProductListCubit(context.read<CatalogRepository>(), query)..load(),
      child: Scaffold(
        appBar: AppBar(
          leading: const SheCozyBackButton(),
          title: Text(title),
          actions: [
            Padding(
              padding: const EdgeInsets.only(right: 12),
              child: SheCozyIconButton(
                tooltip: 'Search',
                icon: Icons.search,
                onPressed: () => Navigator.of(context).pushNamed('/search'),
              ),
            ),
          ],
        ),
        body: const ProductListView(),
      ),
    );
  }
}

/// Body of a listing: filter/sort bar plus results. Needs a [ProductListCubit] above it.
class ProductListView extends StatelessWidget {
  const ProductListView({super.key, this.canFilter = true});

  /// Collections have no filters and no sorting.
  final bool canFilter;

  Future<void> _openFilters(BuildContext context) async {
    final cubit = context.read<ProductListCubit>();
    final next = await FilterSheet.show(context, cubit.state.query, cubit.state.facets);
    if (next != null) await cubit.applyQuery(next);
  }

  Future<void> _openSort(BuildContext context) async {
    final cubit = context.read<ProductListCubit>();
    final sort = await showSortSheet(context, cubit.state.query.sort);
    if (sort != null) await cubit.setSort(sort);
  }

  @override
  Widget build(BuildContext context) {
    return BlocBuilder<ProductListCubit, ProductListState>(
      builder: (context, state) {
        final cubit = context.read<ProductListCubit>();
        final filters = state.query.activeFilterCount;
        return Column(
          children: [
            Padding(
              padding: const EdgeInsets.fromLTRB(16, 10, 16, 8),
              child: Row(
                children: [
                  Expanded(
                    child: Text(
                      state.status == LoadStatus.success ? '${state.total} products' : '',
                      style: Theme.of(context).textTheme.bodySmall?.copyWith(
                            fontFeatures: const [FontFeature.tabularFigures()],
                          ),
                    ),
                  ),
                  if (canFilter) ...[
                    OutlinedButton.icon(
                      style: OutlinedButton.styleFrom(
                        minimumSize: const Size(0, 36),
                        padding: const EdgeInsets.symmetric(horizontal: 12),
                      ),
                      onPressed: () => _openSort(context),
                      icon: const Icon(Icons.sort, size: 16),
                      label: Text(state.query.sort.label),
                    ),
                    const SizedBox(width: 8),
                    OutlinedButton.icon(
                      style: OutlinedButton.styleFrom(
                        minimumSize: const Size(0, 36),
                        padding: const EdgeInsets.symmetric(horizontal: 12),
                      ),
                      onPressed: () => _openFilters(context),
                      icon: Badge(
                        isLabelVisible: filters > 0,
                        label: Text('$filters'),
                        child: const Icon(Icons.tune, size: 16),
                      ),
                      label: const Text('Filter'),
                    ),
                  ],
                ],
              ),
            ),
            Expanded(child: _results(context, state, cubit)),
          ],
        );
      },
    );
  }

  Widget _results(BuildContext context, ProductListState state, ProductListCubit cubit) {
    switch (state.status) {
      case LoadStatus.initial:
      case LoadStatus.loading:
        return const Center(child: CircularProgressIndicator());
      case LoadStatus.failure:
        return ErrorView(message: state.error ?? 'Could not load products', onRetry: cubit.load);
      case LoadStatus.success:
        if (state.items.isEmpty) {
          return EmptyView(
            message: canFilter ? 'No products match these filters.' : 'No products here yet.',
            icon: Icons.search_off,
            action: state.query.activeFilterCount > 0
                ? OutlinedButton(
                    onPressed: () => cubit.applyQuery(state.query.cleared()),
                    child: const Text('Clear filters'),
                  )
                : null,
          );
        }
        return NotificationListener<ScrollNotification>(
          onNotification: (n) {
            if (n.metrics.extentAfter < kListScrollThreshold) cubit.loadMore();
            return false;
          },
          child: RefreshIndicator(
            onRefresh: cubit.load,
            child: CustomScrollView(
              physics: const AlwaysScrollableScrollPhysics(),
              slivers: [
                const SliverToBoxAdapter(child: SizedBox(height: 4)),
                ProductSliverGrid(products: state.items),
                SliverToBoxAdapter(
                  child: Padding(
                    padding: const EdgeInsets.all(16),
                    child: Center(
                      child: state.isLoadingMore
                          ? const CircularProgressIndicator()
                          : (state.hasMore ? const SizedBox(height: 24) : const Text("You've seen it all")),
                    ),
                  ),
                ),
              ],
            ),
          ),
        );
    }
  }
}
