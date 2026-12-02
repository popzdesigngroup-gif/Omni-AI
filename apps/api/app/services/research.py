"""Stage 3: AI Research Agent — web search, source extraction, and report compilation."""

from __future__ import annotations

import urllib.parse
from typing import Optional

from bs4 import BeautifulSoup
import httpx

from app.db.models import ResearchReportRecord, ResearchSource
from app.db.repository import get_repository
from app.services.ollama import ollama_service


class ResearchService:
    """Autonomous web research and structured Markdown report generator."""

    async def search_web(self, query: str, max_sources: int = 5) -> list[ResearchSource]:
        """Search DuckDuckGo HTML endpoint for live sources; fall back cleanly if offline."""
        url = "https://html.duckduckgo.com/html/"
        headers = {
            "User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 OmniAI/0.1"
        }
        sources: list[ResearchSource] = []
        try:
            async with httpx.AsyncClient(timeout=8.0, follow_redirects=True) as client:
                resp = await client.post(url, data={"q": query}, headers=headers)
                resp.raise_for_status()
                soup = BeautifulSoup(resp.text, "html.parser")
                for result in soup.select(".result"):
                    link = result.select_one("a.result__a")
                    snippet_el = result.select_one(".result__snippet")
                    if not link:
                        continue
                    raw_href = str(link.get("href", ""))
                    # DuckDuckGo wraps outbound links in uddg=...
                    parsed = urllib.parse.urlparse(raw_href)
                    qs = urllib.parse.parse_qs(parsed.query)
                    target_url = qs.get("uddg", [raw_href])[0]
                    domain = urllib.parse.urlparse(target_url).netloc
                    title = link.get_text(" ", strip=True)
                    snippet = snippet_el.get_text(" ", strip=True) if snippet_el else ""
                    if title and target_url.startswith("http"):
                        sources.append(
                            ResearchSource(
                                title=title,
                                url=target_url,
                                snippet=snippet,
                                domain=domain,
                            )
                        )
                    if len(sources) >= max_sources:
                        break
        except Exception:
            pass

        if not sources:
            # Offline/rate-limited resilient placeholder source
            sources.append(
                ResearchSource(
                    title=f"Local Research Synthesis for: {query}",
                    url="https://duckduckgo.com/?q=" + urllib.parse.quote_plus(query),
                    snippet=(
                        "Live web search returned no external results (offline or rate-limited). "
                        "Synthesis proceeds using local LLM knowledge and workspace context."
                    ),
                    domain="local-synthesis",
                )
            )
        return sources

    async def run_research(
        self,
        workspace_id: str,
        user_id: str,
        topic: str,
        depth: str = "quick",
        max_sources: int = 5,
        model: Optional[str] = None,
    ) -> ResearchReportRecord:
        sources = await self.search_web(topic, max_sources=max_sources)
        source_context = "\n".join(
            f"[{i}] {s.title} ({s.url})\nSnippet: {s.snippet}"
            for i, s in enumerate(sources, start=1)
        )

        messages = [
            {
                "role": "system",
                "content": (
                    "You are the OmniAI Research Agent. Produce a well-structured Markdown research report "
                    "with: Executive Summary, Key Findings, Comparative Analysis, Risks/Open Questions, "
                    "and inline source citations like [1], [2]."
                ),
            },
            {
                "role": "user",
                "content": (
                    f"Topic: {topic}\nDepth: {depth}\n\nCollected Sources:\n{source_context}\n\n"
                    "Write the research report now."
                ),
            },
        ]
        report_md, model_used, provider_status = await ollama_service.chat(messages=messages, model=model)
        if provider_status == "demo-fallback":
            bullet_sources = "\n".join(
                f"- **[{i}] [{s.title}]({s.url})** — {s.snippet or 'Source collected.'}"
                for i, s in enumerate(sources, start=1)
            )
            report_md = (
                f"# Research Report: {topic}\n\n"
                f"## Executive Summary\n"
                f"Collected **{len(sources)}** source(s) for `{topic}` (`{depth}` mode). "
                f"Start Ollama (`{model_used}`) for full multi-source AI synthesis.\n\n"
                f"## Collected Sources\n{bullet_sources}\n"
            )

        summary = f"Researched '{topic}' across {len(sources)} source(s) using {model_used} ({provider_status})."
        repo = get_repository()
        record = await repo.save_research_report(
            workspace_id=workspace_id,
            user_id=user_id,
            topic=topic,
            summary=summary,
            report_markdown=report_md,
            sources=sources,
        )
        await repo.log_audit(
            user_id=user_id,
            action="research.run",
            resource=record.id,
            details={"topic": topic, "sources": len(sources), "provider_status": provider_status},
        )
        return record


research_service = ResearchService()
