"""The store profile an admin edits under Settings: the shop's name and contact details."""

from sqlalchemy.ext.asyncio import AsyncSession

from app.core.brand import DEFAULT_STORE, STORE_KEY
from app.modules.content.models import Setting


async def store_profile(db: AsyncSession) -> dict[str, str]:
    """The saved profile, with the default wherever a value is missing, blank or not text."""
    setting = await db.get(Setting, STORE_KEY)
    saved = setting.value if setting and isinstance(setting.value, dict) else {}
    texts = {key: saved[key].strip() for key in DEFAULT_STORE if isinstance(saved.get(key), str)}
    return {**DEFAULT_STORE, **{key: text for key, text in texts.items() if text}}


async def store_name(db: AsyncSession) -> str:
    return (await store_profile(db))["name_en"]
