# 16 — Licences of fonts, icons and libraries

What the shop is built with, who owns it, and what we have to do in return. Versions are the ones installed on
31 December 2026. All of it may be used in a commercial shop.

## Fonts

All fonts are served from our own site, not from Google. Each is under the **SIL Open Font License 1.1**: free for
commercial use, but the font files may not be sold on their own, and the licence text must travel with them. It does, in
[OFL.txt](../web/projects/storefront/public/fonts/OFL.txt).

| Font | Used for | Copyright |
|---|---|---|
| Playfair Display, shipped as "Cozy Display" | English headings | 2017 The Playfair Display Project Authors |
| Plus Jakarta Sans | English text | 2020 The Plus Jakarta Sans Project Authors |
| Noto Sans Bengali | Bangla text and headings, the ৳ sign | 2022 The Noto Project Authors |

"Playfair Display" is a reserved name: a changed copy, even one with fewer letters, may not carry it. Ours is renamed.

The mobile app carries its own copies in `mobile/fonts`, with their licence in [OFL.txt](../mobile/fonts/OFL.txt): Cozy
Display (headings), Poppins (text, 2020 The Poppins Project Authors) and Red Hat Mono (codes and phone numbers, 2024 The
Red Hat Project Authors).

## Icons and pictures

| What | Licence | What we do |
|---|---|---|
| Lucide 1.97.0 (line icons) | ISC; some icons come from Feather, MIT, Cole Bemis | Notice shipped in [third-party-notices.txt](../web/projects/storefront/public/third-party-notices.txt) |
| Simple Icons 16.42.0 (Facebook, Instagram, Messenger, TikTok, WhatsApp, YouTube) | CC0 1.0 | The marks remain trademarks of their owners. Use them only to link to those services |
| Home page photo (`hero-comfort.v1.webp`) | Taken from the Stitch design files in `Stitch/`; no licence came with it | Confirm that Stitch pictures may be used in a shop, or upload your own banner in the admin panel, which replaces it |
| Bow logo, favicon, share picture, "no photo" picture | Our own drawings | Nothing |

Product photos are the owner's responsibility: upload only photos you took, or have written permission to use.

## Web libraries

| Library | Version | Licence |
|---|---|---|
| Angular (`@angular/*`) | 22.3 | MIT |
| Express | 5.3.0 | MIT |
| RxJS | 7.8.2 | Apache-2.0 |
| tslib | 2.9.1 | 0BSD |

These and the packages they bring in are MIT, ISC, BSD, Apache-2.0, 0BSD or BlueOak. Their notices are collected in the
`3rdpartylicenses.txt` that each production build writes.

Two build tools have other terms: `lightningcss` (MPL-2.0) and `caniuse-lite` (CC-BY-4.0). They run while building and are
not sent to visitors, so nothing further is needed.

## Backend libraries

| Library | Version | Licence |
|---|---|---|
| FastAPI | 0.168.0 | MIT |
| Uvicorn | 0.56.0 | BSD-3-Clause |
| SQLAlchemy | 2.1.10 | MIT |
| **psycopg, psycopg-binary** | 3.3.10 | **LGPL-3.0-only** |
| Alembic | 1.20.1 | MIT |
| Pydantic, pydantic-settings | 2.14.4, 2.16.4 | MIT |
| email-validator | 2.4.0 | Unlicense |
| PyJWT | 2.15.1 | MIT |
| argon2-cffi | 25.1.0 | MIT |
| redis | 8.2.0 | MIT |
| Celery | 5.7.0 | BSD-3-Clause |
| httpx | 0.29.0 | BSD-3-Clause |
| structlog | 26.1.0 | MIT or Apache-2.0 |
| python-multipart | 0.0.34 | Apache-2.0 |
| Pillow | 13.0.0 | MIT-CMU |
| nh3 | 0.3.8 | MIT |
| NumPy | 2.5.5 | BSD-3-Clause, with parts under 0BSD, MIT, Zlib and CC0 |
| sentry-sdk | 3.1.0 | MIT |
| Beautiful Soup | 4.15.0 | MIT |
| lxml | 6.2.1 | BSD-3-Clause |

Of the packages these bring in, `certifi` and `pathspec` are MPL-2.0. The rest are permissive.

The LGPL and MPL ask something only when the software itself is handed to someone else. Running the shop on our own server
is not that. If the backend is ever sold or given away, keep these packages unmodified and replaceable, and include their
licences.

**Not checked:** the optional `imagesearch` extra (`torch`, `open-clip-torch` and the model it downloads). It is not
installed here. Check its terms before turning it on.

## Checking again

```bash
cd web && npx license-checker-rseidelsohn --summary   # downloads the tool
cd backend && uvx pip-licenses --python .venv/bin/python
```
