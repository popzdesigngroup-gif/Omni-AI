"""FastAPI entrypoint for the OmniAI platform backend."""

from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.core.config import get_settings
from app.db.repository import get_repository
from app.routers import admin, chat, daily, documents, health, mac_agent, modules, nexus, orchestrator, research


@asynccontextmanager
async def lifespan(_: FastAPI):
    repo = get_repository()
    await repo.init()
    yield


def create_app() -> FastAPI:
    settings = get_settings()
    app = FastAPI(
        title=settings.app_name,
        version=settings.app_version,
        lifespan=lifespan,
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origin_list,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    app.include_router(health.router)
    app.include_router(chat.router)
    app.include_router(documents.router)
    app.include_router(research.router)
    app.include_router(orchestrator.router)
    app.include_router(modules.router)
    app.include_router(admin.router)
    app.include_router(daily.router)
    app.include_router(mac_agent.router)
    app.include_router(nexus.router)
    return app


app = create_app()
