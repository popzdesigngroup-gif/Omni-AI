"""Stage 2: Document Intelligence & RAG service (parsing, chunking, embedding, citation Q&A)."""

from __future__ import annotations

import io
import re
from typing import Any, Optional

from pypdf import PdfReader

from app.core.config import get_settings
from app.db.models import DocumentRecord
from app.db.repository import get_repository
from app.services.ollama import ollama_service
from app.services.storage import storage_service


def extract_text_from_bytes(filename: str, content: bytes) -> str:
    """Extract readable text from PDF, Markdown, TXT, CSV, or JSON uploads."""
    lower = filename.lower()
    if lower.endswith(".pdf"):
        reader = PdfReader(io.BytesIO(content))
        pages = []
        for idx, page in enumerate(reader.pages, start=1):
            text = (page.extract_text() or "").strip()
            if text:
                pages.append(f"[Page {idx}]\n{text}")
        return "\n\n".join(pages)
    return content.decode("utf-8", errors="replace")


def chunk_text(text: str, chunk_size: int = 900, overlap: int = 160) -> list[str]:
    """Split document text into overlapping semantic chunks."""
    cleaned = re.sub(r"\n{3,}", "\n\n", text).strip()
    if not cleaned:
        return []
    if len(cleaned) <= chunk_size:
        return [cleaned]

    chunks: list[str] = []
    start = 0
    while start < len(cleaned):
        end = min(start + chunk_size, len(cleaned))
        if end < len(cleaned):
            # Prefer breaking on paragraph or sentence boundary
            boundary = max(
                cleaned.rfind("\n\n", start + chunk_size // 2, end),
                cleaned.rfind(". ", start + chunk_size // 2, end),
            )
            if boundary > start:
                end = boundary + 1
        piece = cleaned[start:end].strip()
        if piece:
            chunks.append(piece)
        if end >= len(cleaned):
            break
        start = max(end - overlap, start + 1)
    return chunks


class RagService:
    """Document ingestion and Retrieval-Augmented Generation pipeline."""

    async def ingest_document(
        self,
        workspace_id: str,
        user_id: str,
        filename: str,
        mime_type: str,
        raw_bytes: bytes,
    ) -> DocumentRecord:
        text = extract_text_from_bytes(filename, raw_bytes)
        if not text.strip():
            raise ValueError(f"Could not extract any readable text from '{filename}'.")

        pieces = chunk_text(text)
        embedded_chunks: list[tuple[str, list[float], dict[str, Any]]] = []
        embed_provider = "ollama-live"
        for idx, piece in enumerate(pieces):
            vec, status = await ollama_service.embed(piece)
            embed_provider = status
            embedded_chunks.append(
                (
                    piece,
                    vec,
                    {"filename": filename, "chunk_index": idx, "embed_provider": embed_provider},
                )
            )

        preview = pieces[0][:240].replace("\n", " ").strip()
        summary = f"{len(pieces)} chunks indexed ({embed_provider}). Preview: {preview}..."

        storage_path = await storage_service.upload_document(
            workspace_id=workspace_id,
            filename=filename,
            mime_type=mime_type,
            raw_bytes=raw_bytes,
        )

        repo = get_repository()
        doc = await repo.create_document_with_chunks(
            workspace_id=workspace_id,
            user_id=user_id,
            filename=filename,
            mime_type=mime_type,
            size_bytes=len(raw_bytes),
            summary=summary,
            chunks=embedded_chunks,
            storage_path=storage_path,
        )
        await repo.log_audit(
            user_id=user_id,
            action="document.ingest",
            resource=doc.id,
            details={"filename": filename, "chunks": len(pieces), "embed_provider": embed_provider},
        )
        return doc

    async def query_documents(
        self,
        workspace_id: str,
        question: str,
        document_id: Optional[str] = None,
        top_k: int = 4,
        model: Optional[str] = None,
    ) -> dict[str, Any]:
        repo = get_repository()
        query_vec, _ = await ollama_service.embed(question)
        matches = await repo.search_similar_chunks(
            workspace_id=workspace_id,
            query_embedding=query_vec,
            top_k=top_k,
            document_id=document_id,
        )

        if not matches:
            return {
                "answer": "No matching document chunks were found. Upload a document in Document Intelligence first.",
                "citations": [],
                "model_used": model or get_settings().ollama_chat_model,
                "provider_status": "no-documents",
            }

        context_blocks = []
        citations = []
        for idx, m in enumerate(matches, start=1):
            context_blocks.append(f"[Source {idx}: {m['filename']} | chunk {m['chunk_index']}]\n{m['content']}")
            citations.append(
                {
                    "index": idx,
                    "document_id": m["document_id"],
                    "filename": m["filename"],
                    "chunk_index": m["chunk_index"],
                    "similarity": m["similarity"],
                    "excerpt": m["content"][:220],
                }
            )

        messages = [
            {
                "role": "system",
                "content": (
                    "You are OmniAI Document Intelligence. Answer the user's question accurately "
                    "using ONLY the provided document excerpts. Cite sources inline as [Source 1], [Source 2], etc."
                ),
            },
            {
                "role": "user",
                "content": f"Document Excerpts:\n\n{chr(10).join(context_blocks)}\n\nQuestion: {question}",
            },
        ]
        answer, model_used, provider_status = await ollama_service.chat(messages=messages, model=model)
        if provider_status == "demo-fallback":
            top_excerpt = matches[0]["content"][:320].strip()
            answer = (
                f"**[RAG Retrieval Ready — `{model_used}` offline demo mode]**\n\n"
                f"Top matching excerpt from **{matches[0]['filename']}** (chunk {matches[0]['chunk_index']}):\n"
                f"> {top_excerpt}\n\n"
                "Start `ollama serve` to synthesize full cited answers from these retrieved chunks."
            )

        return {
            "answer": answer,
            "citations": citations,
            "model_used": model_used,
            "provider_status": provider_status,
        }

    async def generate_study_artifact(
        self,
        document_id: str,
        artifact_type: str,
        model: Optional[str] = None,
    ) -> dict[str, Any]:
        repo = get_repository()
        chunks = await repo.get_document_chunks(document_id)
        if not chunks:
            raise ValueError("Document not found or has no indexed chunks.")

        combined = "\n\n".join(c["content"] for c in chunks[:8])
        instructions = {
            "summary": "Create a concise executive summary with key takeaways.",
            "notes": "Create structured Markdown study notes with headings, definitions, and bullet points.",
            "quiz": "Create a 5-question multiple-choice quiz with an answer key at the bottom.",
        }.get(artifact_type, "Create structured study notes.")

        messages = [
            {"role": "system", "content": f"You are OmniAI Document Intelligence. {instructions}"},
            {"role": "user", "content": f"Source material:\n\n{combined}"},
        ]
        content, model_used, provider_status = await ollama_service.chat(messages=messages, model=model)
        if provider_status == "demo-fallback":
            content = (
                f"### {artifact_type.title()} Preview (Ollama offline)\n\n"
                f"Indexed {len(chunks)} chunks. First section preview:\n\n"
                f"{chunks[0]['content'][:500]}...\n\n"
                f"Run `ollama serve` with `{model_used}` to generate full AI {artifact_type}."
            )
        return {
            "document_id": document_id,
            "artifact_type": artifact_type,
            "content": content,
            "model_used": model_used,
            "provider_status": provider_status,
        }


rag_service = RagService()
