import math

import cv2
import numpy as np

from app.processors.validation import validate_image


def adjust_brightness(image: np.ndarray, offset: int) -> np.ndarray:
    validate_image(image)
    if isinstance(offset, bool) or not isinstance(offset, int):
        raise ValueError("Brightness offset must be an integer")
    if not -255 <= offset <= 255:
        raise ValueError("Brightness offset must be between -255 and 255")

    adjusted = image.astype(np.int16) + offset
    return np.clip(adjusted, 0, 255).astype(np.uint8)


def adjust_contrast(image: np.ndarray, factor: float) -> np.ndarray:
    validate_image(image)
    if not math.isfinite(factor) or not 0 <= factor <= 3:
        raise ValueError("Contrast factor must be between 0 and 3")

    return cv2.convertScaleAbs(image, alpha=factor)
