"""The shop's name and contact defaults.

What an admin saves under Settings > Store profile (the "store" setting) always wins over these; read it with
app.modules.content.store_profile. The website keeps its own fallback copy in
web/projects/storefront/src/app/core/brand.ts for when the settings cannot be loaded.
"""

STORE_KEY = "store"  # rows in the settings table
WHATSAPP_KEY = "whatsapp_number"

STORE_NAME = "SheCozy"
STORE_DOMAIN = "shecozybd.com"

# What a new shop starts with (app.seed) and what fills the gaps of an older one (scripts.refresh_store).
STORE_CONTACTS: dict[str, str] = {
    "phone": "+8801758290421",
    "email": "mdkamrulhasanewu@gmail.com",
    "address": "Dhaka, Bangladesh",
}
STORE_ADDRESS_BN = "ঢাকা, বাংলাদেশ"  # the address above; on its own, so that it never joins another one
STORE_WHATSAPP = "+8801758290421"

# Contacts are empty here on purpose: one that an admin clears must disappear, not fall back to an old one.
DEFAULT_STORE: dict[str, str] = {
    "name_en": STORE_NAME,
    "name_bn": "শিকোজি",
    "phone": "",
    "email": "",
    "address": "",
    "address_bn": "",
}

# Stands in for the source shop's numbers when a scrape is rebranded. Nobody owns it.
PLACEHOLDER_PHONE = "+880 1700-000000"
