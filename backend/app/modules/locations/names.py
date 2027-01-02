"""Bangla names of the places the shop delivers to."""

from collections.abc import Mapping

from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.modules.locations.models import OTHER_AREA, OTHER_AREA_BN, Area, District, Division

# A district and the division named after it share an entry.
PLACES_BN: Mapping[str, str] = {
    OTHER_AREA: OTHER_AREA_BN,
    # Dhaka
    "Dhaka": "ঢাকা",
    "Gazipur": "গাজীপুর",
    "Narayanganj": "নারায়ণগঞ্জ",
    "Narsingdi": "নরসিংদী",
    "Manikganj": "মানিকগঞ্জ",
    "Munshiganj": "মুন্সিগঞ্জ",
    "Tangail": "টাঙ্গাইল",
    "Kishoreganj": "কিশোরগঞ্জ",
    "Faridpur": "ফরিদপুর",
    "Gopalganj": "গোপালগঞ্জ",
    "Madaripur": "মাদারীপুর",
    "Rajbari": "রাজবাড়ী",
    "Shariatpur": "শরীয়তপুর",
    # Chattogram
    "Chattogram": "চট্টগ্রাম",
    "Cox's Bazar": "কক্সবাজার",
    "Cumilla": "কুমিল্লা",
    "Feni": "ফেনী",
    "Noakhali": "নোয়াখালী",
    "Rangamati": "রাঙ্গামাটি",
    "Bandarban": "বান্দরবান",
    "Khagrachhari": "খাগড়াছড়ি",
    "Brahmanbaria": "ব্রাহ্মণবাড়িয়া",
    "Chandpur": "চাঁদপুর",
    "Lakshmipur": "লক্ষ্মীপুর",
    # Khulna
    "Khulna": "খুলনা",
    "Jashore": "যশোর",
    "Satkhira": "সাতক্ষীরা",
    "Bagerhat": "বাগেরহাট",
    "Kushtia": "কুষ্টিয়া",
    "Chuadanga": "চুয়াডাঙ্গা",
    "Meherpur": "মেহেরপুর",
    "Jhenaidah": "ঝিনাইদহ",
    "Magura": "মাগুরা",
    "Narail": "নড়াইল",
    # Rajshahi
    "Rajshahi": "রাজশাহী",
    "Bogura": "বগুড়া",
    "Pabna": "পাবনা",
    "Sirajganj": "সিরাজগঞ্জ",
    "Natore": "নাটোর",
    "Naogaon": "নওগাঁ",
    "Joypurhat": "জয়পুরহাট",
    "Chapainawabganj": "চাঁপাইনবাবগঞ্জ",
    # Barishal
    "Barishal": "বরিশাল",
    "Patuakhali": "পটুয়াখালী",
    "Bhola": "ভোলা",
    "Pirojpur": "পিরোজপুর",
    "Barguna": "বরগুনা",
    "Jhalokati": "ঝালকাঠি",
    # Sylhet
    "Sylhet": "সিলেট",
    "Moulvibazar": "মৌলভীবাজার",
    "Habiganj": "হবিগঞ্জ",
    "Sunamganj": "সুনামগঞ্জ",
    # Rangpur
    "Rangpur": "রংপুর",
    "Dinajpur": "দিনাজপুর",
    "Kurigram": "কুড়িগ্রাম",
    "Gaibandha": "গাইবান্ধা",
    "Nilphamari": "নীলফামারী",
    "Panchagarh": "পঞ্চগড়",
    "Thakurgaon": "ঠাকুরগাঁও",
    "Lalmonirhat": "লালমনিরহাট",
    # Mymensingh
    "Mymensingh": "ময়মনসিংহ",
    "Jamalpur": "জামালপুর",
    "Netrokona": "নেত্রকোণা",
    "Sherpur": "শেরপুর",
    # Areas of the cities
    "Mirpur": "মিরপুর",
    "Dhanmondi": "ধানমন্ডি",
    "Uttara": "উত্তরা",
    "Bashundhara": "বসুন্ধরা",
    "Motijheel": "মতিঝিল",
    "Old Dhaka": "পুরান ঢাকা",
    "Tongi": "টঙ্গী",
    "Sreepur": "শ্রীপুর",
    "Siddhirganj": "সিদ্ধিরগঞ্জ",
    "Fatullah": "ফতুল্লা",
}


async def name_places_in_bangla(db: AsyncSession) -> None:
    """Older versions saved the English name of a place twice. Names that the shop chose itself stay."""
    for model in (Division, District, Area):
        rows = await db.execute(select(model.id, model.name_en).where(model.name_bn == model.name_en))
        named = [{"id": id_, "name_bn": PLACES_BN[name]} for id_, name in rows if name in PLACES_BN]
        if named:
            await db.execute(update(model), named)
