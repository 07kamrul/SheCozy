"""The shop's name and contact defaults.

What an admin saves under Settings > Store profile (the "store" setting) always wins over these; read it with
app.modules.content.store_profile. The website keeps its own fallback copy in
web/projects/storefront/src/app/core/brand.ts for when the settings cannot be loaded.
"""

STORE_KEY = "store"  # row in the settings table

STORE_NAME = "SheCozy"
STORE_DOMAIN = "shecozy.com.bd"

# Contacts stay empty until an admin fills them in: a made-up number would send customers to a stranger.
DEFAULT_STORE: dict[str, str] = {
    "name_en": STORE_NAME,
    "name_bn": "শিকোজি",
    "phone": "",
    "email": "",
    "address": "",
}

# Stands in for the source shop's numbers when a scrape is rebranded. Nobody owns it.
PLACEHOLDER_PHONE = "+880 1700-000000"
