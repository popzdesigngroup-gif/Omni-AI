"""Unified async LLM & Embedding client supporting FreeLLMAPI (OpenAI-compatible) + Ollama + fallback."""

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
    features = list(tokens) + [f"{tokens[i]}_{tokens[i+1]}" for i in range(len(tokens) - 1)]
    for feat in features:
        digest = hashlib.sha256(feat.encode("utf-8")).digest()
        idx = int.from_bytes(digest[:4], "big") % dim
        sign = 1.0 if (digest[4] & 1) == 0 else -1.0
        vec[idx] += sign
    norm = math.sqrt(sum(v * v for v in vec)) or 1.0
    return [v / norm for v in vec]


class OllamaService:
    """Unified LLM provider preferring FreeLLMAPI when configured, with Ollama & demo fallbacks."""

    @property
    def settings(self):
        return get_settings()

    @property
    def base_url(self) -> str:
        return self.settings.ollama_base_url.rstrip("/")

    @property
    def freellm_base_url(self) -> str:
        return self.settings.freellmapi_base_url.rstrip("/")

    @property
    def freellm_enabled(self) -> bool:
        return bool(self.settings.freellmapi_api_key) and self.settings.llm_provider in (
            "auto",
            "freellmapi",
        )

    @property
    def gemini_enabled(self) -> bool:
        return bool(self.settings.gemini_api_key) and self.settings.llm_provider in (
            "auto",
            "gemini",
        )

    async def _freellm_status(self) -> dict[str, Any]:
        if not self.settings.freellmapi_api_key:
            return {"online": False, "configured": False, "models": []}
        try:
            async with httpx.AsyncClient(timeout=2.5) as client:
                resp = await client.get(
                    f"{self.freellm_base_url}/models",
                    headers={"Authorization": f"Bearer {self.settings.freellmapi_api_key}"},
                )
                resp.raise_for_status()
                items = resp.json().get("data", [])
                available = [
                    m["id"]
                    for m in items
                    if m.get("id") and m.get("available", True)
                ][:24]
                return {
                    "online": True,
                    "configured": True,
                    "base_url": self.freellm_base_url,
                    "default_model": self.settings.freellmapi_model,
                    "models": available,
                }
        except Exception as exc:
            return {
                "online": False,
                "configured": True,
                "base_url": self.freellm_base_url,
                "default_model": self.settings.freellmapi_model,
                "models": [self.settings.freellmapi_model, "auto", "fusion"],
                "error": str(exc),
            }

    async def status(self) -> dict[str, Any]:
        """Check FreeLLMAPI and Ollama reachability and list installed models."""
        freellm = await self._freellm_status()
        ollama_online = False
        ollama_models: list[str] = []
        ollama_error: str | None = None

        try:
            async with httpx.AsyncClient(timeout=2.5) as client:
                resp = await client.get(f"{self.base_url}/api/tags")
                resp.raise_for_status()
                data = resp.json()
                ollama_models = [m.get("name", "") for m in data.get("models", []) if m.get("name")]
                ollama_online = True
        except Exception as exc:
            ollama_error = str(exc)

        combined_models = list(
            dict.fromkeys(
                [
                    *([self.settings.gemini_model] if self.gemini_enabled else []),
                    *freellm.get("models", []),
                    *ollama_models,
                ]
            )
        )
        primary_online = self.gemini_enabled or freellm.get("online", False) or ollama_online
        active_provider = (
            "gemini"
            if self.gemini_enabled and self.settings.llm_provider == "gemini"
            else "freellmapi"
            if freellm.get("online") and self.settings.llm_provider != "ollama"
            else "gemini"
            if self.gemini_enabled
            else "ollama"
            if ollama_online
            else "demo-fallback"
        )
        default_chat = (
            self.settings.gemini_model
            if active_provider == "gemini"
            else self.settings.freellmapi_model
            if active_provider == "freellmapi"
            else self.settings.ollama_chat_model
        )

        out: dict[str, Any] = {
            "online": primary_online,
            "active_provider": active_provider,
            "base_url": freellm.get("base_url") if active_provider == "freellmapi" else self.base_url,
            "models": combined_models or [default_chat, self.settings.ollama_embed_model],
            "default_chat_model": default_chat,
            "default_embed_model": self.settings.ollama_embed_model,
            "gemini_configured": self.gemini_enabled,
            "freellmapi": freellm,
            "ollama_online": ollama_online,
        }
        if not primary_online:
            out["error"] = ollama_error or freellm.get("error", "No LLM runtime reachable.")
            out["hint"] = "Start FreeLLMAPI on :3001 or run `ollama serve`."
        return out

    async def chat(
        self,
        messages: list[dict[str, str]],
        model: str | None = None,
        temperature: float = 0.3,
    ) -> tuple[str, str, str]:
        """Return (content, model_used, provider_status)."""
        # 0. Try Google Gemini (google-genai) when configured and requested or set as primary
        if self.gemini_enabled and (
            self.settings.llm_provider == "gemini"
            or (model and model.startswith("gemini"))
            or not self.freellm_enabled
        ):
            try:
                from google import genai
                from google.genai import types

                chosen_gemini = model if (model and model.startswith("gemini")) else self.settings.gemini_model
                sys_inst = "\n".join(m["content"] for m in messages if m["role"] == "system") or None
                contents = [
                    types.Content(
                        role="model" if m["role"] in ("assistant", "model") else "user",
                        parts=[types.Part.from_text(text=m["content"])],
                    )
                    for m in messages
                    if m["role"] != "system"
                ]
                client = genai.Client(api_key=self.settings.gemini_api_key)
                resp = await client.aio.models.generate_content(
                    model=chosen_gemini,
                    contents=contents,
                    config=types.GenerateContentConfig(
                        system_instruction=sys_inst,
                        temperature=temperature,
                    ),
                )
                text = (resp.text or "").strip()
                if text:
                    return text, chosen_gemini, "gemini-live"
            except Exception:
                pass

        # 1. Try FreeLLMAPI (OpenAI-compatible) when configured
        if self.freellm_enabled:
            chosen_fl_model = (
                self.settings.freellmapi_model
                if not model or model == self.settings.ollama_chat_model
                else model
            )
            candidates = list(dict.fromkeys([chosen_fl_model, "auto"]))
            for candidate in candidates:
                try:
                    async with httpx.AsyncClient(timeout=25.0) as client:
                        resp = await client.post(
                            f"{self.freellm_base_url}/chat/completions",
                            headers={
                                "Authorization": f"Bearer {self.settings.freellmapi_api_key}",
                                "Content-Type": "application/json",
                            },
                            json={
                                "model": candidate,
                                "messages": messages,
                                "temperature": temperature,
                                "stream": False,
                            },
                        )
                        resp.raise_for_status()
                        data = resp.json()
                        choices = data.get("choices") or []
                        if choices:
                            msg_obj = choices[0].get("message", {})
                            content = (msg_obj.get("content") or msg_obj.get("reasoning") or "").strip()
                            used_model = str(data.get("model") or candidate)
                            if content:
                                return content, used_model, "freellmapi-live"
                except Exception:
                    continue

        # 2. Try local Ollama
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
                raise RuntimeError(f"LLM chat failed ({chosen_model}): {exc}") from exc

        # 3. Deterministic demo fallback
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
                "Start FreeLLMAPI or Ollama to synthesize full natural-language answers from the citations.*"
            )
        return (
            f"**[LLM Offline — Local Demo Preview (`{model}`)]**\n\n"
            f"Received prompt: _{snippet}_\n\n"
            "To switch from demo preview to live inference:\n"
            "1. Start FreeLLMAPI (`http://localhost:3001/v1`) or Ollama (`ollama serve`)\n"
            f"2. Ensure model `{model}` is available.{role_hint}"
        )


ollama_service = OllamaService()
