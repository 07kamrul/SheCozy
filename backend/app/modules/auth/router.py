from fastapi import APIRouter, Cookie, Depends, Request, Response

from app.core.config import get_settings
from app.core.deps import CurrentUser, DbSession
from app.core.errors import Unauthorized
from app.core.rate_limit import ip_limiter
from app.core.responses import ApiResponse, ok
from app.modules.auth import service, social
from app.modules.auth.schemas import (
    CheckoutOtpOut,
    LoginIn,
    OtpRequestIn,
    OtpRequestOut,
    OtpVerifyIn,
    PasswordResetIn,
    RefreshIn,
    RegisterIn,
    SocialLoginIn,
    TokenPair,
    UserOut,
)

router = APIRouter(prefix="/auth", tags=["auth"])
admin_router = APIRouter(prefix="/admin/auth", tags=["admin-auth"])
REFRESH_COOKIE = "sc_refresh"
# The admin is on the shop's address, so staff have a cookie of their own and can be signed in to both.
STAFF_REFRESH_COOKIE = "sc_staff_refresh"
# Mobile carriers put many shoppers behind one address, so this only stops guessing across many accounts.
GUESS_LIMIT = 100
GUESS_WINDOW_SECONDS = 600


def _guess_limit(scope: str) -> list:
    return [Depends(ip_limiter(scope, GUESS_LIMIT, GUESS_WINDOW_SECONDS))]


def _cookie_path(name: str) -> str:
    prefix = get_settings().api_prefix
    return f"{prefix}{admin_router.prefix}/" if name == STAFF_REFRESH_COOKIE else f"{prefix}/"


def _set_refresh_cookie(response: Response, token: str, name: str = REFRESH_COOKIE) -> None:
    settings = get_settings()
    response.set_cookie(
        name,
        token,
        max_age=settings.refresh_token_days * 86400,
        httponly=True,
        secure=settings.env in ("staging", "production"),
        samesite="lax",
        path=_cookie_path(name),
    )


@router.post(
    "/otp/request",
    response_model=ApiResponse[OtpRequestOut],
    dependencies=[Depends(ip_limiter("otp", 20, 3600))],
)
async def request_otp(body: OtpRequestIn) -> dict:
    ttl, debug = await service.request_otp(body.phone, body.purpose)
    return ok(OtpRequestOut(expires_in=ttl, debug_code=debug))


@router.post(
    "/otp/verify", response_model=ApiResponse[TokenPair], dependencies=_guess_limit("otp-verify")
)
async def verify_otp(body: OtpVerifyIn, request: Request, response: Response, db: DbSession) -> dict:
    tokens = await service.verify_login_otp(
        db, body.phone, body.code, body.full_name, request.headers.get("user-agent")
    )
    _set_refresh_cookie(response, tokens.refresh_token)
    return ok(tokens)


@router.post(
    "/social", response_model=ApiResponse[TokenPair], dependencies=[Depends(ip_limiter("social", 20, 3600))]
)
async def social_login(
    body: SocialLoginIn,
    request: Request,
    response: Response,
    db: DbSession,
    verifier: social.SocialVerifier = Depends(social.get_social_verifier),
) -> dict:
    user_agent = request.headers.get("user-agent")
    tokens = await social.social_login(db, body.provider, body.token, verifier, user_agent)
    _set_refresh_cookie(response, tokens.refresh_token)
    return ok(tokens)


@router.post(
    "/otp/checkout-verify",
    response_model=ApiResponse[CheckoutOtpOut],
    dependencies=_guess_limit("otp-verify"),
)
async def verify_checkout_otp(body: OtpVerifyIn) -> dict:
    return ok(CheckoutOtpOut(otp_token=await service.verify_checkout_otp(body.phone, body.code)))


