# HARI HARA FERTILIZERS — Frontend

Standalone React + Vite + TypeScript frontend for **HARI HARA FERTILIZERS**.

## Environment Variable

Set `VITE_API_BASE_URL` to your running Express backend URL (with no trailing slash):

```env
VITE_API_BASE_URL=https://your-backend-url.example.com
```

Leave `VITE_API_BASE_URL` empty during local development (`npm run dev`), where Vite proxies `/api/*` requests to `http://localhost:3000`.

## Vercel Deployment

1. Import this branch (or the `frontend/` root directory) in Vercel.
2. Add Environment Variable `VITE_API_BASE_URL` pointing to your deployed backend server.
3. Add your Vercel frontend URL to `CORS_ORIGIN` on the backend server.
4. Build command: `npm run build` | Output directory: `dist`.
