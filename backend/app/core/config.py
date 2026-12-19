from pathlib import Path
from pydantic_settings import BaseSettings, SettingsConfigDict

PROJECT_ROOT = Path(__file__).resolve().parents[3]


class Settings(BaseSettings):
    """Application configuration loaded from environment variables."""

    DATABASE_URL: str
    JWT_SECRET_KEY: str
    JWT_ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 60
    RESERVATION_HOLD_MINUTES: int = 5
    EXPIRY_SWEEPER_INTERVAL_SECONDS: int = 15
    CORS_ORIGINS: str = "http://localhost:5173"

    # Optional seed credentials (dev/test only)
    SEED_ADMIN_EMAIL: str | None = None
    SEED_ADMIN_PASSWORD: str | None = None
    SEED_CUSTOMER1_EMAIL: str | None = None
    SEED_CUSTOMER1_PASSWORD: str | None = None
    SEED_CUSTOMER2_EMAIL: str | None = None
    SEED_CUSTOMER2_PASSWORD: str | None = None

    model_config = SettingsConfigDict(
        env_file=(str(PROJECT_ROOT / ".env"), ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    @property
    def cors_origins_list(self) -> list[str]:
        """Parse comma-separated CORS origins into a list."""
        return [origin.strip() for origin in self.CORS_ORIGINS.split(",") if origin.strip()]


settings = Settings()
