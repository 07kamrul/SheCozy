import 'package:material_ui/material_ui.dart';
import 'package:flutter_bloc/flutter_bloc.dart';

import 'package:shecozy_app/core/models.dart';
import 'package:shecozy_app/core/widgets/common.dart';
import 'package:shecozy_app/data/catalog_repository.dart';
import 'package:shecozy_app/features/catalog/product_list_page.dart';

/// Categories tab: the full category tree with expandable children.
class CategoriesPage extends StatelessWidget {
  const CategoriesPage({super.key});

  @override
  Widget build(BuildContext context) {
    final repo = context.read<CatalogRepository>();
    return Scaffold(
      appBar: AppBar(
        title: const Text('Categories'),
        actions: [
          IconButton(
            tooltip: 'Search',
            icon: const Icon(Icons.search),
            onPressed: () => Navigator.of(context).pushNamed('/search'),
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
              children: [
                ListTile(
                  leading: const Icon(Icons.grid_view),
                  title: const Text('All products'),
                  onTap: () => Navigator.of(context).pushNamed(
                    '/products',
                    arguments: const ProductListArgs(title: 'All products', query: ProductQuery()),
                  ),
                ),
                for (final c in tree) CategoryNodeTile(category: c),
              ],
            ),
          );
        },
      ),
    );
  }
}

/// One tree node; parents expand, leaves open the listing.
class CategoryNodeTile extends StatelessWidget {
  const CategoryNodeTile({super.key, required this.category, this.depth = 0});
  final Category category;
  final int depth;

  void _open(BuildContext context) => Navigator.of(context).pushNamed('/category/${category.slug}');

  @override
  Widget build(BuildContext context) {
    final leading = depth == 0
        ? ClipOval(child: SizedBox.square(dimension: 40, child: NetImage(category.imageUrl, icon: Icons.category)))
        : null;
    final indent = EdgeInsets.only(left: 16.0 + depth * 16, right: 16);
    if (category.children.isEmpty) {
      return ListTile(contentPadding: indent, leading: leading, title: Text(category.name), onTap: () => _open(context));
    }
    return ExpansionTile(
      tilePadding: indent,
      leading: leading,
      title: Text(category.name),
      children: [
        ListTile(
          contentPadding: EdgeInsets.only(left: 32.0 + depth * 16),
          title: Text('All ${category.name}'),
          onTap: () => _open(context),
        ),
        for (final child in category.children) CategoryNodeTile(category: child, depth: depth + 1),
      ],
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