@router.post(
    "/register",
    response_model=ApiResponse[TokenPair],
    status_code=201,
    dependencies=_guess_limit("otp-verify"),
)
async def register(body: RegisterIn, request: Request, response: Response, db: DbSession) -> dict:
    tokens = await service.register(
        db,
        body.full_name,
        body.phone,
        body.code,
        body.email,
        body.password,
        request.headers.get("user-agent"),
    )
    _set_refresh_cookie(response, tokens.refresh_token)
    return ok(tokens)


@router.post("/login", response_model=ApiResponse[TokenPair], dependencies=_guess_limit("login"))
async def login(body: LoginIn, request: Request, response: Response, db: DbSession) -> dict:
    tokens = await service.login(db, body.identifier, body.password, request.headers.get("user-agent"))
    _set_refresh_cookie(response, tokens.refresh_token)
    return ok(tokens)


@router.post("/refresh", response_model=ApiResponse[TokenPair])
async def refresh(
    request: Request,
    response: Response,
    db: DbSession,
    body: RefreshIn | None = None,
    sc_refresh: str | None = Cookie(default=None),
) -> dict:
    token = (body.refresh_token if body else None) or sc_refresh
    if not token:
        raise Unauthorized("Session expired. Please log in again.", code="REFRESH_MISSING")
    tokens = await service.rotate_refresh(db, token, request.headers.get("user-agent"))
    _set_refresh_cookie(response, tokens.refresh_token)
    return ok(tokens)


@router.post("/logout", response_model=ApiResponse[None])
async def logout(
    response: Response,
    db: DbSession,
    body: RefreshIn | None = None,
    sc_refresh: str | None = Cookie(default=None),
) -> dict:
    token = (body.refresh_token if body else None) or sc_refresh
    if token:
        await service.logout(db, token)
    response.delete_cookie(REFRESH_COOKIE, path=_cookie_path(REFRESH_COOKIE))
    return ok()


@router.post(
    "/password/reset", response_model=ApiResponse[None], dependencies=_guess_limit("otp-verify")
)
async def reset_password(body: PasswordResetIn, db: DbSession) -> dict:
    await service.reset_password(db, body.phone, body.code, body.new_password)
    return ok()


@admin_router.post("/login", response_model=ApiResponse[TokenPair], dependencies=_guess_limit("login"))
async def staff_login(body: LoginIn, request: Request, response: Response, db: DbSession) -> dict:
    tokens = await service.login(
        db, body.identifier, body.password, request.headers.get("user-agent"), staff=True
    )
    _set_refresh_cookie(response, tokens.refresh_token, STAFF_REFRESH_COOKIE)
    return ok(tokens)


@admin_router.post("/refresh", response_model=ApiResponse[TokenPair])
async def staff_refresh(
    request: Request,
    response: Response,
    db: DbSession,
    body: RefreshIn | None = None,
    sc_staff_refresh: str | None = Cookie(default=None),
) -> dict:
    token = (body.refresh_token if body else None) or sc_staff_refresh
    if not token:
        raise Unauthorized("Session expired. Please log in again.", code="REFRESH_MISSING")
    tokens = await service.rotate_refresh(db, token, request.headers.get("user-agent"), staff=True)
    _set_refresh_cookie(response, tokens.refresh_token, STAFF_REFRESH_COOKIE)
    return ok(tokens)


@admin_router.post("/logout", response_model=ApiResponse[None])
async def staff_logout(
    response: Response,
    db: DbSession,
    body: RefreshIn | None = None,
    sc_staff_refresh: str | None = Cookie(default=None),
) -> dict:
    token = (body.refresh_token if body else None) or sc_staff_refresh
    if token:
        await service.logout(db, token)
    response.delete_cookie(STAFF_REFRESH_COOKIE, path=_cookie_path(STAFF_REFRESH_COOKIE))
    return ok()


@admin_router.get("/me", response_model=ApiResponse[UserOut])
async def staff_me(user: CurrentUser) -> dict:
    if user.kind != "staff":
        raise Unauthorized("Staff access required")
    return ok(service.user_out(user))
