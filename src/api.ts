import type { ShopSettings } from './types';

const RAW_API_BASE = (import.meta.env.VITE_API_BASE_URL ?? '').trim().replace(/\/+$/, '');

/** Base URL of the external backend API, or empty string when using local Vite proxy. */
export function getApiBaseUrl(): string {
  return RAW_API_BASE;
}

/** Resolve an API path like `/api/auth/me` against `VITE_API_BASE_URL` when configured. */
export function buildApiUrl(url: string): string {
  if (/^https?:\/\//i.test(url)) {
    return url;
  }
  if (!RAW_API_BASE) {
    return url;
  }
  const normalizedPath = url.startsWith('/') ? url : `/${url}`;
  return `${RAW_API_BASE}${normalizedPath}`;
}

export async function apiRequest<T>(url: string, options: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = {
    ...(options.headers as Record<string, string>),
  };
  if (options.body && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }

  const targetUrl = buildApiUrl(url);
  let res: Response;
  try {
    res = await fetch(targetUrl, {
      ...options,
      headers,
      credentials: 'include',
    });
  } catch {
    const hint = RAW_API_BASE
      ? `Cannot reach backend at ${RAW_API_BASE}. Check that the backend server is online and CORS_ORIGIN allows ${window.location.origin}.`
      : 'Cannot reach backend API. Start the backend server locally or set VITE_API_BASE_URL.';
    throw new Error(hint);
  }

  const contentType = res.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) {
    const isLocalHost =
      typeof window !== 'undefined' &&
      (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');
    if (!RAW_API_BASE && !isLocalHost) {
      throw new Error(
        'Backend API URL is not configured for this Vercel frontend. Set VITE_API_BASE_URL in Vercel Environment Variables to your backend server URL and redeploy.'
      );
    }
    throw new Error(`Unexpected non-JSON response from API (${res.status}).`);
  }

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || `Request failed (${res.status})`);
  }
  return data as T;
}

export function formatMoney(amount: number | string | null | undefined, settings?: ShopSettings | null): string {
  const num = Number(amount ?? 0);
  const formatted = Number.isFinite(num)
    ? num.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })
    : '0.00';
  const sym = settings?.currency_symbol || '[CURRENCY]';
  return sym === '[CURRENCY]' ? `${formatted} [CUR]` : `${sym}${formatted}`;
}

export function todayISO(): string {
  return new Date().toISOString().slice(0, 10);
}

export function downloadCsv(filename: string, rows: Array<Record<string, unknown>>): void {
  if (!rows.length) return;
  const headers = Object.keys(rows[0]);

  const escapeCell = (val: unknown): string => {
    let str = val === null || val === undefined ? '' : String(val);
    // Guard CSV spreadsheets against formula injection
    if (/^[=+\-@\t\r]/.test(str)) {
      str = `'${str}`;
    }
    if (/[",\n\r]/.test(str)) {
      str = `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const lines = [
    headers.map(escapeCell).join(','),
    ...rows.map((row) => headers.map((h) => escapeCell(row[h])).join(',')),
  ];

  const blob = new Blob([lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
