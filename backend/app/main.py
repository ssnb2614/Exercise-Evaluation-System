from contextlib import asynccontextmanager
from pathlib import Path
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from .config import CORS_ORIGINS, SEED_DEMO_DATA, STATIC_DIR
from .database import AsyncSessionLocal, init_db
from .routers import projects, props, setup, ws_router
from .services import seed_demo_project_if_empty


@asynccontextmanager
async def lifespan(_app: FastAPI):
    await init_db()
    if SEED_DEMO_DATA:
        async with AsyncSessionLocal() as db:
            await seed_demo_project_if_empty(db)
    yield


app = FastAPI(
    title="演習檢核系統 (Exercise Evaluation System)",
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=CORS_ORIGINS if CORS_ORIGINS else ["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(projects.router)
app.include_router(setup.router)
app.include_router(props.router)
app.include_router(ws_router.router)


@app.get("/api/health")
async def health_check():
    return {"status": "ok"}


# Serve built React SPA when frontend/dist exists (used in cloud single-service deployment)
if STATIC_DIR.exists() and (STATIC_DIR / "index.html").exists():
    assets_dir = STATIC_DIR / "assets"
    if assets_dir.exists():
        app.mount("/assets", StaticFiles(directory=str(assets_dir)), name="assets")

    @app.get("/{full_path:path}")
    async def serve_spa(full_path: str):
        if full_path.startswith("api/") or full_path.startswith("ws/"):
            raise HTTPException(status_code=404, detail="Not found")
        target = (STATIC_DIR / full_path).resolve()
        if target.is_file() and str(target).startswith(str(STATIC_DIR.resolve())):
            return FileResponse(target)
        return FileResponse(STATIC_DIR / "index.html")
