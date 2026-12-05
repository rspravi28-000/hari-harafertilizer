import { handleDemoRequest } from './demoStore';
import type { ShopSettings } from './types';

export async function apiRequest<T>(url: string, options: RequestInit = {}): Promise<T> {
  return handleDemoRequest<T>(url, options);
}

export function formatMoney(amount: number | string | null | undefined, settings?: ShopSettings | null): string {
  const num = Number(amount ?? 0);
  const formatted = Number.isFinite(num)
    ? num.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })
    : '0.00';
  const sym = settings?.currency_symbol || '₹';
  return `${sym}${formatted}`;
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
