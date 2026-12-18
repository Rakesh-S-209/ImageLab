import cv2
import numpy as np

from app.processors.validation import validate_image


def detect_edges(
    image: np.ndarray,
    low_threshold: int = 100,
    high_threshold: int = 200,
) -> np.ndarray:
    validate_image(image)
    if (
        isinstance(low_threshold, bool)
        or isinstance(high_threshold, bool)
        or not isinstance(low_threshold, int)
        or not isinstance(high_threshold, int)
        or not 0 <= low_threshold < high_threshold <= 255
    ):
        raise ValueError(
            "Edge thresholds must satisfy 0 <= low threshold < high threshold <= 255"
        )

    if image.ndim == 2:
        grayscale = image
    elif image.shape[2] == 1:
        grayscale = image[:, :, 0]
    elif image.shape[2] == 3:
        grayscale = cv2.cvtColor(image, cv2.COLOR_BGR2GRAY)
    else:
        grayscale = cv2.cvtColor(image, cv2.COLOR_BGRA2GRAY)
    return cv2.Canny(grayscale, low_threshold, high_threshold)
