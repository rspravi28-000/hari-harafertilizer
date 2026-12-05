import React, { useEffect, useState } from 'react';
import { apiRequest, downloadCsv, todayISO } from '../api';
import { DownloadIcon, PrintIcon } from '../components/Icons';
import type { ShopSettings } from '../types';

interface ReportsPageProps {
  settings: ShopSettings;
}

const REPORT_TYPES = [
  { id: 'sales', label: 'Sales Report' },
  { id: 'purchases', label: 'Purchases Report' },
  { id: 'current-stock', label: 'Current Stock Valuation' },
  { id: 'low-stock', label: 'Low-Stock Report' },
  { id: 'stock-movements', label: 'Stock Movement Ledger' },
  { id: 'expenses', label: 'Expenses Report' },
  { id: 'customer-balances', label: 'Customer Balances' },
] as const;

export const ReportsPage: React.FC<ReportsPageProps> = ({ settings }) => {
  const [reportType, setReportType] = useState<string>('sales');
  const [startDate, setStartDate] = useState(() => {
    const d = new Date();
    d.setDate(1);
    return d.toISOString().slice(0, 10);
  });
  const [endDate, setEndDate] = useState(todayISO());
  const [rows, setRows] = useState<Array<Record<string, unknown>>>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const runReport = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await apiRequest<{ rows: Array<Record<string, unknown>> }>(
        `/api/reports/${reportType}?startDate=${encodeURIComponent(startDate)}&endDate=${encodeURIComponent(endDate)}`
      );
      setRows(res.rows);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to generate report.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    runReport();
  }, [reportType]);

  const columns = rows.length > 0 ? Object.keys(rows[0]) : [];
  const needsDates = ['sales', 'purchases', 'expenses', 'stock-movements'].includes(reportType);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
      <div className="section-header no-print" style={{ marginBottom: 0 }}>
        <div>
          <h2 style={{ fontSize: '1.45rem' }}>Reports &amp; CSV Export</h2>
          <div style={{ fontSize: '0.86rem', color: 'var(--text-muted)' }}>
            Print or export sales, purchases, stock levels, low-stock lists, expenses, and customer credit balances.
          </div>
        </div>
        <div className="toolbar">
          <button
            className="btn"
            type="button"
            disabled={rows.length === 0}
            onClick={() => downloadCsv(`${reportType}-${todayISO()}.csv`, rows)}
          >
            <DownloadIcon /> Export CSV
          </button>
          <button className="btn btn-primary" type="button" onClick={() => window.print()}>
            <PrintIcon /> Print Report
          </button>
        </div>
      </div>

      <div className="holo-panel no-print">
        <div className="toolbar" style={{ marginBottom: '12px' }}>
          {REPORT_TYPES.map((rt) => (
            <button
              key={rt.id}
              type="button"
              className={`btn btn-sm ${reportType === rt.id ? 'btn-primary' : ''}`}
              onClick={() => setReportType(rt.id)}
            >
              {rt.label}
            </button>
          ))}
        </div>

        {needsDates && (
          <div className="toolbar">
            <label className="field" style={{ maxWidth: '180px' }}>
              From Date
              <input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
            </label>
            <label className="field" style={{ maxWidth: '180px' }}>
              To Date
              <input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} />
            </label>
            <button className="btn btn-sm btn-primary" type="button" onClick={runReport} style={{ alignSelf: 'flex-end' }}>
              Apply Date Range
            </button>
          </div>
        )}
      </div>

      {error && <div className="alert-error">{error}</div>}

      <div className="holo-panel">
        <div className="section-header">
          <div>
            <h3 style={{ fontSize: '1.1rem' }}>
              {settings.shop_name} — {REPORT_TYPES.find((r) => r.id === reportType)?.label}
            </h3>
            <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
              Generated {todayISO()} • Currency: {settings.currency_symbol} ({settings.currency_code}) • {rows.length} row(s)
            </div>
          </div>
        </div>

        {loading ? (
          <p style={{ color: 'var(--text-muted)' }}>Loading report...</p>
        ) : rows.length === 0 ? (
          <p style={{ color: 'var(--text-muted)' }}>No records found for this report criteria.</p>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  {columns.map((col) => (
                    <th key={col}>{col.replace(/_/g, ' ')}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((row, idx) => (
                  <tr key={idx}>
                    {columns.map((col) => (
                      <td key={col} className={typeof row[col] === 'number' ? 'num' : ''}>
                        {row[col] === null || row[col] === undefined || row[col] === '' ? '—' : String(row[col])}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};

