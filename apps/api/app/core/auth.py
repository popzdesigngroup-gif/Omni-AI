"""Authentication dependency supporting Supabase JWKS (ES256/RS256), HS256 secret, and dev mode."""

from dataclasses import dataclass
from functools import lru_cache
from typing import Optional

from fastapi import Header, HTTPException, status
import jwt
from jwt import PyJWKClient

from app.core.config import get_settings

DEFAULT_WORKSPACE_ID = "00000000-0000-0000-0000-000000000001"
DEFAULT_DEV_USER_ID = "00000000-0000-0000-0000-000000000010"


@dataclass
class AuthContext:
    user_id: str
    email: str
    role: str
    workspace_id: str
    auth_provider: str


@lru_cache(maxsize=4)
def _get_jwks_client(jwks_url: str) -> PyJWKClient:
    return PyJWKClient(jwks_url, cache_keys=True, lifespan=3600)


def verify_supabase_token(token: str) -> dict:
    """Verify a Supabase JWT via JWKS (ES256/RS256) or legacy HS256 secret."""
    settings = get_settings()
    header = jwt.get_unverified_header(token)
    alg = str(header.get("alg", ""))

    # Modern Supabase projects sign JWTs asymmetrically (ES256 / RS256) with JWKS
    if alg in ("ES256", "RS256") and settings.effective_jwks_url:
        jwk_client = _get_jwks_client(settings.effective_jwks_url)
        signing_key = jwk_client.get_signing_key_from_jwt(token)
        return jwt.decode(
            token,
            signing_key.key,
            algorithms=["ES256", "RS256"],
            audience="authenticated",
        )

    if settings.supabase_jwt_secret:
        return jwt.decode(
            token,
            settings.supabase_jwt_secret,
            algorithms=["HS256"],
            audience="authenticated",
        )

    if settings.effective_jwks_url:
        jwk_client = _get_jwks_client(settings.effective_jwks_url)
        signing_key = jwk_client.get_signing_key_from_jwt(token)
        return jwt.decode(
            token,
            signing_key.key,
            algorithms=["ES256", "RS256"],
            audience="authenticated",
        )

    raise jwt.InvalidTokenError("No Supabase JWKS URL or JWT secret configured.")


async def get_current_user(
    authorization: Optional[str] = Header(default=None),
) -> AuthContext:
    """Validate Supabase JWT if provided/required, or return local dev workspace user."""
    settings = get_settings()

    if authorization and authorization.startswith("Bearer "):
        token = authorization.removeprefix("Bearer ").strip()
        try:
            payload = verify_supabase_token(token)
            return AuthContext(
                user_id=str(payload.get("sub", DEFAULT_DEV_USER_ID)),
                email=str(payload.get("email", "member@omniai.local")),
                role=str(payload.get("role", "authenticated")),
                workspace_id=DEFAULT_WORKSPACE_ID,
                auth_provider="supabase",
            )
        except Exception as exc:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail=f"Invalid Supabase access token: {exc}",
            ) from exc

    if settings.auth_mode == "supabase" and (
        settings.effective_jwks_url or settings.supabase_jwt_secret
    ):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Missing Bearer token for Supabase authentication.",
        )

    return AuthContext(
        user_id=DEFAULT_DEV_USER_ID,
        email="builder@omniai.local",
        role="admin",
        workspace_id=DEFAULT_WORKSPACE_ID,
        auth_provider="dev",
    )
