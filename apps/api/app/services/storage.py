"""Supabase Storage integration for uploaded documents."""

from __future__ import annotations

import re
import uuid
from typing import Optional

import httpx

from app.core.config import get_settings


def _sanitize_filename(name: str) -> str:
    cleaned = re.sub(r"[^a-zA-Z0-9._-]+", "_", name.strip())
    return cleaned or "document.bin"


class SupabaseStorageService:
    """Uploads and deletes files in Supabase Storage when configured."""

    def __init__(self) -> None:
        self._bucket_checked = False

    @property
    def enabled(self) -> bool:
        settings = get_settings()
        return bool(settings.supabase_url and settings.effective_supabase_secret_key)

    def _headers(self) -> dict[str, str]:
        settings = get_settings()
        secret = settings.effective_supabase_secret_key
        return {
            "apikey": secret,
            "Authorization": f"Bearer {secret}",
        }

    async def _ensure_bucket(self, client: httpx.AsyncClient) -> None:
        if self._bucket_checked:
            return
        settings = get_settings()
        base = settings.supabase_url.rstrip("/")
        bucket = settings.supabase_storage_bucket
        resp = await client.get(f"{base}/storage/v1/bucket/{bucket}", headers=self._headers())
        if resp.status_code == 404 or resp.status_code == 400:
            await client.post(
                f"{base}/storage/v1/bucket",
                headers={**self._headers(), "Content-Type": "application/json"},
                json={"id": bucket, "name": bucket, "public": False},
            )
        self._bucket_checked = True

    async def upload_document(
        self,
        workspace_id: str,
        filename: str,
        mime_type: str,
        raw_bytes: bytes,
    ) -> Optional[str]:
        """Upload raw file bytes to Supabase Storage and return object path, or None if unavailable."""
        if not self.enabled:
            return None
        settings = get_settings()
        base = settings.supabase_url.rstrip("/")
        bucket = settings.supabase_storage_bucket
        object_path = f"{workspace_id}/{uuid.uuid4()}_{_sanitize_filename(filename)}"
        try:
            async with httpx.AsyncClient(timeout=15.0) as client:
                await self._ensure_bucket(client)
                resp = await client.post(
                    f"{base}/storage/v1/object/{bucket}/{object_path}",
                    headers={
                        **self._headers(),
                        "Content-Type": mime_type or "application/octet-stream",
                        "x-upsert": "true",
                    },
                    content=raw_bytes,
                )
                if resp.status_code in (200, 201):
                    return f"{bucket}/{object_path}"
        except Exception:
            return None
        return None

    async def delete_document(self, storage_path: Optional[str]) -> None:
        if not self.enabled or not storage_path:
            return
        settings = get_settings()
        base = settings.supabase_url.rstrip("/")
        bucket = settings.supabase_storage_bucket
        prefix = f"{bucket}/"
        object_path = storage_path[len(prefix) :] if storage_path.startswith(prefix) else storage_path
        try:
            async with httpx.AsyncClient(timeout=10.0) as client:
                await client.delete(
                    f"{base}/storage/v1/object/{bucket}/{object_path}",
                    headers=self._headers(),
                )
        except Exception:
            pass


storage_service = SupabaseStorageService()
