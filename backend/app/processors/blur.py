import cv2
import numpy as np

from app.processors.validation import validate_image


def _validate_kernel_size(kernel_size: int) -> None:
    if (
        isinstance(kernel_size, bool)
        or not isinstance(kernel_size, int)
        or kernel_size < 3
        or kernel_size > 99
        or kernel_size % 2 == 0
    ):
        raise ValueError("Kernel size must be an odd integer between 3 and 99")


def average_blur(image: np.ndarray, kernel_size: int = 3) -> np.ndarray:
    validate_image(image)
    _validate_kernel_size(kernel_size)
    return cv2.blur(image, (kernel_size, kernel_size))


def gaussian_blur(
    image: np.ndarray,
    kernel_size: int = 3,
    sigma: float = 0,
) -> np.ndarray:
    validate_image(image)
    _validate_kernel_size(kernel_size)
    if not np.isfinite(sigma) or not 0 <= sigma <= 100:
        raise ValueError("Gaussian sigma must be between 0 and 100")

    return cv2.GaussianBlur(
        image,
        (kernel_size, kernel_size),
        sigmaX=sigma,
    )
