import cv2
import numpy as np
import pytest
from fastapi.testclient import TestClient

from app.api.routes import image_operations as operation_routes
from app.main import app


client = TestClient(app)


def create_test_image(width: int = 20, height: int = 12) -> np.ndarray:
    image = np.zeros((height, width, 3), dtype=np.uint8)
    image[:, : width // 2] = (20, 100, 220)
    image[:, width // 2 :] = (180, 40, 60)
    return image


def encode_image(image: np.ndarray | None = None) -> bytes:
    if image is None:
        image = create_test_image()
    success, encoded = cv2.imencode(".png", image)
    assert success
    return encoded.tobytes()


def post_operation(path: str, data: dict[str, str]) -> np.ndarray:
    response = client.post(
        f"/api/v1/process{path}",
        files={"file": ("input.png", encode_image(), "image/png")},
        data=data,
    )
    assert response.status_code == 200
    assert response.headers["content-type"] == "image/png"
    image = cv2.imdecode(
        np.frombuffer(response.content, dtype=np.uint8),
        cv2.IMREAD_UNCHANGED,
    )
    assert image is not None
    return image


def test_resize_returns_requested_dimensions():
    image = post_operation("/resize", {"width": "8", "height": "10"})

    assert image.shape == (10, 8, 3)


def test_brightness_adjusts_pixel_values_and_clips():
    image = post_operation("/brightness", {"offset": "30"})

    assert image[0, 0].tolist() == [50, 130, 250]


def test_contrast_adjusts_pixel_values_and_clips():
    image = post_operation("/contrast", {"factor": "1.5"})

    assert image[0, 0].tolist() == [30, 150, 255]


def test_average_blur_blends_neighboring_pixels():
    image = post_operation("/blur/average", {"kernel_size": "3"})

    assert image.shape == create_test_image().shape
    assert image[5, 9].tolist() != create_test_image()[5, 9].tolist()


def test_gaussian_blur_blends_neighboring_pixels():
    image = post_operation(
        "/blur/gaussian",
        {"kernel_size": "5", "sigma": "1.0"},
    )

    assert image.shape == create_test_image().shape
    assert image[5, 9].tolist() != create_test_image()[5, 9].tolist()


def test_edge_detection_returns_single_channel_edges():
    image = post_operation(
        "/edge-detection",
        {"low_threshold": "50", "high_threshold": "100"},
    )

    assert image.shape == (12, 20)
    assert np.count_nonzero(image) > 0


def test_rotation_expands_bounds_to_preserve_rotated_image():
    image = post_operation("/rotate", {"angle": "90"})

    assert image.shape == (20, 12, 3)


def test_crop_returns_requested_region():
    image = post_operation(
        "/crop",
        {"x": "2", "y": "3", "width": "5", "height": "6"},
    )

    expected = create_test_image()[3:9, 2:7]
    assert image.shape == (6, 5, 3)
    assert np.array_equal(image, expected)


@pytest.mark.parametrize(
    ("path", "data", "status_code"),
    [
        ("/resize", {"width": "0", "height": "10"}, 422),
        ("/resize", {"width": "8192", "height": "8192"}, 400),
        ("/brightness", {"offset": "256"}, 422),
        ("/contrast", {"factor": "3.1"}, 422),
        ("/blur/average", {"kernel_size": "4"}, 400),
        (
            "/blur/gaussian",
            {"kernel_size": "4", "sigma": "1"},
            400,
        ),
        (
            "/edge-detection",
            {"low_threshold": "200", "high_threshold": "100"},
            400,
        ),
        ("/rotate", {"angle": "361"}, 422),
        (
            "/crop",
            {"x": "16", "y": "0", "width": "5", "height": "6"},
            400,
        ),
    ],
)
def test_operations_reject_invalid_parameters(path, data, status_code):
    response = client.post(
        f"/api/v1/process{path}",
        files={"file": ("input.png", encode_image(), "image/png")},
        data=data,
    )

    assert response.status_code == status_code


def test_operation_rejects_unsupported_upload_type():
    response = client.post(
        "/api/v1/process/resize",
        files={"file": ("input.gif", b"invalid", "image/gif")},
        data={"width": "8", "height": "10"},
    )

    assert response.status_code == 415


def test_operation_rejects_invalid_image_data():
    response = client.post(
        "/api/v1/process/resize",
        files={"file": ("input.png", b"invalid", "image/png")},
        data={"width": "8", "height": "10"},
    )

    assert response.status_code == 400
    assert response.json()["detail"] == "Invalid image file"


def test_operation_rejects_empty_file():
    response = client.post(
        "/api/v1/process/resize",
        files={"file": ("input.png", b"", "image/png")},
        data={"width": "8", "height": "10"},
    )

    assert response.status_code == 400
    assert response.json()["detail"] == "Uploaded file is empty"


def test_operation_rejects_file_over_size_limit():
    response = client.post(
        "/api/v1/process/resize",
        files={
            "file": (
                "input.png",
                b"x" * (10 * 1024 * 1024 + 1),
                "image/png",
            )
        },
        data={"width": "8", "height": "10"},
    )

    assert response.status_code == 413
    assert response.json()["detail"] == "Image exceeds 10 MB limit"


def test_operation_reports_opencv_processing_failure(monkeypatch):
    source_image = encode_image()

    def fail_processing(*_args, **_kwargs):
        raise cv2.error("processing failed")

    monkeypatch.setattr(operation_routes, "adjust_brightness", fail_processing)
    response = client.post(
        "/api/v1/process/brightness",
        files={"file": ("input.png", source_image, "image/png")},
        data={"offset": "10"},
    )

    assert response.status_code == 500
    assert response.json()["detail"] == "Image processing failed"


def test_operation_reports_encoding_failure(monkeypatch):
    source_image = encode_image()

    def fail_encoding(*_args, **_kwargs):
        raise cv2.error("encoding failed")

    monkeypatch.setattr(operation_routes.cv2, "imencode", fail_encoding)
    response = client.post(
        "/api/v1/process/brightness",
        files={"file": ("input.png", source_image, "image/png")},
        data={"offset": "10"},
    )

    assert response.status_code == 500
    assert response.json()["detail"] == "Image encoding failed"
