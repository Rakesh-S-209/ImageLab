import math

import cv2
import numpy as np

from app.processors.validation import validate_dimensions, validate_image


def resize_image(
    image: np.ndarray,
    width: int,
    height: int,
) -> np.ndarray:
    validate_image(image)
    validate_dimensions(width, height)

    source_height, source_width = image.shape[:2]
    interpolation = (
        cv2.INTER_AREA
        if width < source_width or height < source_height
        else cv2.INTER_LINEAR
    )
    return cv2.resize(image, (width, height), interpolation=interpolation)


def rotate_image(image: np.ndarray, angle: float) -> np.ndarray:
    validate_image(image)
    if not math.isfinite(angle) or not -360 <= angle <= 360:
        raise ValueError("Rotation angle must be between -360 and 360 degrees")

    height, width = image.shape[:2]
    center = (width / 2, height / 2)
    matrix = cv2.getRotationMatrix2D(center, angle, 1.0)
    cosine = abs(matrix[0, 0])
    sine = abs(matrix[0, 1])
    output_width = int(round(height * sine + width * cosine))
    output_height = int(round(height * cosine + width * sine))
    validate_dimensions(output_width, output_height)

    matrix[0, 2] += output_width / 2 - center[0]
    matrix[1, 2] += output_height / 2 - center[1]
    return cv2.warpAffine(
        image,
        matrix,
        (output_width, output_height),
        flags=cv2.INTER_LINEAR,
        borderMode=cv2.BORDER_CONSTANT,
        borderValue=(0, 0, 0),
    )


def crop_image(
    image: np.ndarray,
    x: int,
    y: int,
    width: int,
    height: int,
) -> np.ndarray:
    validate_image(image)
    if any(isinstance(value, bool) or not isinstance(value, int) for value in (x, y, width, height)):
        raise ValueError("Crop coordinates and dimensions must be integers")
    if x < 0 or y < 0 or width < 1 or height < 1:
        raise ValueError("Crop coordinates must be non-negative and dimensions positive")

    image_height, image_width = image.shape[:2]
    if x + width > image_width or y + height > image_height:
        raise ValueError("Crop region must fit inside the image")
    return image[y:y + height, x:x + width].copy()
