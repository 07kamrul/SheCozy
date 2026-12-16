import 'package:equatable/equatable.dart';

import 'package:shecozy_app/core/json.dart';

class BlogPost extends Equatable {
  const BlogPost({
    required this.slug,
    required this.title,
    this.excerpt,
    this.coverUrl,
    this.publishedAt,
    this.contentHtml = '',
  });
  final String slug;
  final String title;
  final String? excerpt;
  final String? coverUrl;
  final DateTime? publishedAt;
  final String contentHtml;

  factory BlogPost.fromJson(Json j) => BlogPost(
        slug: jStr(j, 'slug'),
        title: jStr(j, 'title'),
        excerpt: jStrOrNull(j, 'excerpt'),
        coverUrl: jStrOrNull(j, 'cover_url'),
        publishedAt: jDate(j, 'published_at'),
        contentHtml: jStr(j, 'content_html'),
      );

  @override
  List<Object?> get props => [slug, title, excerpt, coverUrl, publishedAt, contentHtml];
}

class FaqItem extends Equatable {
  const FaqItem({required this.question, required this.answer});
  final String question;
  final String answer;

  factory FaqItem.fromJson(Json j) => FaqItem(question: jStr(j, 'question_en'), answer: jStr(j, 'answer_en'));

  @override
  List<Object?> get props => [question, answer];
}

class FaqGroup extends Equatable {
  const FaqGroup({required this.group, this.items = const []});
  final String group;
  final List<FaqItem> items;

  factory FaqGroup.fromJson(Json j) => FaqGroup(group: jStr(j, 'group'), items: jList(j['items'], FaqItem.fromJson));

  @override
  List<Object?> get props => [group, items];
}

class CmsPage extends Equatable {
  const CmsPage({required this.slug, required this.title, required this.contentHtml});
  final String slug;
  final String title;
  final String contentHtml;

  factory CmsPage.fromJson(Json j) =>
      CmsPage(slug: jStr(j, 'slug'), title: jStr(j, 'title_en'), contentHtml: jStr(j, 'content_en'));

  @override
  List<Object?> get props => [slug, title, contentHtml];
}

/// Subset of `GET /settings/public` the app uses.
class PublicSettings extends Equatable {
  const PublicSettings({this.whatsappNumber, this.hotline});
  final String? whatsappNumber;
  final String? hotline;

  static const PublicSettings empty = PublicSettings();

  /// `wa.me` link for the configured number (digits only), or null.
  Uri? whatsappUri([String? text]) {
    final digits = (whatsappNumber ?? '').replaceAll(RegExp(r'\D'), '');
    if (digits.isEmpty) return null;
    final normalized = digits.startsWith('0') ? '88$digits' : digits;
    return Uri.https('wa.me', '/$normalized', text == null ? null : {'text': text});
  }

  factory PublicSettings.fromJson(Json j) {
    String? pick(String key) {
      final v = j[key];
      if (v is String && v.trim().isNotEmpty) return v.trim();
      if (v is Map<String, dynamic>) return jStrOrNull(v, 'number') ?? jStrOrNull(v, 'value');
      return null;
    }

    return PublicSettings(whatsappNumber: pick('whatsapp_number'), hotline: pick('hotline'));
  }

  @override
  List<Object?> get props => [whatsappNumber, hotline];
}
