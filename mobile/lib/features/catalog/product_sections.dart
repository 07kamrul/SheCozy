import 'package:material_ui/material_ui.dart';
import 'package:flutter_bloc/flutter_bloc.dart';

import 'package:shecozy_app/core/api.dart';
import 'package:shecozy_app/core/models.dart';
import 'package:shecozy_app/core/widgets/common.dart';
import 'package:shecozy_app/core/widgets/product_tile.dart';
import 'package:shecozy_app/data/catalog_repository.dart';

/// Keeps the gallery from filling the whole screen on tablets / landscape.
const double kGalleryMaxHeight = 420;

/// Swipeable gallery with a page indicator.
class ProductGallery extends StatefulWidget {
  const ProductGallery({super.key, required this.imageUrls});
  final List<String> imageUrls;

  @override
  State<ProductGallery> createState() => _ProductGalleryState();
}

class _ProductGalleryState extends State<ProductGallery> {
  int _index = 0;

  @override
  Widget build(BuildContext context) {
    final urls = widget.imageUrls;
    final height = (MediaQuery.sizeOf(context).width).clamp(0.0, kGalleryMaxHeight);
    return SizedBox(
      height: height,
      child: urls.isEmpty
          ? const NetImage(null)
          : Stack(
              children: [
                PageView.builder(
                  itemCount: urls.length,
                  onPageChanged: (i) => setState(() => _index = i),
                  itemBuilder: (_, i) => NetImage(urls[i], fit: BoxFit.contain),
                ),
                if (urls.length > 1)
                  Positioned(
                    right: 12,
                    bottom: 12,
                    child: DecoratedBox(
                      decoration: BoxDecoration(color: Colors.black54, borderRadius: BorderRadius.circular(12)),
                      child: Padding(
                        padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
                        child: Text('${_index + 1}/${urls.length}', style: const TextStyle(color: Colors.white)),
                      ),
                    ),
                  ),
              ],
            ),
    );
  }
}

/// Size chart tables in a bottom sheet.
Future<void> showSizeChart(BuildContext context, SizeChart chart) => showModalBottomSheet<void>(
      context: context,
      isScrollControlled: true,
      showDragHandle: true,
      builder: (context) => SafeArea(
        child: SingleChildScrollView(
          padding: const EdgeInsets.fromLTRB(16, 0, 16, 16),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(chart.name, style: Theme.of(context).textTheme.titleLarge),
              for (final tab in chart.tabs) ...[
                const SizedBox(height: 12),
                if (tab.title.isNotEmpty) Text(tab.title, style: Theme.of(context).textTheme.titleSmall),
                SingleChildScrollView(
                  scrollDirection: Axis.horizontal,
                  child: DataTable(
                    columns: [for (final c in tab.columns) DataColumn(label: Text(c))],
                    rows: [
                      for (final r in tab.rows)
                        DataRow(cells: [
                          for (var i = 0; i < tab.columns.length; i++) DataCell(Text(i < r.length ? r[i] : '')),
                        ]),
                    ],
                  ),
                ),
                if (tab.note != null) Text(tab.note!, style: Theme.of(context).textTheme.bodySmall),
              ],
            ],
          ),
        ),
      ),
    );

/// First page of published reviews.
class ReviewsSection extends StatelessWidget {
  const ReviewsSection({super.key, required this.slug, required this.rating, required this.count});
  final String slug;
  final double rating;
  final int count;

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        SectionHeader(title: count > 0 ? 'Reviews · ${rating.toStringAsFixed(1)}★ ($count)' : 'Reviews'),
        AsyncLoader<PagedList<Review>>(
          load: () => context.read<CatalogRepository>().reviews(slug),
          builder: (context, page, _) {
            if (page.items.isEmpty) {
              return const Padding(padding: EdgeInsets.symmetric(horizontal: 16), child: Text('No reviews yet.'));
            }
            return Column(children: [for (final r in page.items) _ReviewTile(review: r)]);
          },
        ),
      ],
    );
  }
}

