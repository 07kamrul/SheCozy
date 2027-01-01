import 'package:shecozy_app/core/api.dart';
import 'package:shecozy_app/core/json.dart';
import 'package:shecozy_app/core/models.dart';

/// One page of products with the facets the backend computed for the query.
class ProductPage {
  const ProductPage({required this.items, required this.page, required this.hasMore, this.facets = Facets.empty, this.total = 0, this.title});
  final List<ProductCard> items;
  final int page;
  final bool hasMore;
  final int total;
  final Facets facets;

  /// The name of the collection these products are in.
  final String? title;
}

class PagedList<T> {
  const PagedList({required this.items, required this.page, required this.hasMore, this.total = 0});
  final List<T> items;
  final int page;
  final bool hasMore;
  final int total;
}

/// Catalog, product detail, reviews/Q&A and search endpoints.
class CatalogRepository {
  CatalogRepository(this._api);
  final ApiClient _api;
  List<Category>? _tree;

  static String _seg(String slug) => Uri.encodeComponent(slug);

  Future<HomePayload> home() async =>
      HomePayload.fromJson(await _api.get('/home', query: const {'platform': 'app'}) as Json? ?? const {});

  /// Category tree, cached for the session once loaded (it rarely changes).
  Future<List<Category>> categories({bool refresh = false}) async {
    final cached = _tree;
    if (cached != null && !refresh) return cached;
    final tree = jList(await _api.get('/categories'), Category.fromJson);
    _tree = tree;
    return tree;
  }

  Future<ProductPage> products(ProductQuery query, {int page = 1}) async {
    final res = await _api.getPage('/products', query: query.toParams(page: page));
    return ProductPage(
      items: jList(res.items, ProductCard.fromJson),
      page: res.page,
      hasMore: res.hasMore,
      total: res.total,
      facets: Facets.fromJson(res.facets),
    );
  }

  /// The products of a campaign, in pages.
  Future<ProductPage> collection(String slug, {int page = 1}) async {
    final res = await _api.getPage('/collections/${_seg(slug)}', query: {'page': '$page'}, itemsKey: 'products');
    return ProductPage(
      items: jList(res.items, ProductCard.fromJson),
      page: res.page,
      hasMore: res.hasMore,
      total: res.total,
      title: jStrOrNull(res.data, 'name'),
    );
  }

  Future<ProductDetail> product(String slug) async =>
      ProductDetail.fromJson(await _api.get('/products/${_seg(slug)}') as Json);

  /// Related products (falls back to top sellers when there are none).
  Future<List<ProductCard>> related(String slug) async {
    final data = await _api.get('/products/${_seg(slug)}/related');
    if (data is List) return jList(data, ProductCard.fromJson);
    if (data is! Json) return const [];
    final related = jList(data['related'], ProductCard.fromJson);
    return related.isNotEmpty ? related : jList(data['top_selling'], ProductCard.fromJson);
  }

  Future<PagedList<Review>> reviews(String slug, {int page = 1}) async {
    final res = await _api.getPage('/products/${_seg(slug)}/reviews', query: {'page': '$page', 'limit': '10'});
    return PagedList(items: jList(res.items, Review.fromJson), page: res.page, hasMore: res.hasMore, total: res.total);
  }

  Future<PagedList<Question>> questions(String slug, {int page = 1}) async {
    final res = await _api.getPage('/products/${_seg(slug)}/questions', query: {'page': '$page', 'limit': '10'});
    return PagedList(items: jList(res.items, Question.fromJson), page: res.page, hasMore: res.hasMore, total: res.total);
  }

  Future<void> askQuestion(String slug, String question, {String? guestName}) => _api.post(
        '/products/${_seg(slug)}/questions',
        body: {'question': question, if (guestName != null && guestName.isNotEmpty) 'guest_name': guestName},
      );

  Future<void> stockAlert(String slug, {required int variantId, required String phone}) =>
      _api.post('/products/${_seg(slug)}/stock-alerts', body: {'variant_id': variantId, 'phone': phone});

  Future<Suggestions> suggest(String q) async =>
      Suggestions.fromJson(await _api.get('/search/suggest', query: {'q': q}) as Json? ?? const {});

  Future<List<ProductSuggestion>> imageSearch(List<int> bytes, String filename) async => jList(
        await _api.postFile('/search/image', field: 'file', bytes: bytes, filename: filename),
        ProductSuggestion.fromJson,
      );
}
