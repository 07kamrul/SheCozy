import 'package:material_ui/material_ui.dart';
import 'package:flutter_bloc/flutter_bloc.dart';

import 'package:shecozy_app/app/theme.dart';
import 'package:shecozy_app/core/models.dart';
import 'package:shecozy_app/core/widgets/common.dart';
import 'package:shecozy_app/core/widgets/shecozy_chrome.dart';
import 'package:shecozy_app/data/catalog_repository.dart';
import 'package:shecozy_app/features/catalog/product_list_page.dart';

/// Categories tab: Stitch "All products" card + expandable category accordions.
class CategoriesPage extends StatelessWidget {
  const CategoriesPage({super.key});

  @override
  Widget build(BuildContext context) {
    final repo = context.read<CatalogRepository>();
    final cs = Theme.of(context).colorScheme;
    return Scaffold(
      appBar: AppBar(
        title: const Text('Categories'),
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
      body: AsyncLoader<List<Category>>(
        load: repo.categories,
        builder: (context, tree, reload) {
          if (tree.isEmpty) return const EmptyView(message: 'No categories yet.');
          return RefreshIndicator(
            onRefresh: () async {
              await repo.categories(refresh: true);
              await reload();
            },
            child: ListView(
              physics: const AlwaysScrollableScrollPhysics(),
              padding: const EdgeInsets.fromLTRB(16, 16, 16, 24),
              children: [
                SheCozyCard(
                  padding: const EdgeInsets.all(14),
                  onTap: () => Navigator.of(context).pushNamed(
                    '/products',
                    arguments: const ProductListArgs(title: 'All products', query: ProductQuery()),
                  ),
                  child: Row(
                    children: [
                      Container(
                        width: 44,
                        height: 44,
                        decoration: BoxDecoration(
                          color: cs.primary,
                          borderRadius: BorderRadius.circular(12),
                        ),
                        child: Icon(Icons.apps_rounded, color: cs.onPrimary),
                      ),
                      const SizedBox(width: 14),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text('All products', style: Theme.of(context).textTheme.titleMedium),
                            const SizedBox(height: 2),
                            Text(
                              'Browse all curated styles in stock',
                              style: Theme.of(context).textTheme.bodySmall,
                            ),
                          ],
                        ),
                      ),
                      Icon(Icons.chevron_right, color: cs.onSurfaceVariant),
                    ],
                  ),
                ),
                const SizedBox(height: 12),
                for (var i = 0; i < tree.length; i++) ...[
                  CategoryNodeTile(category: tree[i], initiallyExpanded: i == 0 && tree[i].children.isNotEmpty),
                  const SizedBox(height: 10),
                ],
              ],
            ),
          );
        },
      ),
    );
  }
}

/// One tree node; parents expand to show a 2-column subcategory grid, leaves open the listing.
class CategoryNodeTile extends StatelessWidget {
  const CategoryNodeTile({
    super.key,
    required this.category,
    this.depth = 0,
    this.initiallyExpanded = false,
  });

  final Category category;
  final int depth;
  final bool initiallyExpanded;

  void _open(BuildContext context) => Navigator.of(context).pushNamed('/category/${category.slug}');

  @override
  Widget build(BuildContext context) {
    final cs = Theme.of(context).colorScheme;
    final theme = Theme.of(context);
    final thumb = ClipRRect(
      borderRadius: BorderRadius.circular(12),
      child: SizedBox.square(dimension: 48, child: NetImage(category.imageUrl, icon: Icons.category_outlined)),
    );

    if (category.children.isEmpty) {
      return SheCozyCard(
        padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
        onTap: () => _open(context),
        child: Row(
          children: [
            if (depth == 0) ...[thumb, const SizedBox(width: 14)],
            Expanded(child: Text(category.name, style: theme.textTheme.titleMedium)),
            Icon(Icons.chevron_right, color: cs.onSurfaceVariant),
          ],
        ),
      );
    }

    return SheCozyCard(
      padding: EdgeInsets.zero,
      child: Theme(
        data: theme.copyWith(dividerColor: Colors.transparent),
        child: ExpansionTile(
          initiallyExpanded: initiallyExpanded,
          tilePadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 6),
          childrenPadding: const EdgeInsets.fromLTRB(14, 0, 14, 14),
          leading: depth == 0 ? thumb : null,
          title: Text(category.name, style: theme.textTheme.titleMedium),
          subtitle: Text(
            '${category.children.length} ${category.children.length == 1 ? 'subcategory' : 'subcategories'}',
            style: theme.textTheme.bodySmall,
          ),
          children: [
            GridView.count(
              crossAxisCount: 2,
              shrinkWrap: true,
              physics: const NeverScrollableScrollPhysics(),
              mainAxisSpacing: 8,
              crossAxisSpacing: 8,
              childAspectRatio: 2.8,
              children: [
                _SubcategoryChip(
                  label: 'All ${category.name}',
                  highlighted: true,
                  onTap: () => _open(context),
                ),
                for (final child in category.children)
                  _SubcategoryChip(
                    label: child.name,
                    onTap: () => Navigator.of(context).pushNamed('/category/${child.slug}'),
                  ),
              ],
            ),
          ],
        ),
      ),
    );
  }
}

class _SubcategoryChip extends StatelessWidget {
  const _SubcategoryChip({required this.label, required this.onTap, this.highlighted = false});
  final String label;
  final VoidCallback onTap;
  final bool highlighted;

  @override
  Widget build(BuildContext context) {
    final cs = Theme.of(context).colorScheme;
    return Material(
      color: highlighted ? cs.secondaryContainer.withValues(alpha: 0.55) : cs.surfaceContainerLow,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(12),
        side: BorderSide(color: highlighted ? context.cozy.highlightBorder : context.cozy.cardBorder),
      ),
      child: InkWell(
        borderRadius: BorderRadius.circular(12),
        onTap: onTap,
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 12),
          child: Row(
            children: [
              Expanded(
                child: Text(
                  label,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: Theme.of(context).textTheme.labelMedium?.copyWith(
                        color: highlighted ? cs.primary : cs.onSurface,
                        fontWeight: highlighted ? FontWeight.w600 : FontWeight.w500,
                      ),
                ),
              ),
              Icon(Icons.chevron_right, size: 16, color: cs.onSurfaceVariant),
            ],
          ),
        ),
      ),
    );
  }
}

/// `/category/<slug>`: listing scoped to a category, titled from the cached tree.
class CategoryProductsPage extends StatelessWidget {
  const CategoryProductsPage({super.key, required this.slug});
  final String slug;

  @override
  Widget build(BuildContext context) {
    return FutureBuilder<List<Category>>(
      future: context.read<CatalogRepository>().categories(),
      builder: (context, snap) {
        final match = Category.flatten(snap.data ?? const []).where((c) => c.slug == slug).firstOrNull;
        return ProductListPage(
          key: ValueKey(slug),
          title: match?.name ?? 'Products',
          query: ProductQuery(category: slug),
        );
      },
    );
  }
}
