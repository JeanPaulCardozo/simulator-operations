import os
from dotenv import load_dotenv

load_dotenv()

# Supabase PostgreSQL direct connection string
DATABASE_URL: str = os.getenv("DATABASE_URL", "")

# JWT secret for auth tokens (generate a strong random string)
JWT_SECRET: str = os.getenv("JWT_SECRET", "change-me-to-a-random-secret-key")
JWT_ALGORITHM: str = "HS256"
JWT_EXPIRATION_HOURS: int = 24
