import 'package:material_ui/material_ui.dart';

import 'package:shecozy_app/app/theme.dart';

/// Circular 40×40 tonal icon button used in Stitch headers and overlays.
class SheCozyIconButton extends StatelessWidget {
  const SheCozyIconButton({
    super.key,
    required this.icon,
    required this.onPressed,
    this.tooltip,
    this.iconColor,
    this.backgroundColor,
    this.size = 40,
  });

  final IconData icon;
  final VoidCallback? onPressed;
  final String? tooltip;
  final Color? iconColor;
  final Color? backgroundColor;
  final double size;

  @override
  Widget build(BuildContext context) {
    final cs = Theme.of(context).colorScheme;
    final btn = Material(
      color: backgroundColor ?? cs.surfaceContainerLow,
      shape: const CircleBorder(),
      child: InkWell(
        customBorder: const CircleBorder(),
        onTap: onPressed,
        child: SizedBox(
          width: size,
          height: size,
          child: Icon(icon, size: 20, color: iconColor ?? cs.onSurface),
        ),
      ),
    );
    return tooltip == null ? btn : Tooltip(message: tooltip!, child: btn);
  }
}

/// Standard Stitch circular back button.
class SheCozyBackButton extends StatelessWidget {
  const SheCozyBackButton({super.key, this.onPressed});
  final VoidCallback? onPressed;

  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.only(left: 12),
        child: Center(
          child: SheCozyIconButton(
            icon: Icons.arrow_back,
            tooltip: 'Back',
            onPressed: onPressed ?? () => Navigator.of(context).maybePop(),
          ),
        ),
      );
}

/// Flat tonal card with 16px radius and 1px outlineVariant border.
class SheCozyCard extends StatelessWidget {
  const SheCozyCard({
    super.key,
    required this.child,
    this.padding = const EdgeInsets.all(16),
    this.highlighted = false,
    this.color,
    this.borderRadius = 16,
    this.onTap,
  });

  final Widget child;
  final EdgeInsetsGeometry padding;
  final bool highlighted;
  final Color? color;
  final double borderRadius;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final cs = Theme.of(context).colorScheme;
    final cozy = context.cozy;
    final shape = RoundedRectangleBorder(
      borderRadius: BorderRadius.circular(borderRadius),
      side: BorderSide(color: highlighted ? cozy.highlightBorder : cozy.cardBorder),
    );
    final inner = Padding(padding: padding, child: child);
    return Material(
      color: color ?? cs.surfaceContainerLowest,
      shape: shape,
      clipBehavior: Clip.antiAlias,
      child: onTap == null ? inner : InkWell(onTap: onTap, child: inner),
    );
  }
}

/// Discreet plain-box COD / privacy trust banner.
class DiscreetTrustBanner extends StatelessWidget {
  const DiscreetTrustBanner({
    super.key,
    required this.text,
    this.icon = Icons.verified_user_outlined,
    this.usePrimaryIcon = false,
  });

  final String text;
  final IconData icon;
  final bool usePrimaryIcon;

  @override
  Widget build(BuildContext context) {
    final cs = Theme.of(context).colorScheme;
    final cozy = context.cozy;
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
      decoration: BoxDecoration(
        color: cs.surfaceContainerLow,
        borderRadius: BorderRadius.circular(16),
        border: Border.all(color: cozy.cardBorder),
      ),
      child: Row(
        children: [
          Icon(icon, size: 18, color: usePrimaryIcon ? cs.primary : cozy.success),
          const SizedBox(width: 10),
          Expanded(
            child: Text(
              text,
              style: Theme.of(context).textTheme.bodySmall?.copyWith(color: cs.onSurfaceVariant),
            ),
          ),
        ],
      ),
    );
  }
}

/// Sticky bottom action dock for task flows (PDP, Checkout).
class StickyActionDock extends StatelessWidget {
  const StickyActionDock({super.key, required this.child});
  final Widget child;

  @override
  Widget build(BuildContext context) {
    final cs = Theme.of(context).colorScheme;
    return Container(
      decoration: BoxDecoration(
        color: cs.surfaceContainerLowest,
        border: Border(top: BorderSide(color: cs.outlineVariant.withValues(alpha: 0.6))),
      ),
      child: SafeArea(
        top: false,
        child: Padding(
          padding: const EdgeInsets.fromLTRB(16, 12, 16, 12),
          child: child,
        ),
      ),
    );
  }
}

enum StatusPillTone { primary, success, neutral, error }

/// Semantic status pill badge (In stock, Verified, Shipped, Delivered, Cancelled).
class StatusPill extends StatelessWidget {
  const StatusPill({
    super.key,
    required this.label,
    this.tone = StatusPillTone.primary,
    this.icon,
  });

  final String label;
  final StatusPillTone tone;
  final IconData? icon;

  @override
  Widget build(BuildContext context) {
    final cs = Theme.of(context).colorScheme;
    final (bg, fg) = switch (tone) {
      StatusPillTone.primary => (cs.secondaryContainer, cs.onSecondaryContainer),
      StatusPillTone.success => (cs.tertiaryContainer, cs.onTertiaryContainer),
      StatusPillTone.neutral => (cs.surfaceContainer, cs.onSurfaceVariant),
      StatusPillTone.error => (cs.errorContainer, cs.onErrorContainer),
    };
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
      decoration: BoxDecoration(color: bg, borderRadius: BorderRadius.circular(999)),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          if (icon != null) ...[
            Icon(icon, size: 13, color: fg),
            const SizedBox(width: 4),
          ],
          Text(
            label,
            style: Theme.of(context).textTheme.labelSmall?.copyWith(color: fg, fontSize: 11),
          ),
        ],
      ),
    );
  }
}

/// Horizontal scrollable pill filter chip strip.
class FilterChipStrip<T> extends StatelessWidget {
  const FilterChipStrip({
    super.key,
    required this.items,
    required this.selected,
    required this.labelOf,
    required this.onSelected,
    this.padding = const EdgeInsets.symmetric(horizontal: 16),
  });

  final List<T> items;
  final T selected;
  final String Function(T item) labelOf;
  final ValueChanged<T> onSelected;
  final EdgeInsetsGeometry padding;

  @override
  Widget build(BuildContext context) {
    final cs = Theme.of(context).colorScheme;
    return SizedBox(
      height: 38,
      child: ListView.separated(
        scrollDirection: Axis.horizontal,
        padding: padding,
        itemCount: items.length,
        separatorBuilder: (_, _) => const SizedBox(width: 8),
        itemBuilder: (context, i) {
          final item = items[i];
          final active = item == selected;
          return Material(
            color: active ? cs.primary : cs.surfaceContainerLow,
            shape: StadiumBorder(
              side: BorderSide(
                color: active ? cs.primary : cs.outlineVariant.withValues(alpha: 0.5),
              ),
            ),
            child: InkWell(
              customBorder: const StadiumBorder(),
              onTap: () => onSelected(item),
              child: Padding(
                padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 8),
                child: Center(
                  child: Text(
                    labelOf(item),
                    style: Theme.of(context).textTheme.labelMedium?.copyWith(
                          color: active ? cs.onPrimary : cs.onSurface,
                          fontWeight: active ? FontWeight.w600 : FontWeight.w500,
                        ),
                  ),
                ),
              ),
            ),
          );
        },
      ),
    );
  }
}
