/// Display formatting shared across features.
library;

/// ৳ formatting without decimals when whole.
String taka(String amount) {
  final value = double.tryParse(amount) ?? 0;
  return value == value.roundToDouble() ? '৳${value.toStringAsFixed(0)}' : '৳${value.toStringAsFixed(2)}';
}

const List<String> _months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/// `12 Mar 2026`.
String shortDate(DateTime? d) => d == null ? '' : '${d.day} ${_months[d.month - 1]} ${d.year}';

/// `12 Mar 2026, 14:05`.
String dateTime(DateTime? d) {
  if (d == null) return '';
  String two(int v) => v.toString().padLeft(2, '0');
  return '${shortDate(d)}, ${two(d.hour)}:${two(d.minute)}';
}

/// `pending_payment` → `Pending payment`.
String humanize(String value) {
  final s = value.replaceAll('_', ' ').trim();
  return s.isEmpty ? s : '${s[0].toUpperCase()}${s.substring(1)}';
}

/// Formats a countdown as `HH:MM:SS` (or `Nd HH:MM:SS` beyond a day).
String countdown(Duration d) {
  if (d.isNegative) return '00:00:00';
  String two(int v) => v.toString().padLeft(2, '0');
  final days = d.inDays;
  final hms = '${two(d.inHours % 24)}:${two(d.inMinutes % 60)}:${two(d.inSeconds % 60)}';
  return days > 0 ? '${days}d $hms' : hms;
}

/// Accepts 01XXXXXXXXX, 8801XXXXXXXXX or +8801XXXXXXXXX.
final RegExp bdPhonePattern = RegExp(r'^(?:\+?88)?01[3-9]\d{8}$');

bool isValidBdPhone(String? value) => bdPhonePattern.hasMatch((value ?? '').trim());

/// Very small HTML → plain text conversion for CMS/blog/product copy.
String htmlToText(String html) {
  final withBreaks = html
      .replaceAll(RegExp(r'<\s*br\s*/?>', caseSensitive: false), '\n')
      .replaceAll(RegExp(r'<\s*li[^>]*>', caseSensitive: false), '\n• ')
      .replaceAll(RegExp(r'</\s*(p|div|h[1-6]|ul|ol|tr|blockquote)\s*>', caseSensitive: false), '\n\n');
  final stripped = withBreaks.replaceAll(RegExp(r'<[^>]*>'), '');
  final decoded = stripped
      .replaceAll('&nbsp;', ' ')
      .replaceAll('&amp;', '&')
      .replaceAll('&lt;', '<')
      .replaceAll('&gt;', '>')
      .replaceAll('&quot;', '"')
      .replaceAll('&#39;', "'");
  return decoded.replaceAll(RegExp(r'[ \t]+'), ' ').replaceAll(RegExp(r'\n\s*\n\s*\n+'), '\n\n').trim();
}
