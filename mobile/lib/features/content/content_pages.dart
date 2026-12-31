import 'package:material_ui/material_ui.dart';
import 'package:flutter_bloc/flutter_bloc.dart';

import 'package:shecozy_app/core/models.dart';
import 'package:shecozy_app/core/widgets/common.dart';
import 'package:shecozy_app/data/catalog_repository.dart';
import 'package:shecozy_app/data/content_repository.dart';

/// `/blog`: post list.
class BlogListPage extends StatelessWidget {
  const BlogListPage({super.key});

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Blog')),
      body: AsyncLoader<PagedList<BlogPost>>(
        load: () => context.read<ContentRepository>().posts(),
        builder: (context, page, reload) {
          if (page.items.isEmpty) return const EmptyView(message: 'No posts yet.', icon: Icons.article_outlined);
          return RefreshIndicator(
            onRefresh: reload,
            child: ListView.separated(
              padding: const EdgeInsets.all(12),
              itemCount: page.items.length,
              separatorBuilder: (_, _) => const SizedBox(height: 12),
              itemBuilder: (context, i) => _PostCard(post: page.items[i]),
            ),
          );
        },
      ),
    );
  }
}

class _PostCard extends StatelessWidget {
  const _PostCard({required this.post});
  final BlogPost post;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Card(
      clipBehavior: Clip.antiAlias,
      margin: EdgeInsets.zero,
      child: InkWell(
        onTap: () => Navigator.of(context).pushNamed('/blog/${post.slug}'),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            if (post.coverUrl != null)
              AspectRatio(aspectRatio: 16 / 9, child: NetImage(post.coverUrl, icon: Icons.article_outlined)),
            Padding(
              padding: const EdgeInsets.all(12),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(post.title, style: theme.textTheme.titleMedium),
                  if (post.publishedAt != null) Text(shortDate(post.publishedAt), style: theme.textTheme.bodySmall),
                  if (post.excerpt != null) ...[
                    const SizedBox(height: 4),
                    Text(post.excerpt!, maxLines: 3, overflow: TextOverflow.ellipsis),
                  ],
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}

/// `/blog/<slug>`.
class BlogDetailPage extends StatelessWidget {
  const BlogDetailPage({super.key, required this.slug});
  final String slug;

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('Blog')),
      body: AsyncLoader<BlogPost>(
        load: () => context.read<ContentRepository>().post(slug),
        builder: (context, post, _) => ListView(
          children: [
            if (post.coverUrl != null)
              AspectRatio(aspectRatio: 16 / 9, child: NetImage(post.coverUrl, icon: Icons.article_outlined)),
            Padding(
              padding: const EdgeInsets.all(16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(post.title, style: Theme.of(context).textTheme.headlineSmall),
                  if (post.publishedAt != null) Text(shortDate(post.publishedAt)),
                  const SizedBox(height: 12),
                  HtmlText(post.contentHtml),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}

/// `/faq`: grouped, expandable questions.
class FaqPage extends StatelessWidget {
  const FaqPage({super.key});

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(title: const Text('FAQ')),
      body: AsyncLoader<List<FaqGroup>>(
        load: () => context.read<ContentRepository>().faqs(),
        builder: (context, groups, _) {
          if (groups.isEmpty) return const EmptyView(message: 'No FAQs yet.', icon: Icons.help_outline);
          return ListView(
            children: [
              for (final g in groups) ...[
                SectionHeader(title: humanize(g.group)),
                for (final item in g.items)
                  ExpansionTile(
                    title: Text(item.question),
                    childrenPadding: const EdgeInsets.fromLTRB(16, 0, 16, 16),
                    expandedCrossAxisAlignment: CrossAxisAlignment.start,
                    children: [HtmlText(item.answer)],
                  ),
              ],
            ],
          );
        },
      ),
    );
  }
}

/// `/page/<slug>`: CMS page (about, policies...).
class CmsPageScreen extends StatelessWidget {
  const CmsPageScreen({super.key, required this.slug});
  final String slug;

  @override
  Widget build(BuildContext context) {
    return AsyncLoader<CmsPage>(
      load: () => context.read<ContentRepository>().page(slug),
      frame: (context, child) => Scaffold(appBar: AppBar(), body: child),
      builder: (context, page, _) => Scaffold(
        appBar: AppBar(title: Text(page.title)),
        body: ListView(padding: const EdgeInsets.all(16), children: [HtmlText(page.contentHtml)]),
      ),
    );
  }
}
