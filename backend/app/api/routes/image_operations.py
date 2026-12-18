from io import BytesIO
from typing import Callable

import cv2
import numpy as np
from fastapi import APIRouter, File, Form, HTTPException, UploadFile
from fastapi.responses import StreamingResponse

from app.processors.adjustments import adjust_brightness, adjust_contrast
from app.processors.blur import average_blur, gaussian_blur
from app.processors.edges import detect_edges
from app.processors.transforms import crop_image, resize_image, rotate_image
from app.processors.validation import MAX_IMAGE_DIMENSION


router = APIRouter(
    prefix="/api/v1/process",
    tags=["Image Operations"],
)

MAX_FILE_SIZE = 10 * 1024 * 1024
ALLOWED_IMAGE_TYPES = {"image/jpeg", "image/png", "image/webp"}


async def _run_operation(
    file: UploadFile,
    processor: Callable[..., np.ndarray],
    **parameters: int | float,
) -> StreamingResponse:
    if file.content_type not in ALLOWED_IMAGE_TYPES:
        raise HTTPException(
            status_code=415,
            detail="Unsupported image format",
        )

    contents = await file.read(MAX_FILE_SIZE + 1)
    if not contents:
        raise HTTPException(
            status_code=400,
            detail="Uploaded file is empty",
        )
    if len(contents) > MAX_FILE_SIZE:
        raise HTTPException(
            status_code=413,
            detail="Image exceeds 10 MB limit",
        )

    try:
        image = cv2.imdecode(
            np.frombuffer(contents, dtype=np.uint8),
            cv2.IMREAD_COLOR,
        )
    except cv2.error as error:
        raise HTTPException(
            status_code=400,
            detail="Invalid image file",
        ) from error

    if image is None:
        raise HTTPException(
            status_code=400,
            detail="Invalid image file",
        )

    try:
        processed = processor(image, **parameters)
    except ValueError as error:
        raise HTTPException(
            status_code=400,
            detail=str(error),
        ) from error
    except cv2.error as error:
        raise HTTPException(
            status_code=500,
            detail="Image processing failed",
        ) from error

    try:
        success, encoded_image = cv2.imencode(".png", processed)
    except cv2.error as error:
        raise HTTPException(
            status_code=500,
            detail="Image encoding failed",
        ) from error

    if not success:
        raise HTTPException(
            status_code=500,
            detail="Image encoding failed",
        )

    return StreamingResponse(
        BytesIO(encoded_image.tobytes()),
        media_type="image/png",
    )


@router.post("/resize")
async def resize(
    file: UploadFile = File(...),
    width: int = Form(..., ge=1, le=MAX_IMAGE_DIMENSION),
    height: int = Form(..., ge=1, le=MAX_IMAGE_DIMENSION),
):
    return await _run_operation(
        file,
        resize_image,
        width=width,
        height=height,
    )


@router.post("/brightness")
async def brightness(
    file: UploadFile = File(...),
    offset: int = Form(..., ge=-255, le=255),
):
    return await _run_operation(file, adjust_brightness, offset=offset)


@router.post("/contrast")
async def contrast(
    file: UploadFile = File(...),
    factor: float = Form(..., ge=0, le=3),
):
    return await _run_operation(file, adjust_contrast, factor=factor)


@router.post("/blur/average")
async def blur_average(
    file: UploadFile = File(...),
    kernel_size: int = Form(default=3, ge=3, le=99),
):
    return await _run_operation(
        file,
        average_blur,
        kernel_size=kernel_size,
    )


@router.post("/blur/gaussian")
async def blur_gaussian(
    file: UploadFile = File(...),
    kernel_size: int = Form(default=3, ge=3, le=99),
    sigma: float = Form(default=0, ge=0, le=100),
):
    return await _run_operation(
        file,
        gaussian_blur,
        kernel_size=kernel_size,
        sigma=sigma,
    )


@router.post("/edge-detection")
async def edge_detection(
    file: UploadFile = File(...),
    low_threshold: int = Form(default=100, ge=0, le=254),
    high_threshold: int = Form(default=200, ge=1, le=255),
):
    return await _run_operation(
        file,
        detect_edges,
        low_threshold=low_threshold,
        high_threshold=high_threshold,
    )


@router.post("/rotate")
async def rotate(
    file: UploadFile = File(...),
    angle: float = Form(..., ge=-360, le=360),
):
    return await _run_operation(file, rotate_image, angle=angle)


@router.post("/crop")
async def crop(
    file: UploadFile = File(...),
    x: int = Form(..., ge=0),
    y: int = Form(..., ge=0),
    width: int = Form(..., ge=1, le=MAX_IMAGE_DIMENSION),
    height: int = Form(..., ge=1, le=MAX_IMAGE_DIMENSION),
):
    return await _run_operation(
        file,
        crop_image,
        x=x,
        y=y,
        width=width,
        height=height,
    )
