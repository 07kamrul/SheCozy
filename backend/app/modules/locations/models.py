from decimal import Decimal

from sqlalchemy import ForeignKey, Numeric, SmallInteger, String
from sqlalchemy.orm import Mapped, mapped_column

from app.core.db import Base, IdMixin

# Every district has this one besides its listed areas, so nobody has to pick an area that is not theirs.
OTHER_AREA = "Other area"
OTHER_AREA_BN = "অন্য এলাকা"


class ShippingZone(IdMixin, Base):
    __tablename__ = "shipping_zones"
    code: Mapped[str] = mapped_column(String(30), unique=True)  # inside_dhaka | sub_dhaka | outside_dhaka
    name: Mapped[str] = mapped_column(String(60))
    base_fee: Mapped[Decimal] = mapped_column(Numeric(12, 2))
    per_kg_extra: Mapped[Decimal] = mapped_column(Numeric(12, 2), default=Decimal("0"))
    free_shipping_threshold: Mapped[Decimal | None] = mapped_column(Numeric(12, 2))
    est_days_min: Mapped[int] = mapped_column(SmallInteger, default=1)
    est_days_max: Mapped[int] = mapped_column(SmallInteger, default=3)


class Division(IdMixin, Base):
    __tablename__ = "divisions"
    name_en: Mapped[str] = mapped_column(String(60), unique=True)
    name_bn: Mapped[str] = mapped_column(String(60))


class District(IdMixin, Base):
    __tablename__ = "districts"
    division_id: Mapped[int] = mapped_column(ForeignKey("divisions.id"), index=True)
    name_en: Mapped[str] = mapped_column(String(60))
    name_bn: Mapped[str] = mapped_column(String(60))


class Area(IdMixin, Base):
    __tablename__ = "areas"
    district_id: Mapped[int] = mapped_column(ForeignKey("districts.id"), index=True)
    name_en: Mapped[str] = mapped_column(String(80))
    name_bn: Mapped[str] = mapped_column(String(80))
    shipping_zone_id: Mapped[int] = mapped_column(ForeignKey("shipping_zones.id"))
