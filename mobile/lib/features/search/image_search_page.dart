import 'package:material_ui/material_ui.dart';
import 'package:flutter/services.dart';
import 'package:flutter_bloc/flutter_bloc.dart';
import 'package:image_picker/image_picker.dart';

import 'package:shecozy_app/core/load_status.dart';
import 'package:shecozy_app/core/models.dart';
import 'package:shecozy_app/core/widgets/common.dart';
import 'package:shecozy_app/core/widgets/shecozy_chrome.dart';
import 'package:shecozy_app/data/catalog_repository.dart';

/// Max edge length sent to the server; keeps uploads small on mobile data.
const double kImageSearchMaxDimension = 1024;
const int kImageSearchQuality = 85;

/// Picks a photo; returns (bytes, filename) or null when cancelled.
typedef ImagePickFn = Future<({List<int> bytes, String name})?> Function(ImageSource source);

Future<({List<int> bytes, String name})?> _pickWithPlugin(ImageSource source) async {
  final file = await ImagePicker().pickImage(
    source: source,
    maxWidth: kImageSearchMaxDimension,
    maxHeight: kImageSearchMaxDimension,
    imageQuality: kImageSearchQuality,
  );
  if (file == null) return null;
  return (bytes: await file.readAsBytes(), name: file.name);
}

/// Visual search: camera/gallery photo → `POST /search/image` → similar products.
class ImageSearchPage extends StatefulWidget {
  const ImageSearchPage({super.key, this.pick = _pickWithPlugin});
  final ImagePickFn pick;

  @override
  State<ImageSearchPage> createState() => _ImageSearchPageState();
}

class _ImageSearchPageState extends State<ImageSearchPage> {
  LoadStatus _status = LoadStatus.initial;
  List<ProductSuggestion> _matches = const [];
  List<int>? _preview;
  String? _error;

  Future<void> _search(ImageSource source) async {
    final repo = context.read<CatalogRepository>();
    try {
      final picked = await widget.pick(source);
      if (picked == null || !mounted) return;
      setState(() {
        _status = LoadStatus.loading;
        _preview = picked.bytes;
        _error = null;
      });
      final matches = await repo.imageSearch(picked.bytes, picked.name);
      if (!mounted) return;
      setState(() {
        _status = LoadStatus.success;
        _matches = matches;
      });
    } on PlatformException {
      _fail('Camera or photo access was denied. You can allow it in Settings.');
    } on Exception catch (e) {
      _fail(friendlyError(e));
    }
  }

  void _fail(String message) {
    if (!mounted) return;
    setState(() {
      _status = LoadStatus.failure;
      _error = message;
    });
  }

  @override
  Widget build(BuildContext context) {
    final preview = _preview;
    final cs = Theme.of(context).colorScheme;
    return Scaffold(
      appBar: AppBar(
        leading: const SheCozyBackButton(),
        title: const Text('Search by image'),
      ),
      body: ListView(
        padding: const EdgeInsets.all(16),
        children: [
          SheCozyCard(
            color: cs.surfaceContainerLowest,
            padding: const EdgeInsets.all(20),
            child: Column(
              children: [
                Container(
                  width: 56,
                  height: 56,
                  decoration: BoxDecoration(color: cs.secondaryContainer, shape: BoxShape.circle),
                  child: Icon(Icons.photo_camera_outlined, color: cs.onSecondaryContainer, size: 26),
                ),
                const SizedBox(height: 12),
                Text('Find similar styles', style: Theme.of(context).textTheme.titleLarge),
                const SizedBox(height: 6),
                Text(
                  'Take or choose a photo of an item to find similar products.',
                  textAlign: TextAlign.center,
                  style: Theme.of(context).textTheme.bodyMedium?.copyWith(color: cs.onSurfaceVariant),
                ),
                const SizedBox(height: 16),
                Row(
                  children: [
                    Expanded(
                      child: FilledButton.icon(
                        onPressed: _status == LoadStatus.loading ? null : () => _search(ImageSource.camera),
                        icon: const Icon(Icons.photo_camera, size: 18),
                        label: const Text('Camera'),
                      ),
                    ),
                    const SizedBox(width: 12),
                    Expanded(
                      child: OutlinedButton.icon(
                        onPressed: _status == LoadStatus.loading ? null : () => _search(ImageSource.gallery),
                        icon: const Icon(Icons.photo_library_outlined, size: 18),
                        label: const Text('Gallery'),
                      ),
                    ),
                  ],
                ),
              ],
            ),
          ),
          const SizedBox(height: 12),
          const DiscreetTrustBanner(
            icon: Icons.lock_outline,
            text: 'Your photos are used only to match products and are never saved or shared.',
          ),
          if (preview != null) ...[
            const SizedBox(height: 16),
            ClipRRect(
              borderRadius: BorderRadius.circular(16),
              child: Image.memory(Uint8List.fromList(preview), height: 180, fit: BoxFit.cover),
            ),
          ],
          const SizedBox(height: 16),
          ..._results(),
        ],
      ),
    );
  }

  List<Widget> _results() => switch (_status) {
        LoadStatus.initial => const [],
        LoadStatus.loading => const [Center(child: CircularProgressIndicator())],
        LoadStatus.failure => [ErrorView(message: _error ?? 'Image search failed.')],
        LoadStatus.success when _matches.isEmpty => const [
            EmptyView(message: 'No similar products found. Try another photo.', icon: Icons.image_search),
          ],
        LoadStatus.success => [
            Text('${_matches.length} similar products', style: Theme.of(context).textTheme.titleMedium),
            for (final m in _matches)
              ListTile(
                contentPadding: EdgeInsets.zero,
                leading: SizedBox.square(dimension: 56, child: NetImage(m.imageUrl)),
                title: Text(m.name),
                subtitle: m.price == null ? null : Text(taka(m.price!)),
                trailing: const Icon(Icons.chevron_right),
                onTap: () => Navigator.of(context).pushNamed('/product/${m.slug}'),
              ),
          ],
      };
}
