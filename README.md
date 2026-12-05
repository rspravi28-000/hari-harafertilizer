# HARI HARA FERTILIZERS — Frontend-Only Demo

Standalone React + Vite + TypeScript frontend demo for **HARI HARA FERTILIZERS** (Fertilizers, Seeds & Pesticides).

- Runs **100% in the browser** with no backend server, no `VITE_API_BASE_URL`, and no external database required.
- All products, batches, purchases, sales receipts, customer ledgers, suppliers, expenses, settings, and demo login sessions persist across browser refreshes via `localStorage`.

## Local Development & Build

```powershell
npm install
npm run dev     # Start Vite dev server
npm run build   # Build static dist/ bundle
```

## Vercel Deployment

Import this branch (`main` / `frontend-only`) directly in Vercel:
- **Framework Preset**: `Vite`
- **Build Command**: `npm run build`
- **Output Directory**: `dist`
- **Environment Variables**: None required
