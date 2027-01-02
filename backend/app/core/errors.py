"""Application error hierarchy mapped to the API error envelope."""

from typing import Any

import structlog
from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException

from app.core.error_texts import bangla_error

log = structlog.get_logger()


class AppError(Exception):
    status_code = 400
    code = "BAD_REQUEST"

    def __init__(self, message: str, code: str | None = None, details: dict[str, Any] | None = None):
        super().__init__(message)
        self.message = message
        self.code = code or self.code
        self.details = details or {}

    @property
    def message_bn(self) -> str | None:
        """The message in Bangla. None for what only staff are told."""
        return bangla_error(self.code, self.message, self.details)


class NotFound(AppError):
    status_code = 404
    code = "NOT_FOUND"


class Conflict(AppError):
    status_code = 409
    code = "CONFLICT"


class Unauthorized(AppError):
    status_code = 401
    code = "UNAUTHORIZED"


class Forbidden(AppError):
    status_code = 403
    code = "FORBIDDEN"


class TooManyRequests(AppError):
    status_code = 429
    code = "TOO_MANY_REQUESTS"


class ProviderError(AppError):
    status_code = 502
    code = "PROVIDER_ERROR"


def _body(code: str, message: str, details: Any = None) -> dict[str, Any]:
    message_bn = bangla_error(code, message, details if isinstance(details, dict) else {})
    error = {"code": code, "message": message, "message_bn": message_bn, "details": details}
    return {"success": False, "data": None, "error": error}


def register_exception_handlers(app: FastAPI) -> None:
    @app.exception_handler(AppError)
    async def _app_error(_: Request, exc: AppError) -> JSONResponse:
        return JSONResponse(_body(exc.code, exc.message, exc.details), status_code=exc.status_code)

    @app.exception_handler(RequestValidationError)
    async def _validation(_: Request, exc: RequestValidationError) -> JSONResponse:
        errors = [
            {"field": ".".join(str(p) for p in e["loc"][1:]), "message": e["msg"]} for e in exc.errors()
        ]
        return JSONResponse(_body("VALIDATION_ERROR", "Invalid input", errors), status_code=422)

    @app.exception_handler(StarletteHTTPException)
    async def _http(_: Request, exc: StarletteHTTPException) -> JSONResponse:
        return JSONResponse(_body("HTTP_ERROR", str(exc.detail)), status_code=exc.status_code)

    @app.exception_handler(Exception)
    async def _unhandled(request: Request, exc: Exception) -> JSONResponse:
        log.exception("unhandled_error", path=request.url.path)
        return JSONResponse(
            _body("INTERNAL_ERROR", "Something went wrong. Please try again."), status_code=500
        )
