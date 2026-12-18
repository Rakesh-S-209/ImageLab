
import cv2
import numpy as np


def convert_to_grayscale(image: np.ndarray) -> np.ndarray:
    """
    Convert a BGR image into grayscale.

    Args:
        image: Input image as a NumPy array.

    Returns:
        Grayscale image as a NumPy array.
    """
    if image is None or image.size == 0:
        raise ValueError("Invalid or empty image")

    return cv2.cvtColor(image, cv2.COLOR_BGR2GRAY)