class _ReviewTile extends StatelessWidget {
  const _ReviewTile({required this.review});
  final Review review;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return ListTile(
      title: Row(
        children: [
          for (var i = 1; i <= 5; i++)
            Icon(i <= review.rating ? Icons.star : Icons.star_border, size: 16, color: Colors.amber),
          const SizedBox(width: 8),
          Flexible(child: Text(review.authorName, style: theme.textTheme.labelMedium, overflow: TextOverflow.ellipsis)),
          if (review.isVerified) const Icon(Icons.verified, size: 14, color: Colors.green),
        ],
      ),
      subtitle: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          if (review.title != null) Text(review.title!, style: theme.textTheme.titleSmall),
          if (review.body != null) Text(review.body!),
          if (review.reply != null)
            Padding(padding: const EdgeInsets.only(top: 4), child: Text('SheCozy: ${review.reply}')),
        ],
      ),
    );
  }
}

/// Published Q&A with an "ask a question" form.
class QuestionsSection extends StatefulWidget {
  const QuestionsSection({super.key, required this.slug, required this.isSignedIn});
  final String slug;
  final bool isSignedIn;

  @override
  State<QuestionsSection> createState() => _QuestionsSectionState();
}

class _QuestionsSectionState extends State<QuestionsSection> {
  /// Backend minimum question length.
  static const int _minLength = 5;
  final _question = TextEditingController();
  final _name = TextEditingController();
  bool _sending = false;

  @override
  void dispose() {
    _question.dispose();
    _name.dispose();
    super.dispose();
  }

  Future<void> _ask() async {
    final text = _question.text.trim();
    final messenger = ScaffoldMessenger.of(context);
    if (text.length < _minLength) {
      messenger.showSnackBar(const SnackBar(content: Text('Please write a little more detail.')));
      return;
    }
    setState(() => _sending = true);
    try {
      await context.read<CatalogRepository>().askQuestion(widget.slug, text, guestName: _name.text.trim());
      _question.clear();
      messenger.showSnackBar(const SnackBar(content: Text('Thanks! Your question will appear once answered.')));
    } on ApiException catch (e) {
      messenger.showSnackBar(SnackBar(content: Text(e.message)));
    } finally {
      if (mounted) setState(() => _sending = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        const SectionHeader(title: 'Questions & answers'),
        AsyncLoader<PagedList<Question>>(
          load: () => context.read<CatalogRepository>().questions(widget.slug),
          builder: (context, page, _) => Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              if (page.items.isEmpty)
                const Padding(padding: EdgeInsets.symmetric(horizontal: 16), child: Text('No questions yet.')),
              for (final q in page.items)
                ListTile(
                  title: Text('Q: ${q.question}'),
                  subtitle: Text(q.answer == null ? 'Awaiting answer' : 'A: ${q.answer}'),
                ),
            ],
          ),
        ),
        Padding(
          padding: const EdgeInsets.all(16),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              TextField(
                key: const Key('ask-question'),
                controller: _question,
                maxLines: 3,
                minLines: 1,
                decoration: const InputDecoration(labelText: 'Ask a question', border: OutlineInputBorder()),
              ),
              if (!widget.isSignedIn) ...[
                const SizedBox(height: 8),
                TextField(
                  controller: _name,
                  decoration: const InputDecoration(labelText: 'Your name', border: OutlineInputBorder()),
                ),
              ],
              const SizedBox(height: 8),
              OutlinedButton(onPressed: _sending ? null : _ask, child: const Text('Submit question')),
            ],
          ),
        ),
      ],
    );
  }
}

/// "You may also like" carousel.
class RelatedSection extends StatelessWidget {
  const RelatedSection({super.key, required this.slug});
  final String slug;

  @override
  Widget build(BuildContext context) {
    return AsyncLoader<List<ProductCard>>(
      load: () => context.read<CatalogRepository>().related(slug),
      builder: (context, items, _) {
        if (items.isEmpty) return const SizedBox.shrink();
        return Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [const SectionHeader(title: 'You may also like'), ProductCarousel(products: items)],
        );
      },
    );
  }
}
