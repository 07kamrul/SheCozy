import 'package:material_ui/material_ui.dart';

/// Semantic brand & surface tokens from `Stitch/stitch_mobile/shecozy_design_system.md`.
@immutable
class SheCozyColors extends ThemeExtension<SheCozyColors> {
  const SheCozyColors({
    required this.success,
    required this.onSuccess,
    required this.successContainer,
    required this.onSuccessContainer,
    required this.warning,
    required this.onWarning,
    required this.cardBorder,
    required this.highlightBorder,
    required this.champagne,
    required this.champagneSoft,
    required this.shimmerBase,
    required this.shimmerHighlight,
    required this.ambientShadow,
  });

  final Color success;
  final Color onSuccess;
  final Color successContainer;
  final Color onSuccessContainer;
  final Color warning;
  final Color onWarning;
  final Color cardBorder;
  final Color highlightBorder;
  final Color champagne;
  final Color champagneSoft;
  final Color shimmerBase;
  final Color shimmerHighlight;
  final Color ambientShadow;

  static const SheCozyColors light = SheCozyColors(
    success: Color(0xFF18632F),
    onSuccess: Color(0xFFFFFFFF),
    successContainer: Color(0xFF18632F),
    onSuccessContainer: Color(0xFFC5FFC9),
    warning: Color(0xFFB45309),
    onWarning: Color(0xFFFFFFFF),
    cardBorder: Color(0x80D9C1C3), // outlineVariant 50%
    highlightBorder: Color(0x596F2437), // primary 35%
    champagne: Color(0xFFC49A6C),
    champagneSoft: Color(0xFFF7EFE6),
    shimmerBase: Color(0xFFF4E4E6),
    shimmerHighlight: Color(0xFFFFF8F7),
    ambientShadow: Color(0x122A161F),
  );

  static const SheCozyColors dark = SheCozyColors(
    success: Color(0xFF8DD797),
    onSuccess: Color(0xFF003915),
    successContainer: Color(0xFF18632F),
    onSuccessContainer: Color(0xFFC5FFC9),
    warning: Color(0xFFF59E0B),
    onWarning: Color(0xFF191113),
    cardBorder: Color(0x80544245),
    highlightBorder: Color(0x66FFB2BF),
    champagne: Color(0xFFE0BC93),
    champagneSoft: Color(0xFF2E2421),
    shimmerBase: Color(0xFF2B2022),
    shimmerHighlight: Color(0xFF3C2E31),
    ambientShadow: Color(0x33000000),
  );

  @override
  SheCozyColors copyWith({
    Color? success,
    Color? onSuccess,
    Color? successContainer,
    Color? onSuccessContainer,
    Color? warning,
    Color? onWarning,
    Color? cardBorder,
    Color? highlightBorder,
    Color? champagne,
    Color? champagneSoft,
    Color? shimmerBase,
    Color? shimmerHighlight,
    Color? ambientShadow,
  }) =>
      SheCozyColors(
        success: success ?? this.success,
        onSuccess: onSuccess ?? this.onSuccess,
        successContainer: successContainer ?? this.successContainer,
        onSuccessContainer: onSuccessContainer ?? this.onSuccessContainer,
        warning: warning ?? this.warning,
        onWarning: onWarning ?? this.onWarning,
        cardBorder: cardBorder ?? this.cardBorder,
        highlightBorder: highlightBorder ?? this.highlightBorder,
        champagne: champagne ?? this.champagne,
        champagneSoft: champagneSoft ?? this.champagneSoft,
        shimmerBase: shimmerBase ?? this.shimmerBase,
        shimmerHighlight: shimmerHighlight ?? this.shimmerHighlight,
        ambientShadow: ambientShadow ?? this.ambientShadow,
      );

  @override
  SheCozyColors lerp(ThemeExtension<SheCozyColors>? other, double t) {
    if (other is! SheCozyColors) return this;
    return SheCozyColors(
      success: Color.lerp(success, other.success, t)!,
      onSuccess: Color.lerp(onSuccess, other.onSuccess, t)!,
      successContainer: Color.lerp(successContainer, other.successContainer, t)!,
      onSuccessContainer: Color.lerp(onSuccessContainer, other.onSuccessContainer, t)!,
      warning: Color.lerp(warning, other.warning, t)!,
      onWarning: Color.lerp(onWarning, other.onWarning, t)!,
      cardBorder: Color.lerp(cardBorder, other.cardBorder, t)!,
      highlightBorder: Color.lerp(highlightBorder, other.highlightBorder, t)!,
      champagne: Color.lerp(champagne, other.champagne, t)!,
      champagneSoft: Color.lerp(champagneSoft, other.champagneSoft, t)!,
      shimmerBase: Color.lerp(shimmerBase, other.shimmerBase, t)!,
      shimmerHighlight: Color.lerp(shimmerHighlight, other.shimmerHighlight, t)!,
      ambientShadow: Color.lerp(ambientShadow, other.ambientShadow, t)!,
    );
  }
}

