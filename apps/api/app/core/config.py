"""Core configuration and environment settings for OmniAI."""

from functools import lru_cache
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Application settings loaded from environment variables or .env."""

    app_name: str = "OmniAI Platform API"
    app_version: str = "0.1.0"
    database_url: str = "sqlite:///./omniai_dev.db"

    # Supabase Auth & Storage (supports both modern sb_publishable/sb_secret and legacy keys)
    supabase_url: str = ""
    supabase_publishable_key: str = ""
    supabase_anon_key: str = ""
    supabase_secret_key: str = ""
    supabase_service_role_key: str = ""
    supabase_jwks_url: str = ""
    supabase_jwt_secret: str = ""
    supabase_storage_bucket: str = "omniai-documents"
    auth_mode: str = "dev"  # "dev" | "supabase"

    # Google Gemini (google-genai SDK)
    gemini_api_key: str = ""
    gemini_model: str = "gemini-2.5-flash"
    max_tool_rounds: int = 5

    # FreeLLMAPI unified OpenAI-compatible router
    freellmapi_base_url: str = "http://localhost:3001/v1"
    freellmapi_api_key: str = ""
    freellmapi_model: str = "qwen3.8-27b"
    llm_provider: str = "auto"  # "auto" | "gemini" | "freellmapi" | "ollama"

    # Local / Open-source Ollama configuration
    ollama_base_url: str = "http://localhost:11434"
    ollama_chat_model: str = "llama3.2"
    ollama_reasoning_model: str = "llama3.2"
    ollama_embed_model: str = "nomic-embed-text"
    demo_fallback: bool = True

    # Native macOS Bridge & Sandboxed Workspace
    jarvis_workspace_dir: str = "~/JarvisWorkspace"
    n8n_social_webhook_url: str = ""

    cors_origins: str = "http://localhost:3000,http://127.0.0.1:3000"

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]

    @property
    def is_postgres(self) -> bool:
        return self.database_url.startswith("postgres")

    @property
    def effective_supabase_public_key(self) -> str:
        return self.supabase_publishable_key or self.supabase_anon_key

    @property
    def effective_supabase_secret_key(self) -> str:
        return self.supabase_secret_key or self.supabase_service_role_key

    @property
    def effective_jwks_url(self) -> str:
        if self.supabase_jwks_url:
            return self.supabase_jwks_url
        if self.supabase_url:
            return f"{self.supabase_url.rstrip('/')}/auth/v1/.well-known/jwks.json"
        return ""

    @property
    def supabase_configured(self) -> bool:
        return bool(self.supabase_url and self.effective_supabase_public_key)


@lru_cache
def get_settings() -> Settings:
    return Settings()
