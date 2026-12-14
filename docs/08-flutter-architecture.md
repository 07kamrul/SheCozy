# 08 — Flutter Mobile App Architecture

## 1. Stack
| Concern | Choice |
|---|---|
| Framework | Flutter (latest stable), Dart 3 (records, sealed classes, patterns) |
| State | `flutter_bloc` (Bloc for event-driven flows like checkout/auth; Cubit for simple screens) |
| DI | `get_it` + `injectable` |
| Navigation | `go_router` (deep links, auth redirects, `StatefulShellRoute` for the bottom nav) |
| Networking | `dio` + interceptors (auth refresh, error mapping, logging in debug); API client **generated from OpenAPI** (`openapi-generator` dart-dio) or hand-written with `retrofit` |
| Models | `freezed` + `json_serializable` |
| Functional errors | `fpdart` `Either<Failure, T>` (or sealed `Result`) |
| Storage | `flutter_secure_storage` (tokens), `hive_ce` / `shared_preferences` (cart cache, recent searches, settings) |
| Images | `cached_network_image`, `photo_view` (zoom), `image_picker` + `image_cropper` (image search) |
| Payments | bKash / SSLCommerz hosted pages in `webview_flutter`, with return-URL interception (avoids heavy native SDKs) |
| Push | `firebase_messaging` + `flutter_local_notifications` |
| Analytics | `firebase_analytics` (GA4) + Meta App Events |
| i18n | `flutter_localizations` + ARB files (en, bn) via `intl` |
| Crash | Sentry or Firebase Crashlytics |
| Testing | `bloc_test`, `mocktail`, widget tests, golden tests, `integration_test` |

## 2. Layered, feature-first structure

```
mobile/
├── lib/
│   ├── main_dev.dart  main_staging.dart  main_prod.dart   # flavors
│   ├── app/
│   │   ├── app.dart                 # MaterialApp.router, theme, localization
│   │   ├── router.dart              # go_router config + guards
│   │   ├── di.dart                  # get_it setup
│   │   └── theme/                   # SheCozy tokens: colors, typography (Poppins + Hind Siliguri), spacing
│   ├── core/
│   │   ├── network/  (dio client, interceptors, api_exception → Failure)
│   │   ├── error/    (Failure sealed class)
│   │   ├── utils/    (money formatter ৳, bd phone validator, debouncer)
│   │   └── widgets/  (ScButton, ScProductCard, ScPrice, ScEmptyState, ScShimmer, ScBottomSheet)
│   └── features/
│       ├── auth/
│       │   ├── data/        (auth_remote_ds.dart, auth_repository_impl.dart, dto/)
│       │   ├── domain/      (entities/, auth_repository.dart, usecases/request_otp.dart, verify_otp.dart)
│       │   └── presentation/(bloc/auth_bloc.dart, pages/login_page.dart, otp_page.dart, widgets/)
│       ├── home/  catalog/  product/  search/  image_search/
│       ├── cart/  checkout/  payment/
│       ├── orders/  wishlist/  addresses/  returns/  reviews/
│       ├── notifications/  account/  content/
└── test/  integration_test/
```

**Dependency rule:** `presentation → domain ← data`. The domain layer is pure Dart and knows nothing about Flutter, dio or JSON.

## 3. Global BLoCs (provided at the app root)
| BLoC | Responsibility |
|---|---|
| `AuthBloc` | Session state (unknown / authenticated / guest); listens for token-expired events from the interceptor |
| `CartBloc` | Server cart sync, optimistic updates, guest-cart merge on login, badge count |
| `WishlistCubit` | IDs set for heart icons |
| `SettingsCubit` | Language, notification preferences |
| `ConnectivityCubit` | Offline banner |

Feature BLoCs (`ProductListBloc` with filters + pagination, `ProductDetailCubit`, `CheckoutBloc` as a multi-step state machine, `OrderTrackingCubit`) are created per route.

## 4. Checkout flow (CheckoutBloc states)
`CheckoutInitial → AddressStep → ShippingQuoted(fee) → PaymentMethodSelected → Placing → (COD) OrderPlaced | (prepaid) AwaitingPayment(url) → PaymentVerifying → OrderPlaced | PaymentFailed(retry/COD fallback)`

The app sends an `Idempotency-Key` (UUID per checkout attempt), so retrying over a flaky network never creates duplicate orders.

## 5. Platform concerns
- **Deep links:** Android App Links + iOS Universal Links for `https://shecozy.com.bd/product/*`, `/category/*`, `/order/*`. This needs `assetlinks.json` and `apple-app-site-association` served by the web app.
- **Push topics:** `all`, `lang_bn`, `lang_en`, plus per-user tokens registered via `POST /me/devices`. Notification text stays neutral.
- **Store compliance:**
  - Lingerie apps must follow Google Play and App Store rules on sexual content. Use non-explicit images and set the content rating correctly.
  - iOS: the App Store requires **Sign in with Apple** if Google/Facebook login is offered.
  - In-app account deletion is required.
- **Performance:** image sizes chosen from the CDN variants (300/600 px); list virtualization (`ListView.builder`/`SliverGrid`); shimmer skeletons.
- **Responsive:** phone-first, with a 2→3→4 column product grid on tablets via `LayoutBuilder` breakpoints.
- **Force update:** `GET /app/config` returns `min_supported_version`, the maintenance flag and feature flags.
