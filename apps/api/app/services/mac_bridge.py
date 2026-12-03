"""Native macOS OS Bridge, Sandboxed Workspace Analyzer, and MCP-compatible Tool Registry."""

from __future__ import annotations

import csv
import io
import platform
import re
import subprocess
from pathlib import Path
from typing import Any, Optional

import httpx

from app.core.config import get_settings
from app.db.models import SocialDraftRecord
from app.db.repository import get_repository
from app.services.ollama import ollama_service
from app.services.rag import extract_text_from_bytes

ALLOWED_MAC_APPS: dict[str, str] = {
    "vscode": "Visual Studio Code",
    "vs code": "Visual Studio Code",
    "visual studio code": "Visual Studio Code",
    "slack": "Slack",
    "safari": "Safari",
    "chrome": "Google Chrome",
    "google chrome": "Google Chrome",
    "terminal": "Terminal",
    "iterm": "iTerm",
    "notes": "Notes",
    "finder": "Finder",
    "reminders": "Reminders",
    "calendar": "Calendar",
    "spotify": "Spotify",
    "music": "Music",
    "system settings": "System Settings",
    "calculator": "Calculator",
    "messages": "Messages",
    "mail": "Mail",
    "cursor": "Cursor",
    "xcode": "Xcode",
}

MCP_TOOL_CATALOG: list[dict[str, Any]] = [
    {
        "name": "mac.open_app",
        "description": "Launch an allowlisted macOS application using `open -a`.",
        "parameters": {"app_name": "string (e.g. Visual Studio Code, Slack, Safari, Notes)"},
    },
    {
        "name": "mac.run_shortcut",
        "description": "Trigger a pre-built macOS Shortcut by name via `/usr/bin/shortcuts`.",
        "parameters": {"shortcut_name": "string"},
    },
    {
        "name": "mac.create_reminder",
        "description": "Create a task in Apple Reminders (via osascript) and OmniAI Daily Tasks.",
        "parameters": {"title": "string", "list_name": "string", "priority": "low|medium|high"},
    },
    {
        "name": "workspace.list_files",
        "description": "List files inside the sandboxed ~/JarvisWorkspace directory.",
        "parameters": {},
    },
    {
        "name": "workspace.analyze_file",
        "description": "Inspect and summarize CSV, PDF, Markdown, JSON, or code inside ~/JarvisWorkspace.",
        "parameters": {"relative_path": "string", "question": "string"},
    },
    {
        "name": "social.create_draft",
        "description": "Draft a social post (LinkedIn/X/Instagram/YouTube) queued for human approval.",
        "parameters": {"topic": "string", "platform": "linkedin|x|instagram|youtube"},
    },
]


def _escape_applescript(text: str) -> str:
    return text.replace("\\", "\\\\").replace('"', '\\"')


