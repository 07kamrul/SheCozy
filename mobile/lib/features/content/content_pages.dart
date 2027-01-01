import 'package:material_ui/material_ui.dart';
import 'package:flutter_bloc/flutter_bloc.dart';

import 'package:shecozy_app/core/models.dart';
import 'package:shecozy_app/core/widgets/common.dart';
import 'package:shecozy_app/core/widgets/shecozy_chrome.dart';
import 'package:shecozy_app/data/catalog_repository.dart';
import 'package:shecozy_app/data/content_repository.dart';

/// `/blog`: Stitch Fit & Care Journal with featured lead article and horizontal list cards.
class BlogListPage extends StatelessWidget {
  const BlogListPage({super.key});

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        leading: const SheCozyBackButton(),
        title: const Text('Fit & Care Journal'),
      ),
      body: AsyncLoader<PagedList<BlogPost>>(
        load: () => context.read<ContentRepository>().posts(),
        builder: (context, page, reload) {
          if (page.items.isEmpty) return const EmptyView(message: 'No posts yet.', icon: Icons.article_outlined);
          return RefreshIndicator(
            onRefresh: reload,
            child: ListView.separated(
              padding: const EdgeInsets.fromLTRB(16, 16, 16, 24),
              itemCount: page.items.length,
              separatorBuilder: (_, _) => const SizedBox(height: 12),
              itemBuilder: (context, i) =>
                  i == 0 ? _FeaturedPostCard(post: page.items[i]) : _CompactPostCard(post: page.items[i]),
            ),
          );
        },
      ),
    );
  }
}

class _FeaturedPostCard extends StatelessWidget {
  const _FeaturedPostCard({required this.post});
  final BlogPost post;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return SheCozyCard(
      padding: EdgeInsets.zero,
      onTap: () => Navigator.of(context).pushNamed('/blog/${post.slug}'),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          if (post.coverUrl != null)
            SizedBox(height: 180, child: NetImage(post.coverUrl, icon: Icons.article_outlined)),
          Padding(
            padding: const EdgeInsets.all(16),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                if (post.publishedAt != null) ...[
                  Text(shortDate(post.publishedAt), style: theme.textTheme.bodySmall),
                  const SizedBox(height: 6),
                ],
                Text(post.title, style: theme.textTheme.headlineMedium),
                if (post.excerpt != null) ...[
                  const SizedBox(height: 6),
                  Text(post.excerpt!, maxLines: 3, overflow: TextOverflow.ellipsis, style: theme.textTheme.bodyMedium),
                ],
              ],
            ),
          ),
        ],
      ),
    );
  }
}

