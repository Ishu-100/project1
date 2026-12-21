import asyncio
import logging

from app.core.config import settings
from app.core.database import SessionLocal
from app.services.reservation_service import expire_stale_reservations

logger = logging.getLogger(__name__)


def _run_expiry_pass() -> int:
    with SessionLocal() as db:
        return expire_stale_reservations(db)


async def expiry_worker_loop(stop_event: asyncio.Event) -> None:
    """Single controlled background loop that releases expired seat holds."""
    interval = max(1, settings.EXPIRY_SWEEPER_INTERVAL_SECONDS)
    logger.info("Reservation expiry worker started (interval=%ss)", interval)
    try:
        while not stop_event.is_set():
            try:
                expired_count = await asyncio.to_thread(_run_expiry_pass)
                if expired_count:
                    logger.info("Expired %d stale reservation(s)", expired_count)
            except Exception:
                logger.exception("Error in reservation expiry worker")

            try:
                await asyncio.wait_for(stop_event.wait(), timeout=interval)
            except TimeoutError:
                continue
    finally:
        logger.info("Reservation expiry worker stopped")
