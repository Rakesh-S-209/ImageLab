# ImageLab API

Base path: `/api/v1`. The interactive OpenAPI UI is available at `/docs`, with the schema at `/openapi.json`.

All processing inputs use `multipart/form-data`. Include the image in the `file` field. Accepted declared MIME types are `image/jpeg`, `image/png`, and `image/webp`; upload size is limited to 10 MiB. Image processing responses are PNG unless the export route is used.

## Service

### `GET /`

Returns a welcome message and a running status.

## Health

### `GET /api/v1/health`

Returns service health:

```json
{"status":"healthy","service":"ImageLab Backend"}
```

## Processing

| Method and route | Form fields | Notes |
|---|---|---|
| `POST /api/v1/process/grayscale` | `file` | Converts the image to grayscale. |
| `POST /api/v1/process/resize` | `file`, `width`, `height` | Dimensions: 1–8,192 px per side and no more than 40 million pixels. |
| `POST /api/v1/process/brightness` | `file`, `offset` | Integer offset from -255 to 255. |
| `POST /api/v1/process/contrast` | `file`, `factor` | Factor from 0 to 3. |
| `POST /api/v1/process/blur/average` | `file`, `kernel_size` | Odd kernel from 3 to 99; default 3. |
| `POST /api/v1/process/blur/gaussian` | `file`, `kernel_size`, `sigma` | Odd kernel from 3 to 99 (default 3); sigma from 0 to 100 (default 0). |
| `POST /api/v1/process/edge-detection` | `file`, `low_threshold`, `high_threshold` | Requires `0 <= low_threshold < high_threshold <= 255`; defaults 100 and 200. |
| `POST /api/v1/process/rotate` | `file`, `angle` | Angle from -360 to 360 degrees. |
| `POST /api/v1/process/crop` | `file`, `x`, `y`, `width`, `height` | Positive dimensions and a rectangle fully inside the image. |

Successful processing requests return PNG bytes with `Content-Type: image/png`.

## Export

### `POST /api/v1/process/export`

Form fields:

- `file`: current image Blob.
- `format`: `png`, `jpg`, or `webp`.
- `quality`: integer 10–100; defaults to 90. PNG uses lossless encoding and ignores the lossy quality setting.

Returns the selected encoded format with an attachment filename and matching image media type.

## Errors

Validation errors from FastAPI form constraints return `422`. Unsupported MIME types return `415`; empty or undecodable images, invalid processor parameters, and unsupported export formats return `400`; files larger than 10 MiB return `413`. OpenCV processing or encoding failures return `500` with a safe error detail.

## CORS

The service allows only the configured exact origins in `CORS_ORIGINS` (comma-separated). Production origins must use HTTPS. The default allowlist is limited to local Vite development origins. Credentials are disabled.
