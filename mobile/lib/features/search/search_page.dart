import 'package:material_ui/material_ui.dart';
import 'package:flutter_bloc/flutter_bloc.dart';

import 'package:shecozy_app/core/models.dart';
import 'package:shecozy_app/core/widgets/common.dart';
import 'package:shecozy_app/core/widgets/shecozy_chrome.dart';
import 'package:shecozy_app/data/catalog_repository.dart';
import 'package:shecozy_app/features/catalog/product_list_cubit.dart';
import 'package:shecozy_app/features/catalog/product_list_page.dart' show ProductListView;
import 'package:shecozy_app/features/search/search_cubit.dart';

/// Search: debounced suggestions while typing; submitting shows full results.
class SearchPage extends StatelessWidget {
  const SearchPage({super.key, this.debounce = kSuggestDebounce});
  final Duration debounce;

  @override
  Widget build(BuildContext context) => BlocProvider(
        create: (context) => SearchCubit(context.read<CatalogRepository>(), debounce: debounce),
        child: const _SearchView(),
      );
}

class _SearchView extends StatefulWidget {
  const _SearchView();

  @override
  State<_SearchView> createState() => _SearchViewState();
}

class _SearchViewState extends State<_SearchView> {
  final _controller = TextEditingController();
  ProductListCubit? _results;

  @override
  void dispose() {
    _controller.dispose();
    _results?.close();
    super.dispose();
  }

  void _submit(String raw) {
    final q = raw.trim();
    if (q.isEmpty) return;
    FocusScope.of(context).unfocus();
    _results?.close();
    setState(() {
      _results = ProductListCubit(context.read<CatalogRepository>(), ProductQuery(q: q))..load();
    });
  }

  void _onChanged(String value) {
    if (_results != null) {
      _results?.close();
      setState(() => _results = null);
    }
    context.read<SearchCubit>().onQueryChanged(value);
  }

  @override
  Widget build(BuildContext context) {
    final results = _results;
    return Scaffold(
      appBar: AppBar(
        leading: const SheCozyBackButton(),
        titleSpacing: 8,
        title: TextField(
          key: const Key('search-field'),
          controller: _controller,
          autofocus: true,
          textInputAction: TextInputAction.search,
          decoration: InputDecoration(
            hintText: 'Search bras, nighties, brands…',
            contentPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
            border: OutlineInputBorder(borderRadius: BorderRadius.circular(999)),
            enabledBorder: OutlineInputBorder(
              borderRadius: BorderRadius.circular(999),
              borderSide: BorderSide(color: Theme.of(context).colorScheme.outlineVariant),
            ),
            suffixIcon: IconButton(
              tooltip: 'Clear',
              icon: const Icon(Icons.close, size: 18),
              onPressed: () {
                _controller.clear();
                _onChanged('');
              },
            ),
          ),
          onChanged: _onChanged,
          onSubmitted: _submit,
        ),
        actions: [
          Padding(
            padding: const EdgeInsets.only(right: 12),
            child: SheCozyIconButton(
              tooltip: 'Search by image',
              icon: Icons.photo_camera_outlined,
              onPressed: () => Navigator.of(context).pushNamed('/image-search'),
            ),
          ),
        ],
      ),
      body: results != null
          ? BlocProvider.value(value: results, child: const ProductListView())
          : _Suggestions(onSearch: (q) {
              _controller.text = q;
              _submit(q);
            }),
    );
  }
}

class _Suggestions extends StatelessWidget {
  const _Suggestions({required this.onSearch});
  final ValueChanged<String> onSearch;

  @override
  Widget build(BuildContext context) {
    return BlocBuilder<SearchCubit, SearchState>(
      builder: (context, state) {
        final error = state.error;
        if (state.query.length < kMinSuggestLength) {
          const quickPicks = ['Cotton bra', 'Nursing bra', 'Satin robe', 'Shapewear'];
          return Center(
            child: Padding(
              padding: const EdgeInsets.all(24),
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Container(
                    width: 60,
                    height: 60,
                    decoration: BoxDecoration(
                      color: Theme.of(context).colorScheme.surfaceContainerLow,
                      shape: BoxShape.circle,
                    ),
                    child: Icon(Icons.search, size: 28, color: Theme.of(context).colorScheme.primary),
                  ),
                  const SizedBox(height: 12),
                  const Text('Type at least 2 letters to search.', textAlign: TextAlign.center),
                  const SizedBox(height: 16),
                  Wrap(
                    spacing: 8,
                    runSpacing: 8,
                    alignment: WrapAlignment.center,
                    children: [
                      for (final q in quickPicks)
                        ActionChip(
                          label: Text(q),
                          onPressed: () => onSearch(q),
                        ),
                    ],
                  ),
                ],
              ),
            ),
          );
        }
        if (error != null) return ErrorView(message: error);
        final s = state.suggestions;
        return ListView(
          children: [
            if (state.isLoading) const LinearProgressIndicator(),
            ListTile(
              leading: const Icon(Icons.search),
              title: Text('Search for "${state.query}"'),
              onTap: () => onSearch(state.query),
            ),
            for (final c in s.categories)
              ListTile(
                leading: const Icon(Icons.category_outlined),
                title: Text(c.name),
                subtitle: const Text('Category'),
                onTap: () => Navigator.of(context).pushNamed('/category/${c.slug}'),
              ),
            for (final p in s.products)
              ListTile(
                leading: SizedBox.square(dimension: 44, child: NetImage(p.imageUrl)),
                title: Text(p.name),
                subtitle: p.price == null ? null : Text(taka(p.price!)),
                onTap: () => Navigator.of(context).pushNamed('/product/${p.slug}'),
              ),
            if (!state.isLoading && s.isEmpty)
              const Padding(padding: EdgeInsets.all(16), child: Text('No suggestions. Press search to see all results.')),
          ],
        );
      },
    );
  }
}
