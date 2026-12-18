import cv2
import numpy as np
import pytest
from fastapi.testclient import TestClient
from starlette.datastructures import UploadFile as StarletteUploadFile

from app.api.routes import images as images_route
from app.core.config import DEFAULT_CORS_ORIGINS, parse_cors_origins
from app.main import app


client = TestClient(app)


def test_health_check_reports_healthy_service():
    response = client.get("/api/v1/health")

    assert response.status_code == 200
    assert response.json() == {
        "status": "healthy",
        "service": "ImageLab Backend",
    }


def encode_test_image(extension: str = ".png") -> bytes:
    image = np.zeros((16, 16, 3), dtype=np.uint8)
    image[:, :8] = (20, 100, 220)
    image[:, 8:] = (180, 40, 60)
    success, encoded = cv2.imencode(extension, image)
    assert success
    return encoded.tobytes()


def encode_processed_image() -> bytes:
    image = cv2.imdecode(
        np.frombuffer(encode_test_image(), dtype=np.uint8),
        cv2.IMREAD_COLOR,
    )
    processed = cv2.cvtColor(image, cv2.COLOR_BGR2GRAY)
    success, encoded = cv2.imencode(".png", processed)
    assert success
    return encoded.tobytes()


@pytest.mark.parametrize(
    ("image_format", "media_type", "filename"),
    [
        ("png", "image/png", "imagelab-export.png"),
        ("jpg", "image/jpeg", "imagelab-export.jpg"),
        ("webp", "image/webp", "imagelab-export.webp"),
    ],
)
def test_export_supported_formats(image_format, media_type, filename):
    source_image = encode_processed_image()
    response = client.post(
        "/api/v1/process/export",
        files={"file": ("processed.png", source_image, "image/png")},
        data={"format": image_format, "quality": "90"},
    )

    assert response.status_code == 200
    assert response.headers["content-type"] == media_type
    assert filename in response.headers["content-disposition"]
    exported_image = cv2.imdecode(
        np.frombuffer(response.content, dtype=np.uint8),
        cv2.IMREAD_UNCHANGED,
    )
    assert exported_image is not None
    assert exported_image.shape[:2] == (16, 16)

    if image_format == "png":
        source_array = cv2.imdecode(
            np.frombuffer(source_image, dtype=np.uint8),
            cv2.IMREAD_UNCHANGED,
        )
        assert np.array_equal(exported_image, source_array)


def test_export_defaults_quality_to_90():
    response = client.post(
        "/api/v1/process/export",
        files={"file": ("processed.png", encode_test_image(), "image/png")},
        data={"format": "webp"},
    )

    assert response.status_code == 200


@pytest.mark.parametrize("quality", ["9", "101"])
def test_export_rejects_quality_outside_supported_range(quality):
    response = client.post(
        "/api/v1/process/export",
        files={"file": ("processed.png", encode_test_image(), "image/png")},
        data={"format": "jpg", "quality": quality},
    )

    assert response.status_code == 422


@pytest.mark.parametrize("quality", ["10", "100"])
def test_export_accepts_quality_range_boundaries(quality):
    response = client.post(
        "/api/v1/process/export",
        files={"file": ("processed.png", encode_processed_image(), "image/png")},
        data={"format": "webp", "quality": quality},
    )

    assert response.status_code == 200


def test_export_rejects_unsupported_format():
    response = client.post(
        "/api/v1/process/export",
        files={"file": ("processed.png", encode_test_image(), "image/png")},
        data={"format": "gif"},
    )

    assert response.status_code == 400
    assert response.json()["detail"].startswith("Unsupported export format")


def test_export_rejects_invalid_image_data():
    response = client.post(
        "/api/v1/process/export",
        files={"file": ("processed.png", b"not an image", "image/png")},
        data={"format": "png"},
    )

    assert response.status_code == 400
    assert response.json()["detail"] == "Invalid image file"


def test_grayscale_processing_still_returns_grayscale_png():
    response = client.post(
        "/api/v1/process/grayscale",
        files={"file": ("original.png", encode_test_image(), "image/png")},
    )

    assert response.status_code == 200
    assert response.headers["content-type"] == "image/png"
    processed_image = cv2.imdecode(
        np.frombuffer(response.content, dtype=np.uint8),
        cv2.IMREAD_UNCHANGED,
    )
    assert processed_image is not None
    assert processed_image.ndim == 2


@pytest.mark.parametrize(
    ("image_format", "expected_options"),
    [
        ("png", [cv2.IMWRITE_PNG_COMPRESSION, 9]),
        ("jpg", [cv2.IMWRITE_JPEG_QUALITY, 37]),
        ("webp", [cv2.IMWRITE_WEBP_QUALITY, 37]),
    ],
)
def test_export_uses_lossless_png_and_requested_lossy_quality(
    image_format, expected_options, monkeypatch
):
    source_image = encode_processed_image()
    original_imencode = cv2.imencode
    observed_options = []

    def observe_encode(extension, image, options):
        observed_options.extend(options)
        return original_imencode(extension, image, options)

    monkeypatch.setattr(images_route.cv2, "imencode", observe_encode)
    response = client.post(
        "/api/v1/process/export",
        files={"file": ("processed.png", source_image, "image/png")},
        data={"format": image_format, "quality": "37"},
    )

    assert response.status_code == 200
    assert observed_options == expected_options


