# ImageLab Architecture

## Components

```mermaid
flowchart LR
    Browser["React editor<br/>Vercel static site"]
    Api["FastAPI API<br/>Render web service"]
    Processors["OpenCV processors"]

    Browser -->|"multipart image + parameters<br/>VITE_API_BASE_URL/api/v1"| Api
    Api --> Processors
    Processors -->|"encoded image response"| Api
    Api -->|"PNG preview or requested export format"| Browser
```

## Frontend

The React application owns the editing session: the uploaded original, current preview, operation controls, selected history snapshot, comparison position, and view transform. Image Blobs and preview object URLs remain in browser memory. Axios sends the current image and operation parameters to the backend; exports send the currently selected history image.

`VITE_API_BASE_URL` configures the API base at Vite build time and includes the `/api/v1` prefix. Vite-prefixed variables are visible in the browser bundle and must not contain secrets.

## Backend

FastAPI exposes health, grayscale, image-operation, and export routes. Uploads are type-checked and limited to 10 MB; image dimensions and operation parameters are validated before processing. Processor modules handle adjustments, blur, edges, grayscale, and transforms. Results are encoded and returned directly; the backend has no image database or persistent upload storage.

`CORS_ORIGINS` is a comma-separated allowlist of exact browser origins. Localhost origins are used only when the variable is unset. Wildcards and non-HTTPS remote origins are rejected. CORS credentials are disabled.

## Request flow

1. The browser uploads an image and keeps the original as its reset/compare source.
2. The selected processor request includes an image file and form parameters.
3. FastAPI validates the request, calls the relevant OpenCV processor, and returns an image response.
4. The frontend stores the returned Blob as a history snapshot and uses a managed object URL for preview.
5. Export posts the currently selected snapshot and requested format/quality.

## Deployment boundaries

- Vercel serves the static Vite build; `frontend/vercel.json` provides build/output settings and SPA fallback.
- Render runs the Python API using `$PORT`; `render.yaml` specifies the health path, Python version, and required CORS environment setting.
- The Vercel API URL is a public build setting. CORS origins are configuration, not authentication; the API does not currently implement user accounts or authorization.