extension SheCozyThemeContext on BuildContext {
  SheCozyColors get cozy => Theme.of(this).extension<SheCozyColors>() ?? SheCozyColors.light;
}

/// Editorial commerce theme matching `shecozy_design_system.md`.
abstract final class SheCozyTheme {
  static const String displayFont = 'CozyDisplay';
  static const String bodyFont = 'Poppins';
  static const String monoFont = 'RedHatMono';

  static const ColorScheme lightScheme = ColorScheme(
    brightness: Brightness.light,
    primary: Color(0xFF6F2437),
    onPrimary: Color(0xFFFFFFFF),
    primaryContainer: Color(0xFF8C3B4E),
    onPrimaryContainer: Color(0xFFFFD9DE),
    secondary: Color(0xFF7D535A),
    onSecondary: Color(0xFFFFFFFF),
    secondaryContainer: Color(0xFFFEC6CF),
    onSecondaryContainer: Color(0xFF49262D),
    tertiary: Color(0xFF004A1D),
    onTertiary: Color(0xFFFFFFFF),
    tertiaryContainer: Color(0xFF18632F),
    onTertiaryContainer: Color(0xFFC5FFC9),
    error: Color(0xFFBA1A1A),
    onError: Color(0xFFFFFFFF),
    errorContainer: Color(0xFFFFDAD6),
    onErrorContainer: Color(0xFF93000A),
    surface: Color(0xFFFFF8F7),
    onSurface: Color(0xFF221A1B),
    surfaceDim: Color(0xFFE6D6D8),
    surfaceBright: Color(0xFFFFF8F7),
    surfaceContainerLowest: Color(0xFFFFFFFF),
    surfaceContainerLow: Color(0xFFFFF0F1),
    surfaceContainer: Color(0xFFFAEAEB),
    surfaceContainerHigh: Color(0xFFF4E4E6),
    surfaceContainerHighest: Color(0xFFEFDFE0),
    onSurfaceVariant: Color(0xFF544245),
    outline: Color(0xFF867275),
    outlineVariant: Color(0xFFD9C1C3),
    inverseSurface: Color(0xFF372E2F),
    onInverseSurface: Color(0xFFFDEDEE),
    inversePrimary: Color(0xFFFFB2BF),
    shadow: Color(0xFF000000),
    scrim: Color(0xFF000000),
  );

  static const ColorScheme darkScheme = ColorScheme(
    brightness: Brightness.dark,
    primary: Color(0xFFFFB2BF),
    onPrimary: Color(0xFF5C152A),
    primaryContainer: Color(0xFF8C3B4E),
    onPrimaryContainer: Color(0xFFFFD9DE),
    secondary: Color(0xFFEFB9C1),
    onSecondary: Color(0xFF49262D),
    secondaryContainer: Color(0xFF653E45),
    onSecondaryContainer: Color(0xFFFFD9DE),
    tertiary: Color(0xFF8DD797),
    onTertiary: Color(0xFF003915),
    tertiaryContainer: Color(0xFF18632F),
    onTertiaryContainer: Color(0xFFC5FFC9),
    error: Color(0xFFFFB4AB),
    onError: Color(0xFF690005),
    errorContainer: Color(0xFF93000A),
    onErrorContainer: Color(0xFFFFDAD6),
    surface: Color(0xFF191113),
    onSurface: Color(0xFFEFDFE0),
    surfaceDim: Color(0xFF191113),
    surfaceBright: Color(0xFF403738),
    surfaceContainerLowest: Color(0xFF130C0D),
    surfaceContainerLow: Color(0xFF221A1B),
    surfaceContainer: Color(0xFF261D1F),
    surfaceContainerHigh: Color(0xFF312829),
    surfaceContainerHighest: Color(0xFF3C3234),
    onSurfaceVariant: Color(0xFFD9C1C3),
    outline: Color(0xFFA18B8E),
    outlineVariant: Color(0xFF544245),
    inverseSurface: Color(0xFFEFDFE0),
    onInverseSurface: Color(0xFF372E2F),
    inversePrimary: Color(0xFF974356),
    shadow: Color(0xFF000000),
    scrim: Color(0xFF000000),
  );

