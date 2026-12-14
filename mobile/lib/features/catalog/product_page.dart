import 'package:flutter/material.dart';
import 'package:flutter_bloc/flutter_bloc.dart';

import 'package:shecozy_app/core/api.dart';
import 'package:shecozy_app/core/models.dart';
import 'package:shecozy_app/features/cart/cart_bloc.dart';

/// Product detail: image, variant picker, add-to-cart.
class ProductPage extends StatefulWidget {
  const ProductPage({super.key, required this.api, required this.slug});
  final ApiClient api;
  final String slug;

  @override
  State<ProductPage> createState() => _ProductPageState();
}

class _ProductPageState extends State<ProductPage> {
  late Future<ProductDetail> _future;
  int? _selectedVariant;
  int _qty = 1;

  @override
  void initState() {
    super.initState();
    _future = _load();
  }

  Future<ProductDetail> _load() async {
    final data = await widget.api.get('/products/${widget.slug}') as Map<String, dynamic>;
    final product = ProductDetail.fromJson(data);
    if (mounted) {
      setState(() {
        final first = product.variants.where((v) => v.available > 0).toList();
        _selectedVariant = first.isEmpty ? null : first.first.id;
      });
    }
    return product;
  }

  void _addToCart(ProductDetail product) {
    final variant = product.variants.where((v) => v.id == _selectedVariant).toList();
    if (variant.isEmpty) return;
    final v = variant.first;
    context.read<CartBloc>().add(CartItemAdded(CartLine(
          variantId: v.id,
          title: '${product.name} ${v.label}'.trim(),
          price: v.price,
          qty: _qty,
        )));
    ScaffoldMessenger.of(context)
      ..hideCurrentSnackBar()
      ..showSnackBar(const SnackBar(content: Text('Added to cart')));
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Product')),
      body: FutureBuilder<ProductDetail>(
        future: _future,
        builder: (context, snap) {
          if (snap.connectionState != ConnectionState.done) {
            return const Center(child: CircularProgressIndicator());
          }
          if (snap.hasError || !snap.hasData) {
            return Center(child: Text('Could not load product: ${snap.error}'));
          }
          final product = snap.data!;
          return Column(
            children: [
              Expanded(
                child: ListView(
                  children: [
                    if (product.imageUrls.isNotEmpty)
                      SizedBox(
                        height: 300,
                        child: PageView(
                          children: [
                            for (final url in product.imageUrls)
                              Image.network(url, fit: BoxFit.cover),
                          ],
                        ),
                      )
                    else
                      Container(
                        height: 220,
                        color: const Color(0xFFF5E3E8),
                        child: const Icon(Icons.checkroom, size: 64),
                      ),
                    Padding(
                      padding: const EdgeInsets.all(16),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(product.name,
                              style: Theme.of(context).textTheme.titleLarge),
                          const SizedBox(height: 8),
                          Text('In stock', style: TextStyle(
                            color: product.inStock ? Colors.green.shade700 : Colors.red,
                          )),
                          const SizedBox(height: 16),
                          if (product.variants.length > 1) ...[
                            const Text('Size'),
                            const SizedBox(height: 4),
                            Wrap(
                              spacing: 8,
                              children: [
                                for (final v in product.variants)
                                  ChoiceChip(
                                    label: Text(v.label.isEmpty ? 'Default' : v.label),
                                    selected: _selectedVariant == v.id,
                                    onSelected: v.available > 0
                                        ? (_) => setState(() => _selectedVariant = v.id)
                                        : null,
                                  ),
                              ],
                            ),
                          ],
                          const SizedBox(height: 16),
                          Row(
                            children: [
                              const Text('Qty'),
                              IconButton(
                                icon: const Icon(Icons.remove_circle_outline),
                                onPressed: _qty > 1 ? () => setState(() => _qty--) : null,
                              ),
                              Text('$_qty'),
                              IconButton(
                                icon: const Icon(Icons.add_circle_outline),
                                onPressed:
                                    _qty < CartBloc.maxQty ? () => setState(() => _qty++) : null,
                              ),
                            ],
                          ),
                        ],
                      ),
                    ),
                  ],
                ),
              ),
              SafeArea(
                child: Padding(
                  padding: const EdgeInsets.all(16),
                  child: FilledButton(
                    onPressed: product.inStock && _selectedVariant != null
                        ? () => _addToCart(product)
                        : null,
                    child: const Text('Add to cart'),
                  ),
                ),
              ),
            ],
          );
        },
      ),
    );
  }
}
