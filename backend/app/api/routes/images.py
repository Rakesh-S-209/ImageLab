
from io import BytesIO

import cv2
import numpy as np

from fastapi import APIRouter, UploadFile, File, Form, HTTPException
from fastapi.responses import Response, StreamingResponse

from app.processors.grayscale import convert_to_grayscale
from app.processors.validation import validate_image


router = APIRouter(
    prefix="/api/v1/process",
    tags=["Image Processing"]
)

MAX_FILE_SIZE = 10 * 1024 * 1024  # 10 MB


@router.post("/grayscale")
async def grayscale_image(
    file: UploadFile = File(...)
):
    # 1. Validate the declared content type
    allowed_types = {
        "image/jpeg",
        "image/png",
        "image/webp"
    }

    if file.content_type not in allowed_types:
        raise HTTPException(
            status_code=415,
            detail="Unsupported image format"
        )

    # 2. Read image bytes
    contents = await file.read(MAX_FILE_SIZE + 1)

    if not contents:
        raise HTTPException(
            status_code=400,
            detail="Uploaded file is empty"
        )

    if len(contents) > MAX_FILE_SIZE:
        raise HTTPException(
            status_code=413,
            detail="Image exceeds 10 MB limit"
        )

    # 3. Decode image using OpenCV
    image_array = np.frombuffer(
        contents,
        dtype=np.uint8
    )

    try:
        image = cv2.imdecode(
            image_array,
            cv2.IMREAD_COLOR
        )
    except cv2.error as error:
        raise HTTPException(
            status_code=400,
            detail="Invalid image file"
        ) from error

    if image is None:
        raise HTTPException(
            status_code=400,
            detail="Invalid image file"
        )

    try:
        validate_image(image)
    except ValueError as error:
        raise HTTPException(
            status_code=400,
            detail=str(error)
        ) from error

    # 4. Process image
    try:
        processed = convert_to_grayscale(image)
    except ValueError as error:
        raise HTTPException(
            status_code=400,
            detail=str(error)
        ) from error
    except cv2.error as error:
        raise HTTPException(
            status_code=500,
            detail="Image processing failed"
        ) from error

    # 5. Encode processed image as PNG
    try:
        success, encoded_image = cv2.imencode(
            ".png",
            processed
        )
    except cv2.error as error:
        raise HTTPException(
            status_code=500,
            detail="Image encoding failed"
        ) from error

    if not success:
        raise HTTPException(
            status_code=500,
            detail="Image encoding failed"
        )

    # 6. Return processed image
    return StreamingResponse(
        BytesIO(encoded_image.tobytes()),
        media_type="image/png"
    )


@router.post("/export")
async def export_image(
    file: UploadFile = File(...),
    image_format: str = Form(..., alias="format"),
    quality: int = Form(default=90, ge=10, le=100)
):
    allowed_types = {
        "image/jpeg",
        "image/png",
        "image/webp"
    }

    if file.content_type not in allowed_types:
        raise HTTPException(
            status_code=415,
            detail="Unsupported image format"
        )

    contents = await file.read(MAX_FILE_SIZE + 1)

    if not contents:
        raise HTTPException(
            status_code=400,
            detail="Uploaded file is empty"
        )

    if len(contents) > MAX_FILE_SIZE:
        raise HTTPException(
            status_code=413,
            detail="Image exceeds 10 MB limit"
        )

    image_array = np.frombuffer(contents, dtype=np.uint8)
    try:
        image = cv2.imdecode(image_array, cv2.IMREAD_UNCHANGED)
    except cv2.error as error:
        raise HTTPException(
            status_code=400,
            detail="Invalid image file"
        ) from error

    if image is None:
        raise HTTPException(
            status_code=400,
            detail="Invalid image file"
        )

    try:
        validate_image(image)
    except ValueError as error:
        raise HTTPException(
            status_code=400,
            detail=str(error)
        ) from error

    image_format = image_format.lower()
    format_settings = {
        "png": (".png", "image/png", "imagelab-export.png"),
        "jpg": (".jpg", "image/jpeg", "imagelab-export.jpg"),
        "webp": (".webp", "image/webp", "imagelab-export.webp")
    }
    if image_format not in format_settings:
        raise HTTPException(
            status_code=400,
            detail="Unsupported export format. Use PNG, JPG or WebP."
        )

    extension, media_type, filename = format_settings[image_format]
    encode_options = []
    if image_format == "png":
        encode_options = [cv2.IMWRITE_PNG_COMPRESSION, 9]
    elif image_format == "jpg":
        encode_options = [cv2.IMWRITE_JPEG_QUALITY, quality]
    else:
        encode_options = [cv2.IMWRITE_WEBP_QUALITY, quality]

    try:
        success, encoded_image = cv2.imencode(
            extension,
            image,
            encode_options
        )
    except cv2.error as error:
        raise HTTPException(
            status_code=500,
            detail="Image encoding failed"
        ) from error

    if not success:
        raise HTTPException(
            status_code=500,
            detail="Image encoding failed"
        )

    return Response(
        content=encoded_image.tobytes(),
        media_type=media_type,
        headers={
            "Content-Disposition": f'attachment; filename="{filename}"'
        }
    )