  static TextStyle mono(BuildContext context, {double fontSize = 12, Color? color, FontWeight weight = FontWeight.w500}) {
    final cs = Theme.of(context).colorScheme;
    return TextStyle(
      fontFamily: monoFont,
      fontFamilyFallback: const ['monospace'],
      fontSize: fontSize,
      fontWeight: weight,
      height: 16 / 12,
      letterSpacing: 0.2,
      color: color ?? cs.onSurface,
      fontFeatures: const [FontFeature.tabularFigures()],
    );
  }

  static TextTheme _textTheme(ColorScheme cs) {
    const displayFallback = ['Georgia', 'serif'];
    const bodyFallback = ['sans-serif'];
    return TextTheme(
      displayLarge: TextStyle(
        fontFamily: displayFont,
        fontFamilyFallback: displayFallback,
        fontSize: 28,
        fontWeight: FontWeight.w600,
        height: 34 / 28,
        letterSpacing: -0.25,
        color: cs.onSurface,
      ),
      headlineLarge: TextStyle(
        fontFamily: displayFont,
        fontFamilyFallback: displayFallback,
        fontSize: 24,
        fontWeight: FontWeight.w600,
        height: 30 / 24,
        letterSpacing: -0.2,
        color: cs.onSurface,
      ),
      headlineMedium: TextStyle(
        fontFamily: displayFont,
        fontFamilyFallback: displayFallback,
        fontSize: 20,
        fontWeight: FontWeight.w600,
        height: 26 / 20,
        letterSpacing: -0.1,
        color: cs.onSurface,
      ),
      titleLarge: TextStyle(
        fontFamily: bodyFont,
        fontFamilyFallback: bodyFallback,
        fontSize: 17,
        fontWeight: FontWeight.w600,
        height: 24 / 17,
        color: cs.onSurface,
      ),
      titleMedium: TextStyle(
        fontFamily: bodyFont,
        fontFamilyFallback: bodyFallback,
        fontSize: 14,
        fontWeight: FontWeight.w600,
        height: 20 / 14,
        color: cs.onSurface,
      ),
      bodyLarge: TextStyle(
        fontFamily: bodyFont,
        fontFamilyFallback: bodyFallback,
        fontSize: 15,
        fontWeight: FontWeight.w400,
        height: 23 / 15,
        color: cs.onSurface,
      ),
      bodyMedium: TextStyle(
        fontFamily: bodyFont,
        fontFamilyFallback: bodyFallback,
        fontSize: 13,
        fontWeight: FontWeight.w400,
        height: 20 / 13,
        color: cs.onSurface,
      ),
      bodySmall: TextStyle(
        fontFamily: bodyFont,
        fontFamilyFallback: bodyFallback,
        fontSize: 12,
        fontWeight: FontWeight.w400,
        height: 17 / 12,
        letterSpacing: 0.1,
        color: cs.onSurfaceVariant,
      ),
      labelLarge: TextStyle(
        fontFamily: bodyFont,
        fontFamilyFallback: bodyFallback,
        fontSize: 14,
        fontWeight: FontWeight.w500,
        height: 18 / 14,
        letterSpacing: 0.1,
        color: cs.onSurface,
      ),
      labelMedium: TextStyle(
        fontFamily: bodyFont,
        fontFamilyFallback: bodyFallback,
        fontSize: 12,
        fontWeight: FontWeight.w500,
        height: 16 / 12,
        letterSpacing: 0.2,
        color: cs.onSurfaceVariant,
      ),
      labelSmall: TextStyle(
        fontFamily: bodyFont,
        fontFamilyFallback: bodyFallback,
        fontSize: 12,
        fontWeight: FontWeight.w600,
        height: 14 / 12,
        letterSpacing: 0.2,
        color: cs.onSurface,
      ),
    );
  }

