# ImageLab

ImageLab is a full-stack image editor with a React workspace and a FastAPI/OpenCV processing API. It supports non-destructive editing previews, image operations, history, comparison, zoom/pan, and PNG, JPG, and WebP export.

## Features

- Upload PNG, JPG, and WebP images (up to 10 MB).
- Apply grayscale, resize, brightness, contrast, average/Gaussian blur, edge detection, rotation, and crop.
- Preview edits live and interactively compare the original and selected edit.
- Undo/redo, browse editing history, zoom/pan, and reset to the original.
- Export the selected editing state as PNG, JPG, or WebP; lossy formats support quality settings.
- Process images through a stateless FastAPI API; the application does not persist uploaded images on the server.

## Screenshots

Screenshots are not included yet. Add reviewed captures under `docs/screenshots/` and link them here when available.

## Technology

- **Frontend:** React, TypeScript, Vite, Tailwind CSS, Axios, Vitest, React Testing Library.
- **Backend:** Python 3.13, FastAPI, OpenCV (headless), NumPy, pytest.
- **Deployment targets:** Vercel (static frontend) and Render (FastAPI web service).

## Architecture

The browser retains the original image, current preview, and edit history. Each processing request sends the selected image Blob and operation parameters to the API. FastAPI validates the upload, invokes a modular OpenCV processor, and returns an encoded image. The API is stateless and does not store images.

See [Architecture](docs/ARCHITECTURE.md) for the component diagram and data flow, and [API documentation](docs/API.md) for routes, parameters, and response behavior.

## Local development

Prerequisites:

- Node.js 20.19+ (or 22.12+) and npm.
- Python 3.13.3.

### Backend

From the repository root, create and activate a virtual environment, then install development dependencies:

```powershell
cd backend
py -3.13 -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements-dev.txt
Copy-Item .env.example .env
uvicorn app.main:app --reload --env-file .env
```

The API listens at `http://127.0.0.1:8000`. Interactive OpenAPI documentation is available at `/docs`.

### Frontend

In another terminal:

```powershell
cd frontend
npm ci
Copy-Item .env.example .env.local
npm run dev
```

Vite prints the local frontend URL (normally `http://localhost:5173`). `VITE_API_BASE_URL` is a public, build-time setting; it must contain the API base including `/api/v1`. It is not a secret. The code's local fallback targets `http://127.0.0.1:8000/api/v1`; deployments should set the Vercel environment variable explicitly.

## Testing and quality checks

Run frontend checks from `frontend/`:

```powershell
npm test
npm run test:coverage
npm run build
npm run lint
```

Run backend checks from `backend/`:

```powershell
python -m pytest -q
python -m pytest --cov=app --cov-report=term-missing
```

The backend API tests use FastAPI's `TestClient`; no running API server is required.

## Deployment

Deployment configuration is included but has **not** been deployed or verified against Vercel or Render.

### Render backend

1. Connect the repository to Render and create a Blueprint from [render.yaml](render.yaml), or create a Python Web Service manually.
2. Set the service root directory to `backend` if configuring it manually. Use build command `pip install -r requirements.txt` and start command `uvicorn app.main:app --host 0.0.0.0 --port $PORT`.
3. Provide `CORS_ORIGINS` as the exact Vercel origin, for example `https://your-project.vercel.app`. Separate multiple allowed origins with commas. Do not use `*`; production origins must use HTTPS. If the Vercel domain is not known yet, use a local origin temporarily and update it after the first Vercel deployment.
4. After deployment, verify `https://<render-service>.onrender.com/api/v1/health` returns JSON with `"status": "healthy"`.

### Vercel frontend

1. Import the repository into Vercel and set the project root directory to `frontend`. [vercel.json](frontend/vercel.json) configures the Vite build, static output, and SPA fallback.
2. Set the Vercel environment variable `VITE_API_BASE_URL` to `https://<render-service>.onrender.com/api/v1` for each environment you deploy. Vite embeds this value at build time, so redeploy after changing it.
3. Deploy the frontend, then add its exact production origin to Render's `CORS_ORIGINS` and redeploy the backend if needed.
4. Verify the frontend loads, upload an image, process it, and export it. If browser requests fail, confirm the frontend API URL and the backend's exact CORS origins.

Preview deployments use different origins; add only the preview origins you intentionally trust. Remove obsolete preview origins from Render.

### Deployment verification

After deploying the backend, check the health endpoint from PowerShell:

```powershell
curl.exe --fail --show-error https://<render-service>.onrender.com/api/v1/health
```

For browser CORS, send a preflight request with the exact deployed frontend origin and confirm the response includes that same `Access-Control-Allow-Origin` value:

```powershell
curl.exe -i -X OPTIONS "https://<render-service>.onrender.com/api/v1/process/grayscale" `
  -H "Origin: https://<your-project>.vercel.app" `
  -H "Access-Control-Request-Method: POST" `
  -H "Access-Control-Request-Headers: content-type"
```

Then open the Vercel site, upload a small test image, apply an operation, and export it. Also confirm the backend's `/docs` page loads. These checks are manual and must be completed after provider configuration.

Provider references: [Vite on Vercel](https://vercel.com/docs/frameworks/frontend/vite), [Deploy FastAPI on Render](https://render.com/docs/deploy-fastapi), and [Render Blueprint specification](https://render.com/docs/blueprint-spec).
