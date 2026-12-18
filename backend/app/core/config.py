import os
from urllib.parse import urlsplit


DEFAULT_CORS_ORIGINS = (
    "http://localhost:5173",
    "http://127.0.0.1:5173",
)


def parse_cors_origins(value: str | None = None) -> list[str]:
    if value is None:
        value = os.getenv("CORS_ORIGINS")
    if value is None:
        return list(DEFAULT_CORS_ORIGINS)

    origins = list(
        dict.fromkeys(
            origin.strip().rstrip("/")
            for origin in value.split(",")
            if origin.strip()
        )
    )
    if not origins:
        raise ValueError("CORS_ORIGINS must contain at least one exact origin.")

    local_hosts = {"localhost", "127.0.0.1", "::1"}
    for origin in origins:
        try:
            parts = urlsplit(origin)
            parts.port
        except ValueError as error:
            raise ValueError(
                f"Invalid CORS origin: {origin}"
            ) from error

        if (
            "*" in origin
            or parts.scheme not in {"http", "https"}
            or not parts.hostname
            or parts.path
            or parts.query
            or parts.fragment
            or parts.username is not None
            or parts.password is not None
        ):
            raise ValueError(
                f"CORS_ORIGINS must contain exact origin URLs without paths: {origin}"
            )
        if parts.scheme != "https" and parts.hostname.lower() not in local_hosts:
            raise ValueError(
                "Non-local CORS origins must use HTTPS."
            )

    return origins
