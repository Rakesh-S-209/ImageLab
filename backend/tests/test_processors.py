import cv2
import numpy as np
import pytest

from app.processors.adjustments import adjust_brightness, adjust_contrast
from app.processors.blur import average_blur, gaussian_blur
from app.processors.edges import detect_edges
from app.processors.grayscale import convert_to_grayscale
from app.processors.transforms import crop_image, resize_image, rotate_image
from app.processors.validation import (
    MAX_IMAGE_PIXELS,
    validate_dimensions,
    validate_image,
)


def sample_image() -> np.ndarray:
    image = np.zeros((12, 20, 3), dtype=np.uint8)
    image[:, 10:] = 255
    return image


def test_grayscale_conversion_matches_opencv():
    image = sample_image()

    result = convert_to_grayscale(image)

    assert result.shape == image.shape[:2]
    assert np.array_equal(result, cv2.cvtColor(image, cv2.COLOR_BGR2GRAY))


def test_brightness_clips_values_at_channel_bounds():
    image = np.array([[[0, 100, 255]]], dtype=np.uint8)

    assert adjust_brightness(image, 30).tolist() == [[[30, 130, 255]]]
    assert adjust_brightness(image, -100).tolist() == [[[0, 0, 155]]]


@pytest.mark.parametrize(
    ("factor", "expected"),
    [(0, 0), (1, 120), (2, 240)],
)
def test_contrast_applies_factor(factor, expected):
    image = np.full((1, 1, 3), 120, dtype=np.uint8)

    assert adjust_contrast(image, factor)[0, 0, 0] == expected


def test_blurs_preserve_dimensions_and_smooth_edges():
    image = sample_image()

    average = average_blur(image, 3)
    gaussian = gaussian_blur(image, 5, 1)

    assert average.shape == image.shape
    assert gaussian.shape == image.shape
    assert 0 < average[5, 9, 0] < 255
    assert 0 < gaussian[5, 9, 0] < 255


def test_edge_detection_returns_a_binary_grayscale_image():
    result = detect_edges(sample_image(), 50, 100)

    assert result.shape == sample_image().shape[:2]
    assert set(np.unique(result)).issubset({0, 255})
    assert np.count_nonzero(result) > 0


def test_resize_rotate_and_crop_preserve_requested_geometry():
    image = sample_image()

    resized = resize_image(image, 8, 10)
    rotated = rotate_image(image, 90)
    cropped = crop_image(image, 2, 3, 5, 6)

    assert resized.shape == (10, 8, 3)
    assert rotated.shape == (20, 12, 3)
    assert np.array_equal(cropped, image[3:9, 2:7])
    cropped[0, 0] = 255
    assert not np.array_equal(cropped[0, 0], image[3, 2])


@pytest.mark.parametrize(
    ("processor", "arguments"),
    [
        (adjust_brightness, {"offset": True}),
        (adjust_brightness, {"offset": 256}),
        (adjust_contrast, {"factor": float("nan")}),
        (adjust_contrast, {"factor": 3.1}),
        (average_blur, {"kernel_size": 4}),
        (gaussian_blur, {"kernel_size": 3, "sigma": float("inf")}),
        (detect_edges, {"low_threshold": 100, "high_threshold": 100}),
        (rotate_image, {"angle": 361}),
        (crop_image, {"x": 0.5, "y": 0, "width": 1, "height": 1}),
    ],
)
def test_processors_reject_invalid_parameters(processor, arguments):
    with pytest.raises(ValueError):
        processor(sample_image(), **arguments)


def test_validation_rejects_bad_image_shapes_and_pixel_limits():
    with pytest.raises(ValueError, match="Invalid or empty image"):
        validate_image(np.empty((0, 3), dtype=np.uint8))
    with pytest.raises(ValueError, match="unsupported number of channels"):
        validate_image(np.zeros((2, 2, 2), dtype=np.uint8))
    with pytest.raises(ValueError, match="cannot exceed"):
        validate_dimensions(6400, 6400)
    assert MAX_IMAGE_PIXELS == 40_000_000
