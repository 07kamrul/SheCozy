import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:material_ui/material_ui.dart';

import 'package:shecozy_app/core/widgets/shecozy_chrome.dart';
import 'package:shecozy_app/data/catalog_repository.dart';
import 'package:shecozy_app/features/catalog/product_list_cubit.dart';
import 'package:shecozy_app/features/catalog/product_list_page.dart';

/// `/collections/<slug>`: the products of a campaign.
class CollectionPage extends StatelessWidget {
  const CollectionPage({super.key, required this.slug});
  final String slug;

  @override
  Widget build(BuildContext context) => BlocProvider(
        create: (context) => ProductListCubit.collection(context.read<CatalogRepository>(), slug)..load(),
        child: Scaffold(
          appBar: AppBar(
            leading: const SheCozyBackButton(),
            title: BlocSelector<ProductListCubit, ProductListState, String?>(
              selector: (state) => state.title,
              builder: (_, title) => Text(title ?? 'Collection', overflow: TextOverflow.ellipsis),
            ),
          ),
          body: const ProductListView(canFilter: false),
        ),
      );
}
