"""Stage 2: Document Intelligence & RAG router."""

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile

from app.core.auth import AuthContext, get_current_user
from app.db.models import DocumentQueryRequest, DocumentRecord, StudyArtifactRequest
from app.db.repository import get_repository
from app.services.rag import rag_service
from app.services.storage import storage_service

router = APIRouter(prefix="/api/documents", tags=["documents"])


@router.get("", response_model=list[DocumentRecord])
async def list_documents(user: AuthContext = Depends(get_current_user)):
    repo = get_repository()
    return await repo.list_documents(user.workspace_id)


@router.post("/upload", response_model=DocumentRecord)
async def upload_document(
    file: UploadFile = File(...),
    user: AuthContext = Depends(get_current_user),
):
    raw_bytes = await file.read()
    if not raw_bytes:
        raise HTTPException(status_code=400, detail="Uploaded file is empty.")
    try:
        return await rag_service.ingest_document(
            workspace_id=user.workspace_id,
            user_id=user.user_id,
            filename=file.filename or "document.txt",
            mime_type=file.content_type or "text/plain",
            raw_bytes=raw_bytes,
        )
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.post("/query")
async def query_documents(
    payload: DocumentQueryRequest,
    user: AuthContext = Depends(get_current_user),
):
    return await rag_service.query_documents(
        workspace_id=user.workspace_id,
        question=payload.question,
        document_id=payload.document_id,
        top_k=payload.top_k,
        model=payload.model,
    )


@router.post("/{document_id}/study")
async def generate_study_artifact(
    document_id: str,
    payload: StudyArtifactRequest,
    user: AuthContext = Depends(get_current_user),
):
    try:
        return await rag_service.generate_study_artifact(
            document_id=document_id,
            artifact_type=payload.artifact_type,
            model=payload.model,
        )
    except ValueError as exc:
        raise HTTPException(status_code=404, detail=str(exc)) from exc


@router.delete("/{document_id}")
async def delete_document(
    document_id: str,
    user: AuthContext = Depends(get_current_user),
):
    repo = get_repository()
    docs = await repo.list_documents(user.workspace_id)
    target = next((d for d in docs if d.id == document_id), None)
    deleted = await repo.delete_document(user.workspace_id, document_id)
    if not deleted:
        raise HTTPException(status_code=404, detail="Document not found.")
    if target and target.storage_path:
        await storage_service.delete_document(target.storage_path)
    return {"deleted": True, "document_id": document_id}