  static ThemeData _build(ColorScheme cs, SheCozyColors cozy) {
    final textTheme = _textTheme(cs);
    return ThemeData(
      useMaterial3: true,
      colorScheme: cs,
      scaffoldBackgroundColor: cs.surface,
      textTheme: textTheme,
      extensions: [cozy],
      appBarTheme: AppBarTheme(
        backgroundColor: cs.surface,
        foregroundColor: cs.onSurface,
        elevation: 0,
        scrolledUnderElevation: 0,
        centerTitle: false,
        titleTextStyle: textTheme.headlineLarge,
        surfaceTintColor: Colors.transparent,
        shape: Border(bottom: BorderSide(color: cs.outlineVariant.withValues(alpha: 0.4))),
      ),
      cardTheme: CardThemeData(
        color: cs.surfaceContainerLowest,
        elevation: 0,
        margin: EdgeInsets.zero,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(16),
          side: BorderSide(color: cozy.cardBorder),
        ),
      ),
      filledButtonTheme: FilledButtonThemeData(
        style: FilledButton.styleFrom(
          backgroundColor: cs.primary,
          foregroundColor: cs.onPrimary,
          minimumSize: const Size(0, 46),
          padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 12),
          shape: const StadiumBorder(),
          textStyle: textTheme.labelLarge,
          elevation: 0,
        ),
      ),
      outlinedButtonTheme: OutlinedButtonThemeData(
        style: OutlinedButton.styleFrom(
          backgroundColor: cs.surfaceContainerLowest,
          foregroundColor: cs.primary,
          minimumSize: const Size(0, 46),
          padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 12),
          shape: const StadiumBorder(),
          side: BorderSide(color: cs.outlineVariant),
          textStyle: textTheme.labelLarge,
        ),
      ),
      textButtonTheme: TextButtonThemeData(
        style: TextButton.styleFrom(
          foregroundColor: cs.primary,
          textStyle: textTheme.labelMedium?.copyWith(fontWeight: FontWeight.w600),
        ),
      ),
      inputDecorationTheme: InputDecorationTheme(
        filled: true,
        fillColor: cs.surfaceContainerLowest,
        contentPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 14),
        border: OutlineInputBorder(
          borderRadius: BorderRadius.circular(12),
          borderSide: BorderSide(color: cs.outlineVariant),
        ),
        enabledBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(12),
          borderSide: BorderSide(color: cs.outlineVariant),
        ),
        focusedBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(12),
          borderSide: BorderSide(color: cs.primary, width: 1.5),
        ),
        errorBorder: OutlineInputBorder(
          borderRadius: BorderRadius.circular(12),
          borderSide: BorderSide(color: cs.error),
        ),
        labelStyle: textTheme.bodyMedium?.copyWith(color: cs.onSurfaceVariant),
        hintStyle: textTheme.bodyMedium?.copyWith(color: cs.outline),
      ),
      chipTheme: ChipThemeData(
        backgroundColor: cs.surfaceContainerLow,
        selectedColor: cs.primary,
        labelStyle: textTheme.labelMedium,
        side: BorderSide(color: cs.outlineVariant.withValues(alpha: 0.5)),
        shape: const StadiumBorder(),
        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
      ),
      dividerTheme: DividerThemeData(
        color: cs.outlineVariant.withValues(alpha: 0.5),
        thickness: 1,
        space: 1,
      ),
      navigationBarTheme: NavigationBarThemeData(
        height: 68,
        backgroundColor: cs.surfaceContainerLow,
        indicatorColor: cs.secondaryContainer,
        surfaceTintColor: Colors.transparent,
        elevation: 0,
        labelTextStyle: WidgetStateProperty.resolveWith((states) {
          final selected = states.contains(WidgetState.selected);
          return textTheme.labelSmall?.copyWith(
            color: selected ? cs.primary : cs.onSurfaceVariant,
            fontWeight: selected ? FontWeight.w600 : FontWeight.w500,
          );
        }),
        iconTheme: WidgetStateProperty.resolveWith((states) {
          final selected = states.contains(WidgetState.selected);
          return IconThemeData(
            color: selected ? cs.onSecondaryContainer : cs.onSurfaceVariant,
            size: 22,
          );
        }),
      ),
      bottomSheetTheme: BottomSheetThemeData(
        backgroundColor: cs.surfaceContainerLowest,
        surfaceTintColor: Colors.transparent,
        shape: const RoundedRectangleBorder(
          borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
        ),
        showDragHandle: true,
        dragHandleColor: cs.outlineVariant,
      ),
      dialogTheme: DialogThemeData(
        backgroundColor: cs.surfaceContainerLowest,
        surfaceTintColor: Colors.transparent,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(20)),
        titleTextStyle: textTheme.headlineMedium,
      ),
      snackBarTheme: SnackBarThemeData(
        behavior: SnackBarBehavior.floating,
        backgroundColor: cs.inverseSurface,
        contentTextStyle: textTheme.bodyMedium?.copyWith(color: cs.onInverseSurface),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(14)),
      ),
    );
  }

  static ThemeData light() => _build(lightScheme, SheCozyColors.light);
  static ThemeData dark() => _build(darkScheme, SheCozyColors.dark);
}
