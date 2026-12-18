import numpy as np


MAX_IMAGE_DIMENSION = 8192
MAX_IMAGE_PIXELS = 40_000_000


def validate_image(image: np.ndarray) -> None:
    if image is None or image.size == 0:
        raise ValueError("Invalid or empty image")
    if image.ndim not in (2, 3):
        raise ValueError("Image must have two or three dimensions")
    if image.ndim == 3 and image.shape[2] not in (1, 3, 4):
        raise ValueError("Image has an unsupported number of channels")

    height, width = image.shape[:2]
    validate_dimensions(width, height)


def validate_dimensions(width: int, height: int) -> None:
    if (
        isinstance(width, bool)
        or isinstance(height, bool)
        or not isinstance(width, int)
        or not isinstance(height, int)
    ):
        raise ValueError("Image dimensions must be integers")
    if width < 1 or height < 1:
        raise ValueError("Image dimensions must be positive")
    if width > MAX_IMAGE_DIMENSION or height > MAX_IMAGE_DIMENSION:
        raise ValueError(
            f"Image dimensions cannot exceed {MAX_IMAGE_DIMENSION} pixels"
        )
    if width * height > MAX_IMAGE_PIXELS:
        raise ValueError(
            f"Image cannot exceed {MAX_IMAGE_PIXELS} pixels"
        )