@pytest.mark.parametrize("endpoint", ["/api/v1/process/grayscale", "/api/v1/process/export"])
@pytest.mark.parametrize(
    ("contents", "content_type", "status_code", "detail"),
    [
        (b"", "image/png", 400, "Uploaded file is empty"),
        (b"corrupt image payload", "image/png", 400, "Invalid image file"),
        (b"unsupported", "image/gif", 415, "Unsupported image format"),
        (
            b"x" * (10 * 1024 * 1024 + 1),
            "image/png",
            413,
            "Image exceeds 10 MB limit",
        ),
    ],
)
def test_grayscale_and_export_validate_uploads(
    endpoint, contents, content_type, status_code, detail
):
    request_data = {"format": "png"} if endpoint.endswith("/export") else None
    response = client.post(
        endpoint,
        files={"file": ("input.png", contents, content_type)},
        data=request_data,
    )

    assert response.status_code == status_code
    assert response.json()["detail"] == detail


@pytest.mark.parametrize(
    ("endpoint", "form_data"),
    [
        ("/api/v1/process/grayscale", None),
        ("/api/v1/process/export", {"format": "png"}),
        ("/api/v1/process/resize", {"width": "8", "height": "8"}),
    ],
)
def test_upload_routes_limit_bytes_read_per_request(
    endpoint, form_data, monkeypatch
):
    source_image = encode_test_image()
    read_sizes = []
    original_read = StarletteUploadFile.read

    async def observe_read(file, size=-1):
        read_sizes.append(size)
        return await original_read(file, size)

    monkeypatch.setattr(StarletteUploadFile, "read", observe_read)
    response = client.post(
        endpoint,
        files={"file": ("input.png", source_image, "image/png")},
        data=form_data,
    )

    assert response.status_code == 200
    assert read_sizes == [10 * 1024 * 1024 + 1]


@pytest.mark.parametrize("endpoint", ["/api/v1/process/grayscale", "/api/v1/process/export"])
def test_grayscale_and_export_reject_decode_errors(endpoint, monkeypatch):
    source_image = encode_test_image()

    def fail_decode(*_args, **_kwargs):
        raise cv2.error("decode failed")

    monkeypatch.setattr(images_route.cv2, "imdecode", fail_decode)
    response = client.post(
        endpoint,
        files={"file": ("input.png", source_image, "image/png")},
        data={"format": "png"} if endpoint.endswith("/export") else None,
    )

    assert response.status_code == 400
    assert response.json()["detail"] == "Invalid image file"


@pytest.mark.parametrize("endpoint", ["/api/v1/process/grayscale", "/api/v1/process/export"])
@pytest.mark.parametrize("failure", ["exception", "false"])
def test_grayscale_and_export_report_encoding_failures(
    endpoint, failure, monkeypatch
):
    source_image = encode_test_image()

    def fail_encode(*_args, **_kwargs):
        if failure == "exception":
            raise cv2.error("encode failed")
        return False, None

    monkeypatch.setattr(images_route.cv2, "imencode", fail_encode)
    response = client.post(
        endpoint,
        files={"file": ("input.png", source_image, "image/png")},
        data={"format": "png"} if endpoint.endswith("/export") else None,
    )

    assert response.status_code == 500
    assert response.json()["detail"] == "Image encoding failed"


@pytest.mark.parametrize("endpoint", ["/api/v1/process/grayscale", "/api/v1/process/export"])
def test_grayscale_and_export_reject_images_above_pixel_limit(
    endpoint, monkeypatch
):
    source_image = encode_test_image()
    large_image = np.lib.stride_tricks.as_strided(
        np.zeros(1, dtype=np.uint8),
        shape=(6400, 6400),
        strides=(0, 0),
    )
    monkeypatch.setattr(
        images_route.cv2,
        "imdecode",
        lambda *_args, **_kwargs: large_image,
    )
    response = client.post(
        endpoint,
        files={"file": ("input.png", source_image, "image/png")},
        data={"format": "png"} if endpoint.endswith("/export") else None,
    )

    assert response.status_code == 400
    assert "40000000 pixels" in response.json()["detail"]


def test_cors_defaults_to_local_development_origins(monkeypatch):
    monkeypatch.delenv("CORS_ORIGINS", raising=False)
    assert parse_cors_origins(None) == list(DEFAULT_CORS_ORIGINS)


def test_cors_reads_configured_origins_from_environment(monkeypatch):
    monkeypatch.setenv("CORS_ORIGINS", "https://imagelab.vercel.app")

    assert parse_cors_origins() == ["https://imagelab.vercel.app"]


def test_cors_normalizes_exact_https_origins():
    assert parse_cors_origins(
        " https://imagelab.vercel.app/ , https://preview.example.com, "
        "https://imagelab.vercel.app "
    ) == [
        "https://imagelab.vercel.app",
        "https://preview.example.com",
    ]


@pytest.mark.parametrize(
    "origins",
    [
        "",
        "*",
        "https://*.vercel.app",
        "https://imagelab.vercel.app/editor",
        "http://example.com",
        "https://user:password@example.com",
        "https://@example.com",
    ],
)
def test_cors_rejects_wildcards_and_unsafe_origins(origins):
    with pytest.raises(ValueError):
        parse_cors_origins(origins)