class MacBridgeService:
    """Safe macOS automation, sandboxed workspace intelligence, and guarded social drafts."""

    @property
    def is_macos(self) -> bool:
        return platform.system() == "Darwin"

    def get_workspace_root(self) -> Path:
        raw = get_settings().jarvis_workspace_dir
        root = Path(raw).expanduser().resolve()
        root.mkdir(parents=True, exist_ok=True)
        return root

    def _resolve_sandbox_path(self, relative_path: str) -> Path:
        root = self.get_workspace_root()
        candidate = (root / relative_path).resolve()
        if not candidate.is_relative_to(root):
            raise PermissionError("Access denied: path escapes sandboxed JarvisWorkspace.")
        return candidate

    def status(self) -> dict[str, Any]:
        root = self.get_workspace_root()
        files = self.list_workspace_files()
        return {
            "platform": platform.system(),
            "is_macos": self.is_macos,
            "workspace_dir": str(root),
            "workspace_file_count": len(files),
            "allowed_apps": sorted(set(ALLOWED_MAC_APPS.values())),
            "mcp_tools": MCP_TOOL_CATALOG,
            "n8n_webhook_configured": bool(get_settings().n8n_social_webhook_url),
        }

    def launch(
        self,
        app_name: Optional[str] = None,
        shortcut_name: Optional[str] = None,
        url: Optional[str] = None,
    ) -> dict[str, Any]:
        if url:
            if not re.match(r"^https?://", url.strip(), re.IGNORECASE):
                raise ValueError("Only http:// or https:// URLs are permitted.")
            if not self.is_macos:
                return {"executed": False, "reason": "Not running on macOS", "target": url}
            proc = subprocess.run(["open", url.strip()], check=False, capture_output=True, text=True)
            return {
                "executed": proc.returncode == 0,
                "action": "open_url",
                "target": url.strip(),
                "stderr": proc.stderr.strip(),
            }

        if shortcut_name:
            clean_sc = shortcut_name.strip()
            if not re.match(r"^[a-zA-Z0-9 _.-]{1,80}$", clean_sc):
                raise ValueError("Invalid shortcut name characters.")
            if not self.is_macos:
                return {"executed": False, "reason": "Not running on macOS", "target": clean_sc}
            proc = subprocess.run(
                ["shortcuts", "run", clean_sc], check=False, capture_output=True, text=True
            )
            return {
                "executed": proc.returncode == 0,
                "action": "run_shortcut",
                "target": clean_sc,
                "stdout": proc.stdout.strip(),
                "stderr": proc.stderr.strip(),
            }

        if app_name:
            canonical = ALLOWED_MAC_APPS.get(app_name.strip().lower())
            if not canonical:
                allowed = ", ".join(sorted(set(ALLOWED_MAC_APPS.values())))
                raise ValueError(f"App '{app_name}' is not in the allowlist. Allowed: {allowed}")
            if not self.is_macos:
                return {"executed": False, "reason": "Not running on macOS", "target": canonical}
            proc = subprocess.run(
                ["open", "-a", canonical], check=False, capture_output=True, text=True
            )
            return {
                "executed": proc.returncode == 0,
                "action": "open_app",
                "target": canonical,
                "stderr": proc.stderr.strip(),
            }

        raise ValueError("Provide app_name, shortcut_name, or url.")

    async def create_reminder(
        self,
        workspace_id: str,
        user_id: str,
        title: str,
        list_name: str = "Reminders",
        priority: str = "medium",
    ) -> dict[str, Any]:
        repo = get_repository()
        task = await repo.create_daily_task(
            workspace_id=workspace_id,
            user_id=user_id,
            title=title,
            priority=priority,
            due_label=f"Apple {list_name}",
        )

        apple_synced = False
        apple_note = "Saved to OmniAI Daily Tasks."
        if self.is_macos:
            safe_title = _escape_applescript(title)
            safe_list = _escape_applescript(list_name or "Reminders")
            script = (
                f'tell application "Reminders"\n'
                f'  if exists list "{safe_list}" then\n'
                f'    make new reminder in list "{safe_list}" with properties {{name:"{safe_title}"}}\n'
                f'  else\n'
                f'    make new reminder with properties {{name:"{safe_title}"}}\n'
                f'  end if\n'
                f'end tell'
            )
            try:
                proc = subprocess.run(
                    ["osascript", "-e", script],
                    check=False,
                    capture_output=True,
                    text=True,
                    timeout=5,
                )
                if proc.returncode == 0:
                    apple_synced = True
                    apple_note = f"Synced to Apple Reminders ({list_name}) and OmniAI Daily Tasks."
                else:
                    apple_note = (
                        "Saved to OmniAI Daily Tasks (grant Terminal/IDE Automation permission "
                        "for Reminders in macOS System Settings to sync natively)."
                    )
            except Exception:
                apple_note = "Saved to OmniAI Daily Tasks (osascript unavailable or timed out)."

        return {
            "task": task.model_dump(),
            "apple_reminders_synced": apple_synced,
            "message": apple_note,
        }

    def list_workspace_files(self) -> list[dict[str, Any]]:
        root = self.get_workspace_root()
        items: list[dict[str, Any]] = []
        for path in sorted(root.rglob("*")):
            if path.is_file() and not any(p.startswith(".") for p in path.relative_to(root).parts):
                stat = path.stat()
                items.append(
                    {
                        "relative_path": str(path.relative_to(root)),
                        "size_bytes": stat.st_size,
                        "suffix": path.suffix.lower(),
                    }
                )
            if len(items) >= 100:
                break
        return items

    async def analyze_workspace_file(
        self,
        user_id: str,
        relative_path: str,
        question: str,
    ) -> dict[str, Any]:
        target = self._resolve_sandbox_path(relative_path)
        if not target.exists() or not target.is_file():
            raise FileNotFoundError(f"File '{relative_path}' not found inside JarvisWorkspace.")

        raw = target.read_bytes()
        profile = ""
        if target.suffix.lower() == ".csv":
            decoded = raw.decode("utf-8", errors="replace")
            reader = list(csv.reader(io.StringIO(decoded)))
            headers = reader[0] if reader else []
            profile = f"CSV shape: {max(0, len(reader) - 1)} data rows × {len(headers)} columns ({', '.join(headers[:10])}).\n\n"
            text_body = decoded[:6000]
        else:
            text_body = extract_text_from_bytes(target.name, raw)[:6000]

        messages = [
            {
                "role": "system",
                "content": (
                    "You are J.A.R.V.I.S. Workspace Data & Code Analyst. Inspect the sandboxed file "
                    "excerpt and provide a concise, actionable analysis."
                ),
            },
            {
                "role": "user",
                "content": f"File: {relative_path}\n{profile}Question: {question}\n\nContent:\n{text_body}",
            },
        ]
        analysis, model_used, provider_status = await ollama_service.chat(messages=messages)
        if provider_status == "demo-fallback":
            analysis = (
                f"### Workspace File Inspection: `{relative_path}`\n\n"
                f"{profile}"
                f"Preview ({len(raw)} bytes):\n\n{text_body[:500]}"
            )

        await get_repository().log_audit(
            user_id=user_id,
            action="workspace.analyze_file",
            resource=relative_path,
            details={"size_bytes": len(raw), "provider_status": provider_status},
        )
        return {
            "relative_path": relative_path,
            "size_bytes": len(raw),
            "analysis": analysis,
            "model_used": model_used,
            "provider_status": provider_status,
        }

    async def create_social_draft(
        self,
        workspace_id: str,
        user_id: str,
        topic: str,
        platform_name: str,
        tone: str,
        model: Optional[str] = None,
    ) -> SocialDraftRecord:
        messages = [
            {
                "role": "system",
                "content": (
                    f"You are J.A.R.V.I.S. Social Media Strategist. Draft a high-impact {platform_name.upper()} "
                    f"post with a {tone} tone. Include a strong hook, concise body, and 3 relevant hashtags. "
                    "This draft will be held for human approval before publishing."
                ),
            },
            {"role": "user", "content": f"Topic: {topic}"},
        ]
        content, model_used, provider_status = await ollama_service.chat(messages=messages, model=model)
        if provider_status == "demo-fallback":
            content = (
                f"[{platform_name.upper()} Draft — Pending Approval]\n\n"
                f"Building with {topic}: faster workflows, unified intelligence, and human-in-the-loop control.\n\n"
                "#AI #Automation #OmniAI"
            )
        repo = get_repository()
        draft = await repo.create_social_draft(
            workspace_id=workspace_id,
            user_id=user_id,
            platform=platform_name,
            topic=topic,
            content=content,
        )
        await repo.log_audit(
            user_id=user_id,
            action="social.draft_created",
            resource=draft.id,
            details={"platform": platform_name, "model": model_used, "status": "pending_approval"},
        )
        return draft

    async def approve_social_draft(
        self,
        workspace_id: str,
        user_id: str,
        draft_id: str,
    ) -> dict[str, Any]:
        repo = get_repository()
        webhook = get_settings().n8n_social_webhook_url.strip()
        target_status = "approved"
        webhook_dispatched = False

        drafts = await repo.list_social_drafts(workspace_id)
        draft = next((d for d in drafts if d.id == draft_id), None)
        if not draft:
            raise FileNotFoundError("Social draft not found.")

        if webhook:
            try:
                async with httpx.AsyncClient(timeout=8.0) as client:
                    resp = await client.post(
                        webhook,
                        json={
                            "draft_id": draft.id,
                            "platform": draft.platform,
                            "topic": draft.topic,
                            "content": draft.content,
                        },
                    )
                    if resp.is_success:
                        webhook_dispatched = True
                        target_status = "published"
            except Exception:
                pass

        updated = await repo.update_social_draft_status(workspace_id, draft_id, target_status)
        await repo.log_audit(
            user_id=user_id,
            action="social.draft_approved",
            resource=draft_id,
            details={"status": target_status, "webhook_dispatched": webhook_dispatched},
        )
        return {
            "draft": updated.model_dump() if updated else None,
            "webhook_dispatched": webhook_dispatched,
        }


mac_bridge = MacBridgeService()
