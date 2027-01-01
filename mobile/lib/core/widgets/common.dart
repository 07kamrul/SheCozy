import 'package:cached_network_image/cached_network_image.dart';
import 'package:material_ui/material_ui.dart';

import 'package:shecozy_app/core/format.dart';
import 'package:shecozy_app/core/load_status.dart';

/// Network image with a soft placeholder and a graceful error fallback.
class NetImage extends StatelessWidget {
  const NetImage(this.url, {super.key, this.fit = BoxFit.cover, this.icon = Icons.checkroom});
  final String? url;
  final BoxFit fit;
  final IconData icon;

  @override
  Widget build(BuildContext context) {
    final cs = Theme.of(context).colorScheme;
    final placeholder = ColoredBox(color: cs.surfaceContainer, child: Center(child: Icon(icon, color: cs.outline)));
    final src = url;
    if (src == null || src.isEmpty) return placeholder;
    return CachedNetworkImage(
      imageUrl: src,
      fit: fit,
      placeholder: (_, _) => placeholder,
      errorWidget: (_, _, _) => placeholder,
    );
  }
}

/// Friendly error with a retry button.
class ErrorView extends StatelessWidget {
  const ErrorView({super.key, required this.message, this.onRetry});
  final String message;
  final VoidCallback? onRetry;

  @override
  Widget build(BuildContext context) {
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(24),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(Icons.cloud_off_outlined, size: 48, color: Theme.of(context).colorScheme.onSurfaceVariant),
            const SizedBox(height: 12),
            Text(message, textAlign: TextAlign.center),
            if (onRetry != null) ...[
              const SizedBox(height: 12),
              FilledButton(onPressed: onRetry, child: const Text('Retry')),
            ],
          ],
        ),
      ),
    );
  }
}

/// Centered empty-state message.
class EmptyView extends StatelessWidget {
  const EmptyView({super.key, required this.message, this.icon = Icons.inbox_outlined, this.action});
  final String message;
  final IconData icon;
  final Widget? action;

  @override
  Widget build(BuildContext context) {
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(24),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(icon, size: 48, color: Theme.of(context).colorScheme.onSurfaceVariant),
            const SizedBox(height: 12),
            Text(message, textAlign: TextAlign.center),
            if (action != null) ...[const SizedBox(height: 12), action!],
          ],
        ),
      ),
    );
  }
}

/// Loads a future once (and on [reload]) with loading / error / data states.
/// For simple read-only screens; stateful flows use cubits.
class AsyncLoader<T> extends StatefulWidget {
  const AsyncLoader({super.key, required this.load, required this.builder, this.frame});
  final Future<T> Function() load;
  final Widget Function(BuildContext context, T data, Future<void> Function() reload) builder;

  /// Wraps the loading/error states (e.g. in a Scaffold when [builder] returns one).
  final Widget Function(BuildContext context, Widget child)? frame;

  @override
  State<AsyncLoader<T>> createState() => _AsyncLoaderState<T>();
}

class _AsyncLoaderState<T> extends State<AsyncLoader<T>> {
  late Future<T> _future = widget.load();

  Future<void> _reload() async {
    final next = widget.load();
    setState(() {
      _future = next;
    });
    try {
      await next;
    } on Exception {
      // Rendered by the FutureBuilder below.
    }
  }

  @override
  Widget build(BuildContext context) {
    return FutureBuilder<T>(
      future: _future,
      builder: (context, snap) {
        Widget framed(Widget child) => widget.frame?.call(context, child) ?? child;
        if (snap.connectionState != ConnectionState.done) {
          return framed(const Center(child: CircularProgressIndicator()));
        }
        final error = snap.error;
        if (error != null) return framed(ErrorView(message: friendlyError(error), onRetry: _reload));
        final data = snap.data;
        if (data == null) return framed(ErrorView(message: 'Nothing to show.', onRetry: _reload));
        return widget.builder(context, data, _reload);
      },
    );
  }
}

/// Price with optional struck-through compare-at price.
class PriceText extends StatelessWidget {
  const PriceText({super.key, required this.price, this.compareAt, this.large = false});
  final String price;
  final String? compareAt;
  final bool large;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final compare = compareAt;
    final showCompare = compare != null && (double.tryParse(compare) ?? 0) > (double.tryParse(price) ?? 0);
    return Wrap(
      spacing: 6,
      crossAxisAlignment: WrapCrossAlignment.center,
      children: [
        Text(
          taka(price),
          style: (large ? theme.textTheme.headlineMedium : theme.textTheme.titleMedium)?.copyWith(
            color: theme.colorScheme.primary,
            fontWeight: FontWeight.w600,
            fontFeatures: const [FontFeature.tabularFigures()],
          ),
        ),
        if (showCompare)
          Text(
            taka(compare),
            style: theme.textTheme.bodySmall?.copyWith(
              decoration: TextDecoration.lineThrough,
              color: theme.colorScheme.onSurfaceVariant,
              fontFeatures: const [FontFeature.tabularFigures()],
            ),
          ),
      ],
    );
  }
}

/// Section heading with an optional trailing action.
class SectionHeader extends StatelessWidget {
  const SectionHeader({super.key, required this.title, this.trailing, this.onViewAll});
  final String title;
  final Widget? trailing;
  final VoidCallback? onViewAll;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.fromLTRB(16, 20, 8, 10),
      child: Row(
        children: [
          Expanded(child: Text(title, style: Theme.of(context).textTheme.titleLarge)),
          if (trailing != null) Flexible(child: trailing!),
          if (onViewAll != null) TextButton(onPressed: onViewAll, child: const Text('View all')),
        ],
      ),
    );
  }
}

/// Renders CMS/blog HTML as readable plain text.
class HtmlText extends StatelessWidget {
  const HtmlText(this.html, {super.key});
  final String html;

  @override
  Widget build(BuildContext context) =>
      SelectableText(htmlToText(html), style: Theme.of(context).textTheme.bodyMedium?.copyWith(height: 1.5));
}
