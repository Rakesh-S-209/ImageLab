
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from app.api.routes.images import router as images_router
from app.api.routes.image_operations import router as image_operations_router
from app.core.config import parse_cors_origins

app = FastAPI(
    title="ImageLab API",
    description="Image processing API powered by OpenCV",
    version="1.0.0"
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=parse_cors_origins(),
    allow_credentials=False,
    allow_methods=["GET", "POST"],
    allow_headers=["Content-Type"],
)

app.include_router(images_router)
app.include_router(image_operations_router)


@app.get("/")
def root():
    return {
        "message": "Welcome to ImageLab API",
        "status": "running"
    }


@app.get("/api/v1/health")
def health():
    return {
        "status": "healthy",
        "service": "ImageLab Backend"
    }
