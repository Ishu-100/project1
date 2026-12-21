import asyncio
from contextlib import asynccontextmanager

from fastapi import Depends, FastAPI
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.api.routes import admin, auth, bookings, events, reservations, stats, users
from app.core.config import settings
from app.core.database import get_db
from app.tasks.expiry_worker import expiry_worker_loop


@asynccontextmanager
async def lifespan(_: FastAPI):
    """Manage application startup and shutdown lifecycle."""
    stop_event = asyncio.Event()
    worker_task = asyncio.create_task(expiry_worker_loop(stop_event))
    try:
        yield
    finally:
        stop_event.set()
        await worker_task


app = FastAPI(
    title="ByteVox Event Ticket Booking API",
    version="0.1.0",
    description="Event ticket booking and seat reservation platform.",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth.router, prefix="/api")
app.include_router(users.router, prefix="/api")
app.include_router(events.router, prefix="/api")
app.include_router(stats.router, prefix="/api")
app.include_router(reservations.router, prefix="/api")
app.include_router(bookings.router, prefix="/api")
app.include_router(admin.router, prefix="/api")


@app.get("/api/health", tags=["Health"])
def health_check(db: Session = Depends(get_db)) -> dict[str, str]:
    """Verify API responsiveness and PostgreSQL database connectivity."""
    db.execute(text("SELECT 1"))
    return {"status": "ok", "database": "connected"}
