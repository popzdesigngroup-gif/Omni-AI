"""Daily AI Assistant services: live news fetching, daily briefings, and coding assistant."""

from __future__ import annotations

import ast
import re
import urllib.parse
import xml.etree.ElementTree as ET
from typing import Any, Optional

import httpx

from app.db.models import NewsItem
from app.db.repository import get_repository
from app.services.ollama import ollama_service


class DailyAssistantService:
    """Powers daily workflows: live news, morning briefings, tasks, and coding assistant."""

    async def fetch_news(self, topic: str = "technology", limit: int = 6) -> list[NewsItem]:
        """Fetch live news via Google News RSS and HackerNews Algolia API with resilient fallback."""
        items: list[NewsItem] = []
        encoded = urllib.parse.quote_plus(topic.strip() or "technology")
        rss_url = f"https://news.google.com/rss/search?q={encoded}&hl=en-US&gl=US&ceid=US:en"

        try:
            async with httpx.AsyncClient(timeout=7.0, follow_redirects=True) as client:
                resp = await client.get(
                    rss_url,
                    headers={"User-Agent": "OmniAI-Jarvis/1.0"},
                )
                resp.raise_for_status()
                root = ET.fromstring(resp.text)
                for entry in root.findall("./channel/item")[:limit]:
                    title = (entry.findtext("title") or "").strip()
                    link = (entry.findtext("link") or "").strip()
                    pub = (entry.findtext("pubDate") or "").strip()
                    source_el = entry.find("source")
                    source = (source_el.text if source_el is not None and source_el.text else "Google News").strip()
                    if title and link:
                        items.append(
                            NewsItem(
                                title=title,
                                url=link,
                                source=source,
                                published_at=pub,
                                summary=f"{source} • {pub[:16]}" if pub else source,
                            )
                        )
        except Exception:
            pass

        if not items:
            try:
                async with httpx.AsyncClient(timeout=6.0) as client:
                    hn = await client.get(
                        "https://hn.algolia.com/api/v1/search",
                        params={"query": topic, "tags": "story", "hitsPerPage": limit},
                    )
                    hn.raise_for_status()
                    for hit in hn.json().get("hits", []):
                        title = hit.get("title") or ""
                        url = hit.get("url") or f"https://news.ycombinator.com/item?id={hit.get('objectID', '')}"
                        if title:
                            items.append(
                                NewsItem(
                                    title=title,
                                    url=url,
                                    source="Hacker News",
                                    published_at=str(hit.get("created_at", ""))[:10],
                                    summary=f"{hit.get('points', 0)} points • {hit.get('num_comments', 0)} comments",
                                )
                            )
            except Exception:
                pass

        if not items:
            items.append(
                NewsItem(
                    title=f"Offline News Feed Ready for '{topic}'",
                    url="https://news.google.com",
                    source="Local Briefing",
                    summary="Unable to reach external RSS right now; check network connectivity to fetch live headlines.",
                )
            )
        return items[:limit]

    async def generate_daily_briefing(
        self,
        workspace_id: str,
        topic: str = "artificial intelligence and technology",
        model: Optional[str] = None,
    ) -> dict[str, Any]:
        repo = get_repository()
        news = await self.fetch_news(topic=topic, limit=5)
        tasks = await repo.list_daily_tasks(workspace_id)
        docs = await repo.list_documents(workspace_id)
        pending = [t for t in tasks if not t.completed]

        headlines = "\n".join(f"- {n.title} ({n.source})" for n in news)
        task_lines = "\n".join(f"- [{t.priority.upper()}] {t.title}" for t in pending[:6]) or "- No pending tasks."

        messages = [
            {
                "role": "system",
                "content": (
                    "You are J.A.R.V.I.S., an intelligent daily AI assistant. Deliver a crisp, "
                    "executive morning briefing summarizing the top news headlines and pending workspace tasks."
                ),
            },
            {
                "role": "user",
                "content": (
                    f"Top Headlines ({topic}):\n{headlines}\n\n"
                    f"Pending Tasks ({len(pending)}):\n{task_lines}\n\n"
                    f"Indexed Knowledge Docs: {len(docs)}"
                ),
            },
        ]
        summary, model_used, provider_status = await ollama_service.chat(messages=messages, model=model)
        if provider_status == "demo-fallback":
            summary = (
                f"**J.A.R.V.I.S. Daily Briefing**\n\n"
                f"**Top News ({topic}):**\n{headlines}\n\n"
                f"**Pending Tasks ({len(pending)}):**\n{task_lines}"
            )
        return {
            "briefing": summary,
            "news": [n.model_dump() for n in news],
            "pending_tasks": len(pending),
            "documents_count": len(docs),
            "model_used": model_used,
            "provider_status": provider_status,
        }

    async def assist_coding(
        self,
        user_id: str,
        prompt: str,
        language: str = "python",
        task_type: str = "generate",
        code_context: Optional[str] = None,
        model: Optional[str] = None,
    ) -> dict[str, Any]:
        messages = [
            {
                "role": "system",
                "content": (
                    f"You are J.A.R.V.I.S. Coding Assistant specializing in {language}. "
                    f"Task mode: {task_type}. Provide clean, production-ready code inside a fenced "
                    f"```{language}``` block followed by a concise explanation and edge-case notes."
                ),
            },
            {
                "role": "user",
                "content": (
                    f"Request: {prompt}\n\n"
                    + (f"Existing Code:\n```{language}\n{code_context}\n```" if code_context else "")
                ),
            },
        ]
        response_text, model_used, provider_status = await ollama_service.chat(
            messages=messages,
            model=model,
            temperature=0.15,
        )

        # Optional static Python syntax verification if generated code contains a python block
        syntax_check = "not-checked"
        match = re.search(r"```(?:python|py)?\n(.*?)```", response_text, re.DOTALL | re.IGNORECASE)
        if language.lower() == "python" and match:
            try:
                ast.parse(match.group(1))
                syntax_check = "python-ast-valid"
            except SyntaxError as exc:
                syntax_check = f"python-ast-warning: line {exc.lineno}: {exc.msg}"

        repo = get_repository()
        await repo.log_audit(
            user_id=user_id,
            action=f"daily.code.{task_type}",
            resource=language,
            details={"model": model_used, "syntax_check": syntax_check},
        )
        return {
            "language": language,
            "task_type": task_type,
            "response": response_text,
            "syntax_check": syntax_check,
            "model_used": model_used,
            "provider_status": provider_status,
        }

    async def analyze_screen(
        self,
        user_id: str,
        image_data_url: str,
        question: str,
        model: Optional[str] = None,
    ) -> dict[str, Any]:
        """Analyze a captured screen frame via multimodal vision model with clean fallback."""
        settings = ollama_service.settings
        vision_model = model or "nemotron-3.5-super-vl"
        analysis = ""
        provider_status = "demo-fallback"
        used_model = vision_model

        if ollama_service.freellm_enabled:
            for candidate in [vision_model, "auto"]:
                try:
                    async with httpx.AsyncClient(timeout=30.0) as client:
                        resp = await client.post(
                            f"{ollama_service.freellm_base_url}/chat/completions",
                            headers={
                                "Authorization": f"Bearer {settings.freellmapi_api_key}",
                                "Content-Type": "application/json",
                            },
                            json={
                                "model": candidate,
                                "messages": [
                                    {
                                        "role": "system",
                                        "content": (
                                            "You are J.A.R.V.I.S. Screen Monitor. Inspect the captured screen "
                                            "image and respond concisely with what is visible, any detected errors, "
                                            "and recommended next steps."
                                        ),
                                    },
                                    {
                                        "role": "user",
                                        "content": [
                                            {"type": "text", "text": question},
                                            {"type": "image_url", "image_url": {"url": image_data_url}},
                                        ],
                                    },
                                ],
                                "temperature": 0.2,
                            },
                        )
                        resp.raise_for_status()
                        data = resp.json()
                        choices = data.get("choices") or []
                        if choices:
                            msg = choices[0].get("message", {})
                            content = (msg.get("content") or msg.get("reasoning") or "").strip()
                            if content:
                                analysis = content
                                used_model = str(data.get("model") or candidate)
                                provider_status = "freellmapi-vision"
                                break
                except Exception:
                    continue

        if not analysis:
            analysis = (
                f"**[Screen Monitor Frame Captured — {len(image_data_url)} bytes]**\n\n"
                f"Prompt: _{question}_\n\n"
                "Screen snapshot was received by J.A.R.V.I.S., but the active upstream vision model "
                "did not return image analysis in this environment. Switch to a vision-enabled model "
                "(such as `nemotron-3.5-super-vl` or `llava` in Ollama) for pixel-level inspection."
            )

        repo = get_repository()
        await repo.log_audit(
            user_id=user_id,
            action="daily.screen.analyze",
            resource=used_model,
            details={"provider_status": provider_status, "payload_chars": len(image_data_url)},
        )
        return {
            "analysis": analysis,
            "model_used": used_model,
            "provider_status": provider_status,
        }


daily_service = DailyAssistantService()
