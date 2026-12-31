import 'package:equatable/equatable.dart';

import 'package:shecozy_app/core/json.dart';

class HomeBanner extends Equatable {
  const HomeBanner({required this.id, required this.imageUrl, this.phoneImageUrl, this.title, this.linkUrl});
  final int id;

  /// Wide artwork (16:5).
  final String imageUrl;

  /// Square artwork for phones, when the shop has added one.
  final String? phoneImageUrl;
  final String? title;
  final String? linkUrl;

  factory HomeBanner.fromJson(Json j) => HomeBanner(
        id: jInt(j, 'id'),
        imageUrl: jStr(j, 'image_desktop', jStr(j, 'image_url')),
        phoneImageUrl: jStrOrNull(j, 'image_mobile'),
        title: jStrOrNull(j, 'title'),
        linkUrl: jStrOrNull(j, 'link_url'),
      );

  @override
  List<Object?> get props => [id, imageUrl, phoneImageUrl, title, linkUrl];
}

enum HomeSectionType {
  bannerSlider,
  categoryTiles,
  flashDeal,
  productGrid,
  productCarousel,
  moreToLove,
  unknown;

  static HomeSectionType parse(String raw) => switch (raw) {
        'banner_slider' => bannerSlider,
        'category_tiles' => categoryTiles,
        'flash_deal' => flashDeal,
        'product_grid' || 'category_products' => productGrid,
        'product_carousel' => productCarousel,
        'more_to_love' => moreToLove,
        _ => unknown,
      };
}

/// Admin-configured home block; `config` drives which products it lists.
class HomeSection extends Equatable {
  const HomeSection({
    required this.id,
    required this.type,
    this.title,
    this.category,
    this.tag,
    this.sort,
    this.limit,
    this.endsAt,
  });
  final int id;
  final HomeSectionType type;
  final String? title;
  final String? category;
  final String? tag;
  final String? sort;
  final int? limit;
  final DateTime? endsAt;

  factory HomeSection.fromJson(Json j) {
    final config = jMap(j, 'config');
    return HomeSection(
      id: jInt(j, 'id'),
      type: HomeSectionType.parse(jStr(j, 'type')),
      title: jStrOrNull(j, 'title_en'),
      category: jStrOrNull(config, 'category'),
      tag: jStrOrNull(config, 'tag'),
      sort: jStrOrNull(config, 'sort'),
      limit: jIntOrNull(config, 'limit'),
      endsAt: jDate(config, 'ends_at') ?? jDate(j, 'ends_at'),
    );
  }

  @override
  List<Object?> get props => [id, type, title, category, tag, sort, limit, endsAt];
}

/// `GET /home?platform=app`.
class HomePayload extends Equatable {
  const HomePayload({this.banners = const [], this.sideBanners = const [], this.sections = const []});
  final List<HomeBanner> banners;
  final List<HomeBanner> sideBanners;
  final List<HomeSection> sections;

  factory HomePayload.fromJson(Json j) => HomePayload(
        banners: jList(j['banners'], HomeBanner.fromJson),
        sideBanners: jList(j['side_banners'], HomeBanner.fromJson),
        sections: List.unmodifiable(
          jList(j['sections'], HomeSection.fromJson).where((s) => s.type != HomeSectionType.unknown),
        ),
      );

  @override
  List<Object?> get props => [banners, sideBanners, sections];
}
