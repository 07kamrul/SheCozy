import 'package:flutter/material.dart';

import 'package:shecozy_app/core/api.dart';
import 'package:shecozy_app/core/models.dart';

/// Order history for the signed-in customer; guests can track a code.
class OrdersPage extends StatefulWidget {
  const OrdersPage({super.key, required this.api});
  final ApiClient api;

  @override
  State<OrdersPage> createState() => _OrdersPageState();
}

class _OrdersPageState extends State<OrdersPage> {
  Future<List<OrderSummary>>? _future;
  final _trackCode = TextEditingController();
  Map<String, dynamic>? _tracked;

  @override
  void initState() {
    super.initState();
    _future = _load();
  }

  @override
  void dispose() {
    _trackCode.dispose();
    super.dispose();
  }

  Future<List<OrderSummary>> _load() async {
    final data = await widget.api.get('/me/orders') as List<dynamic>;
    return [for (final j in data) OrderSummary.fromJson(j as Map<String, dynamic>)];
  }

  Future<void> _track() async {
    final code = _trackCode.text.trim();
    if (code.isEmpty) return;
    try {
      final data = await widget.api.get('/orders/track', query: {'code': code}) as Map<String, dynamic>;
      setState(() => _tracked = data);
    } on ApiException catch (e) {
      setState(() => _tracked = {'error': e.message});
    }
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('My orders')),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          Row(
            children: [
              Expanded(
                child: TextField(
                  controller: _trackCode,
                  decoration: const InputDecoration(
                    labelText: 'Track by order code (e.g. SC100001)',
                    border: OutlineInputBorder(),
                    isDense: true,
                  ),
                ),
              ),
              const SizedBox(width: 8),
              FilledButton(onPressed: _track, child: const Text('Track')),
            ],
          ),
          if (_tracked != null) ...[
            const SizedBox(height: 12),
            Card(
              child: Padding(
                padding: const EdgeInsets.all(12),
                child: _tracked!.containsKey('error')
                    ? Text(_tracked!['error'] as String)
                    : Text('Status: ${_tracked!['status'] ?? '—'}'),
              ),
            ),
          ],
          const Divider(height: 32),
          FutureBuilder<List<OrderSummary>>(
            future: _future,
            builder: (context, snap) {
              if (snap.connectionState != ConnectionState.done) {
                return const Center(child: CircularProgressIndicator());
              }
              if (snap.hasError) {
                return Text('Sign in to see your order history.');
              }
              final orders = snap.data ?? [];
              if (orders.isEmpty) return const Text('No orders yet.');
              return Column(
                children: [
                  for (final o in orders)
                    ListTile(
                      title: Text(o.code),
                      subtitle: Text(o.createdAt),
                      trailing: Text(
                        '${o.status}\n${taka(o.grandTotal)}',
                        textAlign: TextAlign.right,
                      ),
                    ),
                ],
              );
            },
          ),
        ],
      ),
    );
  }
}
