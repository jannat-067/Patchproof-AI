import logging

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

try:
    from .config import get_config
    from .routes.auth import router as auth_router
    from .routes.code import router as code_router
    from .routes.analysis import router as analysis_router
    from .routes.patches import router as patches_router
    from .routes.projects import router as projects_router
    from .routes.sandbox import router as sandbox_router
except ImportError:
    from config import get_config
    from routes.auth import router as auth_router
    from routes.code import router as code_router
    from routes.analysis import router as analysis_router
    from routes.patches import router as patches_router
    from routes.projects import router as projects_router
    from routes.sandbox import router as sandbox_router

config = get_config()
logging.basicConfig(
    level=getattr(logging, config["log_level"], logging.INFO),
    format="%(asctime)s %(levelname)s %(name)s %(message)s",
)
logger = logging.getLogger("patchproof")

app = FastAPI(
    title=config["app_name"],
    version="0.1.0",
)

allowed_origins = [
    origin.strip()
    for origin in config["cors_origins"].split(",")
    if origin.strip()
]
app.add_middleware(
    CORSMiddleware,
    allow_origins=allowed_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth_router)
app.include_router(code_router)
app.include_router(projects_router)
app.include_router(analysis_router)
app.include_router(sandbox_router)
app.include_router(patches_router)


@app.exception_handler(Exception)
async def unexpected_error_handler(request: Request, exc: Exception) -> JSONResponse:
    logger.exception("Unhandled error for %s %s", request.method, request.url.path)
    return JSONResponse(
        status_code=500,
        content={
            "error": {
                "code": "INTERNAL_SERVER_ERROR",
                "message": "An unexpected server error occurred.",
            }
        },
    )


@app.get("/")
async def root() -> dict[str, str]:
    return {
        "name": config["app_name"],
        "status": "running",
    }


@app.get("/health")
async def health() -> dict[str, str]:
    return {"status": "ok"}

