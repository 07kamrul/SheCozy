from typing import Literal

from pydantic import BaseModel, EmailStr, Field

from app.core.responses import Schema


class OtpRequestIn(BaseModel):
    phone: str = Field(min_length=10, max_length=16)
    purpose: Literal["login", "checkout", "reset", "register"] = "login"


class OtpRequestOut(BaseModel):
    expires_in: int
    debug_code: str | None = None


class OtpVerifyIn(BaseModel):
    phone: str = Field(min_length=10, max_length=16)
    code: str = Field(pattern=r"^\d{6}$")
    purpose: Literal["login", "checkout"] = "login"
    full_name: str | None = Field(None, max_length=120)


class RegisterIn(BaseModel):
    full_name: str = Field(min_length=2, max_length=120)
    phone: str = Field(min_length=10, max_length=16)
    code: str = Field(pattern=r"^\d{6}$", description="SMS code requested with purpose=register")
    email: EmailStr | None = None
    password: str = Field(min_length=8, max_length=128)


class LoginIn(BaseModel):
    identifier: str = Field(min_length=3, max_length=120, description="Phone or email")
    password: str = Field(min_length=1, max_length=128)


class SocialLoginIn(BaseModel):
    provider: Literal["google", "facebook"]
    token: str = Field(min_length=10, max_length=4096, description="Google ID token or Facebook access token")


class RefreshIn(BaseModel):
    refresh_token: str | None = None


class PasswordResetIn(BaseModel):
    phone: str
    code: str = Field(pattern=r"^\d{6}$")
    new_password: str = Field(min_length=8, max_length=128)


class UserOut(Schema):
    id: int
    kind: str
    full_name: str | None
    phone: str | None
    email: str | None
    locale: str
    is_phone_verified: bool
    marketing_opt_in: bool
    affiliate_code: str | None = None
    permissions: list[str] = []


class TokenPair(BaseModel):
    access_token: str
    refresh_token: str
    token_type: str = "bearer"
    expires_in: int
    user: UserOut


class CheckoutOtpOut(BaseModel):
    otp_token: str
