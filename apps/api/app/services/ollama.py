"""Async Ollama client for local/open-source LLM chat and embeddings."""

from __future__ import annotations

import hashlib
import math
import re
from typing import Any

import httpx

from app.core.config import get_settings

EMBED_DIM = 768


def _deterministic_embedding(text: str, dim: int = EMBED_DIM) -> list[float]:
    """Generate a normalized deterministic n-gram hash embedding when Ollama is offline."""
    vec = [0.0] * dim
    tokens = re.findall(r"[a-z0-9_]+", text.lower())
    if not tokens:
        vec[0] = 1.0
        return vec
    # Combine unigrams and bigrams so semantic keyword overlap behaves sensibly in fallback mode
    features = list(tokens) + [f"{tokens[i]}_{tokens[i+1]}" for i in range(len(tokens) - 1)]
    for feat in features:
        digest = hashlib.sha256(feat.encode("utf-8")).digest()
        idx = int.from_bytes(digest[:4], "big") % dim
        sign = 1.0 if (digest[4] & 1) == 0 else -1.0
        vec[idx] += sign
    norm = math.sqrt(sum(v * v for v in vec)) or 1.0
    return [v / norm for v in vec]


class OllamaService:
    """Wrapper over the Ollama REST API with graceful health reporting and dev fallback."""

    def __init__(self) -> None:
        self.settings = get_settings()

    @property
    def base_url(self) -> str:
        return self.settings.ollama_base_url.rstrip("/")

    async def status(self) -> dict[str, Any]:
        """Check whether Ollama is reachable and list installed models."""
        try:
            async with httpx.AsyncClient(timeout=2.5) as client:
                resp = await client.get(f"{self.base_url}/api/tags")
                resp.raise_for_status()
                data = resp.json()
                models = [m.get("name", "") for m in data.get("models", []) if m.get("name")]
                return {
                    "online": True,
                    "base_url": self.base_url,
                    "models": models,
                    "default_chat_model": self.settings.ollama_chat_model,
                    "default_embed_model": self.settings.ollama_embed_model,
                }
        except Exception as exc:
            return {
                "online": False,
                "base_url": self.base_url,
                "models": [self.settings.ollama_chat_model, self.settings.ollama_embed_model],
                "default_chat_model": self.settings.ollama_chat_model,
                "default_embed_model": self.settings.ollama_embed_model,
                "error": str(exc),
                "hint": "Run `ollama serve` and `ollama pull llama3.2` + `ollama pull nomic-embed-text`.",
            }

    async def chat(
        self,
        messages: list[dict[str, str]],
        model: str | None = None,
        temperature: float = 0.3,
    ) -> tuple[str, str, str]:
        """Return (content, model_used, provider_status)."""
        chosen_model = model or self.settings.ollama_chat_model
        payload = {
            "model": chosen_model,
            "messages": messages,
            "stream": False,
            "options": {"temperature": temperature},
        }
        try:
            async with httpx.AsyncClient(timeout=60.0) as client:
                resp = await client.post(f"{self.base_url}/api/chat", json=payload)
                resp.raise_for_status()
                data = resp.json()
                content = data.get("message", {}).get("content", "").strip()
                if content:
                    return content, chosen_model, "ollama-live"
        except Exception as exc:
            if not self.settings.demo_fallback:
                raise RuntimeError(f"Ollama chat failed ({chosen_model}): {exc}") from exc

        # Demo fallback when Ollama is not running locally yet
        user_msg = next((m["content"] for m in reversed(messages) if m["role"] == "user"), "")
        system_msg = next((m["content"] for m in messages if m["role"] == "system"), "")
        fallback_reply = self._build_demo_reply(user_msg, system_msg, chosen_model)
        return fallback_reply, chosen_model, "demo-fallback"

    async def embed(self, text: str, model: str | None = None) -> tuple[list[float], str]:
        """Return (768-dim vector, provider_status)."""
        embed_model = model or self.settings.ollama_embed_model
        try:
            async with httpx.AsyncClient(timeout=20.0) as client:
                resp = await client.post(
                    f"{self.base_url}/api/embeddings",
                    json={"model": embed_model, "prompt": text},
                )
                resp.raise_for_status()
                vec = resp.json().get("embedding")
                if isinstance(vec, list) and len(vec) > 0:
                    # Pad or truncate to 768 dims to match pgvector(768) column
                    if len(vec) < EMBED_DIM:
                        vec = vec + [0.0] * (EMBED_DIM - len(vec))
                    elif len(vec) > EMBED_DIM:
                        vec = vec[:EMBED_DIM]
                    return [float(x) for x in vec], "ollama-live"
        except Exception as exc:
            if not self.settings.demo_fallback:
                raise RuntimeError(f"Ollama embeddings failed ({embed_model}): {exc}") from exc

        return _deterministic_embedding(text, EMBED_DIM), "demo-fallback"

    def _build_demo_reply(self, user_msg: str, system_msg: str, model: str) -> str:
        snippet = user_msg.strip()[:300]
        role_hint = ""
        if "context" in system_msg.lower() or "document" in system_msg.lower():
            role_hint = (
                "\n\n*Document context was retrieved and attached to this prompt. "
                "Start Ollama to synthesize full natural-language answers from the citations.*"
            )
        return (
            f"**[Ollama Offline — Local Demo Preview (`{model}`)]**\n\n"
            f"Received prompt: _{snippet}_\n\n"
            "To switch from demo preview to live local inference:\n"
            "1. Install & start Ollama: `ollama serve`\n"
            f"2. Pull models: `ollama pull {model}` and `ollama pull {self.settings.ollama_embed_model}`"
            f"{role_hint}"
        )


ollama_service = OllamaService()