class _CompactPostCard extends StatelessWidget {
  const _CompactPostCard({required this.post});
  final BlogPost post;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return SheCozyCard(
      padding: const EdgeInsets.all(12),
      onTap: () => Navigator.of(context).pushNamed('/blog/${post.slug}'),
      child: Row(
        children: [
          ClipRRect(
            borderRadius: BorderRadius.circular(12),
            child: SizedBox.square(dimension: 76, child: NetImage(post.coverUrl, icon: Icons.article_outlined)),
          ),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                if (post.publishedAt != null) Text(shortDate(post.publishedAt), style: theme.textTheme.bodySmall),
                const SizedBox(height: 4),
                Text(post.title, maxLines: 2, overflow: TextOverflow.ellipsis, style: theme.textTheme.titleMedium),
              ],
            ),
          ),
          Icon(Icons.chevron_right, color: theme.colorScheme.onSurfaceVariant),
        ],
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
      appBar: AppBar(
        leading: const SheCozyBackButton(),
        title: const Text('Journal'),
      ),
      body: AsyncLoader<BlogPost>(
        load: () => context.read<ContentRepository>().post(slug),
        builder: (context, post, _) => ListView(
          padding: const EdgeInsets.only(bottom: 28),
          children: [
            if (post.coverUrl != null)
              SizedBox(height: 210, child: NetImage(post.coverUrl, icon: Icons.article_outlined)),
            Padding(
              padding: const EdgeInsets.all(16),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  if (post.publishedAt != null) ...[
                    Text(shortDate(post.publishedAt), style: Theme.of(context).textTheme.bodySmall),
                    const SizedBox(height: 6),
                  ],
                  Text(post.title, style: Theme.of(context).textTheme.headlineLarge),
                  const SizedBox(height: 14),
                  HtmlText(post.contentHtml),
                  const SizedBox(height: 24),
                  FilledButton(
                    onPressed: () => Navigator.of(context).pushNamed('/page/size-guide'),
                    child: const Text('Open size guide'),
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}

/// `/faq`: grouped Stitch accordion cards.
class FaqPage extends StatelessWidget {
  const FaqPage({super.key});

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Scaffold(
      appBar: AppBar(
        leading: const SheCozyBackButton(),
        title: const Text('FAQ'),
      ),
      body: AsyncLoader<List<FaqGroup>>(
        load: () => context.read<ContentRepository>().faqs(),
        builder: (context, groups, _) {
          if (groups.isEmpty) return const EmptyView(message: 'No FAQs yet.', icon: Icons.help_outline);
          return ListView(
            padding: const EdgeInsets.fromLTRB(16, 8, 16, 28),
            children: [
              for (final g in groups) ...[
                Padding(
                  padding: const EdgeInsets.only(top: 14, bottom: 8),
                  child: Text(humanize(g.group), style: theme.textTheme.titleLarge),
                ),
                SheCozyCard(
                  padding: EdgeInsets.zero,
                  child: Theme(
                    data: theme.copyWith(dividerColor: Colors.transparent),
                    child: Column(
                      children: [
                        for (var i = 0; i < g.items.length; i++) ...[
                          if (i > 0) const Divider(),
                          ExpansionTile(
                            title: Text(g.items[i].question, style: theme.textTheme.titleMedium),
                            childrenPadding: const EdgeInsets.fromLTRB(16, 0, 16, 16),
                            expandedCrossAxisAlignment: CrossAxisAlignment.start,
                            children: [HtmlText(g.items[i].answer)],
                          ),
                        ],
                      ],
                    ),
                  ),
                ),
              ],
            ],
          );
        },
      ),
    );
  }
}

/// `/page/<slug>`: CMS page (about-us, size-guide, return-policy, privacy-policy, terms).
class CmsPageScreen extends StatelessWidget {
  const CmsPageScreen({super.key, required this.slug});
  final String slug;

  @override
  Widget build(BuildContext context) {
    return AsyncLoader<CmsPage>(
      load: () => context.read<ContentRepository>().page(slug),
      frame: (context, child) => Scaffold(
        appBar: AppBar(leading: const SheCozyBackButton()),
        body: child,
      ),
      builder: (context, page, _) => Scaffold(
        appBar: AppBar(
          leading: const SheCozyBackButton(),
          title: Text(page.title),
        ),
        body: ListView(
          padding: const EdgeInsets.fromLTRB(16, 16, 16, 28),
          children: [
            if (slug == 'return-policy') ...[
              const DiscreetTrustBanner(
                icon: Icons.schedule,
                usePrimaryIcon: true,
                text: 'Request a return or exchange within 3 days of delivery.',
              ),
              const SizedBox(height: 14),
            ],
            SheCozyCard(
              padding: const EdgeInsets.all(16),
              child: HtmlText(page.contentHtml),
            ),
            if (slug == 'about-us') ...[
              const SizedBox(height: 16),
              FilledButton(
                onPressed: () => Navigator.of(context).pushNamed('/faq'),
                child: const Text('Browse FAQ'),
              ),
            ] else if (slug == 'return-policy') ...[
              const SizedBox(height: 16),
              FilledButton(
                onPressed: () => Navigator.of(context).pushNamed('/orders'),
                child: const Text('Open my orders'),
              ),
            ],
          ],
        ),
      ),
    );
  }
}
