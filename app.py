"""Simulator Operations — FastAPI application."""

from contextlib import asynccontextmanager
from fastapi import FastAPI
from fastapi.staticfiles import StaticFiles
from routes.api import router as api_router
from routes.views import router as views_router


@asynccontextmanager
async def lifespan(app: FastAPI):
    """Startup: create missing tables and ensure admin user exists."""
    from models.database import init_db, SessionLocal
    from services.auth import ensure_admin_exists

    init_db()
    db = SessionLocal()
    try:
        ensure_admin_exists(db)
    finally:
        db.close()
    yield


app = FastAPI(
    title="Simulator Operations",
    description="Gestión de operaciones portuarias — pronósticos, asignaciones y KPIs",
    version="2.1.0",
    lifespan=lifespan,
)

# Static files
app.mount("/static", StaticFiles(directory="static"), name="static")

# Routers
app.include_router(api_router)
app.include_router(views_router)

if __name__ == "__main__":
    import uvicorn
    uvicorn.run("app:app", host="0.0.0.0", port=8000, reload=True)
