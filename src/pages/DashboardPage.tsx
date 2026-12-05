import React, { useEffect, useMemo, useState } from 'react';
import { apiRequest, formatMoney, todayISO } from '../api';
import { RackProductItem, Shop3DViewer } from '../components/Shop3DViewer';
import type { DashboardAreaBatch, DashboardAreaSummary, NavSection, ShopSettings, User } from '../types';

interface DashboardProductRow {
  id: number;
  name: string;
  sku: string;
  npk_grade: string;
  unit: string;
  stock_qty: number;
  reorder_level: number;
  last_area_id: number | null;
}

interface DashboardData {
  today: string;
  todaySales: {
    count: number;
    total_amount: number;
    paid_amount: number;
    credit_due: number;
  };
  todayExpenses: number;
  lowStock: Array<{
    id: number;
    name: string;
    sku: string;
    npk_grade: string;
    stock_qty: number;
    reorder_level: number;
    unit: string;
  }>;
  expiringBatches: Array<{
    id: number;
    batch_number: string;
    remaining_qty: number;
    expiry_date: string;
    product_name: string;
    unit: string;
  }>;
  recentPurchases: Array<{
    id: number;
    invoice_no: string;
    purchase_date: string;
    total_amount: number;
    supplier_name: string | null;
    created_by: string;
  }>;
  unpaidCustomers: Array<{
    id: number;
    name: string;
    phone: string;
    balance_due: number;
    open_invoices: number;
  }>;
  recentSales: Array<{
    id: number;
    receipt_no: string;
    sale_date: string;
    total_amount: number;
    paid_amount: number;
    balance_due: number;
    payment_method: string;
    customer_name: string;
  }>;
  inventoryStats: {
    active_products: number;
    total_units: number;
    stock_cost_value: number;
    stock_retail_value: number;
  };
  recentMovements: Array<{
    id: number;
    movement_type: string;
    qty_delta: number;
    quantity_after: number;
    reason: string;
    created_by: string;
    product_name: string;
    unit: string;
    batch_number: string | null;
  }>;
  areas: DashboardAreaSummary[];
  areaBatches: DashboardAreaBatch[];
  allProducts?: DashboardProductRow[];
}

interface DashboardPageProps {
  settings: ShopSettings;
  user: User;
  reducedMotion?: boolean;
  theme?: 'dark' | 'light';
  initialAreaId?: number;
  onNavigate: (section: NavSection) => void;
}

export const DashboardPage: React.FC<DashboardPageProps> = ({
  settings,
  reducedMotion = false,
  theme = 'dark',
  initialAreaId,
  onNavigate,
}) => {
  const [data, setData] = useState<DashboardData | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [selectedAreaId, setSelectedAreaId] = useState<number | null>(initialAreaId ?? null);
  const [selectedProductId, setSelectedProductId] = useState<number | null>(null);
  const [search, setSearch] = useState('');
  const [showDetailedTables, setShowDetailedTables] = useState(false);

  useEffect(() => {
    if (initialAreaId) {
      setSelectedAreaId(initialAreaId);
    }
  }, [initialAreaId]);

  // Rename area modal
  const [renamingArea, setRenamingArea] = useState<DashboardAreaSummary | null>(null);
  const [renameValue, setRenameValue] = useState('');
  const [renameDesc, setRenameDesc] = useState('');

  const loadDashboard = async () => {
    try {
      const res = await apiRequest<DashboardData>('/api/dashboard');
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load dashboard');
    }
  };

  useEffect(() => {
    loadDashboard();
  }, []);

  // Build visual rack items (one rack per product, showing Empty / Low / Medium / Full clearly!)
  const racks = useMemo<RackProductItem[]>(() => {
    if (!data) return [];
    const productsList = data.allProducts || [];
    const areaMap = new Map(data.areas.map((a) => [a.id, a]));

    return productsList.map((prod) => {
      const prodBatches = data.areaBatches.filter((b) => b.product_id === prod.id);
      const primaryAreaId = prodBatches[0]?.area_id ?? prod.last_area_id ?? data.areas[2]?.id ?? null;
      const areaObj = primaryAreaId ? areaMap.get(primaryAreaId) : undefined;

      const qty = Math.max(0, Number(prod.stock_qty) || 0);
      const reorder = Math.max(1, Number(prod.reorder_level) || 10);
      const fullCapacity = Math.max(reorder * 2.5, 25);
      const fillRatio = qty <= 0 ? 0 : Math.min(1, qty / fullCapacity);

      const status: RackProductItem['status'] =
        qty <= 0 ? 'empty' : qty <= reorder ? 'low' : fillRatio < 0.55 ? 'medium' : 'full';

      return {
        productId: prod.id,
        name: prod.name,
        sku: prod.sku,
        npkGrade: prod.npk_grade,
        unit: prod.unit,
        totalQty: qty,
        reorderLevel: reorder,
        areaId: areaObj?.id ?? null,
        areaName: areaObj?.name ?? 'Warehouse',
        areaCode: areaObj?.code ?? 'warehouse',
        isSample: prod.name.includes('[SAMPLE]'),
        batches: prodBatches,
        status,
        fillRatio,
      };
    });
  }, [data]);

  const visibleRacks = useMemo(() => {
    const q = search.trim().toLowerCase();
    return racks.filter((r) => {
      if (selectedAreaId !== null && r.areaId !== selectedAreaId) return false;
      if (!q) return true;
      return (
        r.name.toLowerCase().includes(q) ||
        r.sku.toLowerCase().includes(q) ||
        r.npkGrade.toLowerCase().includes(q) ||
        r.areaName.toLowerCase().includes(q)
      );
    });
  }, [racks, selectedAreaId, search]);

  const selectedRack = useMemo(
    () => racks.find((r) => r.productId === selectedProductId) || visibleRacks[0] || racks[0] || null,
    [racks, visibleRacks, selectedProductId]
  );

  const handleMoveBatch = async (batchId: number, targetAreaId: number) => {
    setError('');
    setNotice('');
    try {
      const res = await apiRequest<{ area: { name: string } }>(`/api/batches/${batchId}/area`, {
        method: 'PUT',
        body: JSON.stringify({ area_id: targetAreaId }),
      });
      setNotice(`Moved batch to "${res.area.name}".`);
      await loadDashboard();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to move batch.');
    }
  };

  const handleSaveRename = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!renamingArea) return;
    setError('');
    setNotice('');
    try {
      await apiRequest(`/api/areas/${renamingArea.id}`, {
        method: 'PUT',
        body: JSON.stringify({ name: renameValue, description: renameDesc }),
      });
      setNotice(`Renamed area to "${renameValue}".`);
      setRenamingArea(null);
      await loadDashboard();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to rename area.');
    }
  };

  if (error && !data) return <div className="alert-error">{error}</div>;
  if (!data) return <div className="holo-panel">Loading 3D shop &amp; racks...</div>;

  const totalUnpaid = data.unpaidCustomers.reduce((s, c) => s + Number(c.balance_due), 0);
  const emptyOrLowCount = racks.filter((r) => r.status === 'empty' || r.status === 'low').length;
  const today = todayISO();

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      {/* Clean Top Action Menu: Big Simple Add Stock & Sell + 3 Quick Numbers */}
      <div
        className="holo-panel"
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '14px',
          padding: '14px 18px',
        }}
      >
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', alignItems: 'center' }}>
          <button
            className="btn btn-primary"
            type="button"
            onClick={() => onNavigate('purchases')}
            style={{ minHeight: '46px', padding: '10px 22px', fontSize: '1rem' }}
          >
            + Add Stock
          </button>
          <button
            className="btn btn-primary"
            type="button"
            onClick={() => onNavigate('sales')}
            style={{
              minHeight: '46px',
              padding: '10px 24px',
              fontSize: '1rem',
              background: 'linear-gradient(135deg, #22d3ee, #84cc16)',
            }}
          >
            Sell
          </button>
          <button className="btn" type="button" onClick={() => onNavigate('reports')} style={{ minHeight: '46px' }}>
            Reports
          </button>
        </div>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', alignItems: 'center' }}>
          <div className="pill pill-lime" style={{ padding: '7px 12px', fontSize: '0.86rem' }}>
            Today Sales: <strong className="mono">{formatMoney(data.todaySales.total_amount, settings)}</strong>
          </div>
          <div className="pill pill-cyan" style={{ padding: '7px 12px', fontSize: '0.86rem' }}>
            Available Stock: <strong className="mono">{Number(data.inventoryStats.total_units)} units</strong>
          </div>
          <div
            className={`pill ${emptyOrLowCount > 0 ? 'pill-rose' : 'pill-lime'}`}
            style={{ padding: '7px 12px', fontSize: '0.86rem' }}
          >
            Low / Empty Racks: <strong className="mono">{emptyOrLowCount}</strong>
          </div>
          {totalUnpaid > 0 && (
            <button
              type="button"
              className="pill pill-amber"
              style={{ padding: '7px 12px', fontSize: '0.86rem', cursor: 'pointer' }}
              onClick={() => onNavigate('customers')}
            >
              Credit Due: <strong className="mono">{formatMoney(totalUnpaid, settings)}</strong>
            </button>
          )}
        </div>
      </div>

      {error && <div className="alert-error">{error}</div>}
      {notice && <div className="alert-success">{notice}</div>}

      {/* Moving 3D Shop & Visual Inventory Racks */}
      <Shop3DViewer
        settings={settings}
        areas={data.areas}
        racks={racks}
        selectedProductId={selectedRack?.productId ?? null}
        selectedAreaId={selectedAreaId}
        onSelectProduct={(pid) => setSelectedProductId(pid)}
        onSelectArea={(aid) => setSelectedAreaId(aid)}
        onNavigate={onNavigate}
        reducedMotion={reducedMotion}
        theme={theme}
      />

      {/* Visual Rack Status Menu (Empty / Low / Half / Full — Easy to read at a glance!) */}
      <div className="holo-panel" style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
        <div className="section-header" style={{ marginBottom: 0 }}>
          <div>
            <h3 style={{ fontSize: '1.12rem' }}>Visual Shelf &amp; Rack Status</h3>
            <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
              Tap any rack card to highlight it in 3D and see its exact bags, lot numbers, and expiry dates.
            </div>
          </div>

          <div className="toolbar">
            <input
              type="search"
              placeholder="Find product or rack..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              style={{ maxWidth: '230px' }}
            />
            {selectedAreaId !== null && (
              <button
                className="btn btn-sm"
                type="button"
                onClick={() => {
                  const area = data.areas.find((a) => a.id === selectedAreaId);
                  if (area) {
                    setRenamingArea(area);
                    setRenameValue(area.name);
                    setRenameDesc(area.description);
                  }
                }}
              >
                Rename Selected Area
              </button>
            )}
          </div>
        </div>

        {/* Visual Rack Cards Grid */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fill, minmax(225px, 1fr))',
            gap: '12px',
          }}
        >
          {visibleRacks.map((r) => {
            const isSel = selectedRack?.productId === r.productId;
            const badgeClass =
              r.status === 'empty'
                ? 'pill-rose'
                : r.status === 'low'
                ? 'pill-amber'
                : r.status === 'medium'
                ? 'pill-cyan'
                : 'pill-lime';
            const fillColor =
              r.status === 'empty'
                ? '#fb7185'
                : r.status === 'low'
                ? '#fbbf24'
                : r.status === 'medium'
                ? '#22d3ee'
                : '#a3e635';
            const filledBars = r.totalQty <= 0 ? 0 : Math.max(1, Math.min(4, Math.ceil(r.fillRatio * 4)));

            return (
              <button
                key={r.productId}
                type="button"
                onClick={() => setSelectedProductId(r.productId)}
                style={{
                  textAlign: 'left',
                  padding: '13px',
                  borderRadius: '12px',
                  border: isSel ? `2px solid ${fillColor}` : '1px solid var(--border-holo)',
                  background: isSel ? 'var(--bg-elevated)' : 'var(--bg-subcard)',
                  color: 'var(--text-main)',
                  cursor: 'pointer',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '8px',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '6px' }}>
                  <span style={{ fontSize: '0.74rem', color: 'var(--cyan)' }}>{r.areaName}</span>
                  <span className={`pill ${badgeClass}`}>{r.status.toUpperCase()}</span>
                </div>

                <div style={{ fontWeight: 700, fontSize: '0.95rem' }}>{r.name}</div>

                {/* Visual 4-Shelf Fill Bar (looks like rack shelves filling up!) */}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '5px' }} aria-hidden="true">
                  {[0, 1, 2, 3].map((idx) => (
                    <div
                      key={idx}
                      style={{
                        height: '12px',
                        borderRadius: '4px',
                        background: idx < filledBars ? fillColor : 'rgba(148, 184, 180, 0.14)',
                        border: idx < filledBars ? 'none' : '1px dashed rgba(148,184,180,0.35)',
                        boxShadow: idx < filledBars ? `0 0 8px ${fillColor}55` : 'none',
                      }}
                    />
                  ))}
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '2px' }}>
                  <span className="mono" style={{ fontSize: '1.05rem', fontWeight: 700, color: fillColor }}>
                    {r.totalQty} {r.unit}
                  </span>
                  <span style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                    {r.batches.length} batch(es)
                  </span>
                </div>
              </button>
            );
          })}
        </div>

        {/* Selected Rack Quick Details & Actions */}
        {selectedRack && (
          <div
            style={{
              marginTop: '4px',
              padding: '14px',
              borderRadius: '12px',
              border: '1px solid var(--border-holo)',
              background: 'var(--bg-subcard)',
              display: 'flex',
              flexDirection: 'column',
              gap: '10px',
            }}
          >
            <div className="section-header" style={{ marginBottom: 0 }}>
              <div>
                <strong>{selectedRack.name}</strong>{' '}
                {selectedRack.isSample && <span className="pill pill-amber">SAMPLE</span>}
                <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                  Rack Status: <strong>{selectedRack.status.toUpperCase()}</strong> ({selectedRack.totalQty} {selectedRack.unit} available • Reorder alert at {selectedRack.reorderLevel} {selectedRack.unit})
                </div>
              </div>
              <div className="toolbar">
                <button className="btn btn-sm" type="button" onClick={() => onNavigate('purchases')}>
                  + Add Stock
                </button>
                <button className="btn btn-sm btn-primary" type="button" onClick={() => onNavigate('sales')}>
                  Sell This
                </button>
              </div>
            </div>

            {selectedRack.batches.length === 0 ? (
              <div style={{ fontSize: '0.86rem', color: 'var(--rose)' }}>
                This rack is currently EMPTY (0 stock). Tap <strong>+ Add Stock</strong> to receive a new batch.
              </div>
            ) : (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Lot / Batch #</th>
                      <th>Manufacturer</th>
                      <th>Mfg Date</th>
                      <th>Expiry Date</th>
                      <th className="num">Remaining</th>
                      <th>Rack Area</th>
                    </tr>
                  </thead>
                  <tbody>
                    {selectedRack.batches.map((b) => {
                      const isExpired = b.expiry_date && b.expiry_date < today;
                      return (
                        <tr key={b.id}>
                          <td className="mono">{b.batch_number || <span className="pill pill-amber">Not entered</span>}</td>
                          <td>{b.manufacturer || <span className="pill pill-amber">Not entered</span>}</td>
                          <td>{b.mfg_date || <span className="pill pill-amber">Not entered</span>}</td>
                          <td>
                            {b.expiry_date ? (
                              <span className={`pill ${isExpired ? 'pill-rose' : 'pill-cyan'}`}>
                                {b.expiry_date} {isExpired ? '(Expired)' : ''}
                              </span>
                            ) : (
                              <span className="pill pill-amber">Not entered</span>
                            )}
                          </td>
                          <td className="num">
                            <strong>
                              {b.remaining_qty} {b.unit}
                            </strong>
                          </td>
                          <td>
                            <select
                              aria-label={`Move batch ${b.batch_number || b.id}`}
                              value={b.area_id ? String(b.area_id) : ''}
                              onChange={(e) => {
                                if (e.target.value) handleMoveBatch(b.id, Number(e.target.value));
                              }}
                              style={{ minWidth: '130px', padding: '4px 8px', minHeight: '34px', fontSize: '0.8rem' }}
                            >
                              {data.areas.map((a) => (
                                <option key={a.id} value={a.id}>
                                  {a.name}
                                </option>
                              ))}
                            </select>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Collapsible Detailed Summary Tables (kept clean and out of the way until opened) */}
      <div style={{ display: 'flex', justifyContent: 'center' }}>
        <button
          className="btn btn-sm"
          type="button"
          onClick={() => setShowDetailedTables((v) => !v)}
        >
          {showDetailedTables ? 'Hide Detailed Activity Tables' : 'Show Detailed Activity Tables (Sales, Arrivals & Movements)'}
        </button>
      </div>

      {showDetailedTables && (
        <div className="split-grid">
          <div className="holo-panel">
            <div className="section-header">
              <h3 style={{ fontSize: '1.04rem' }}>Recent Arrivals / Purchases</h3>
              <button className="btn btn-sm" type="button" onClick={() => onNavigate('purchases')}>
                View All
              </button>
            </div>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Invoice</th>
                    <th>Supplier</th>
                    <th>Date</th>
                    <th className="num">Total</th>
                  </tr>
                </thead>
                <tbody>
                  {data.recentPurchases.map((pu) => (
                    <tr key={pu.id}>
                      <td className="mono">{pu.invoice_no}</td>
                      <td>{pu.supplier_name || 'Direct'}</td>
                      <td>{pu.purchase_date}</td>
                      <td className="num">{formatMoney(pu.total_amount, settings)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="holo-panel">
            <div className="section-header">
              <h3 style={{ fontSize: '1.04rem' }}>Recent Stock Movements</h3>
              <button className="btn btn-sm" type="button" onClick={() => onNavigate('reports')}>
                Full Ledger
              </button>
            </div>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Product</th>
                    <th>Type</th>
                    <th className="num">Change</th>
                    <th className="num">After</th>
                  </tr>
                </thead>
                <tbody>
                  {data.recentMovements.map((m) => (
                    <tr key={m.id}>
                      <td>{m.product_name}</td>
                      <td>
                        <span className="pill pill-cyan">{m.movement_type}</span>
                      </td>
                      <td className="num">
                        {m.qty_delta > 0 ? `+${m.qty_delta}` : m.qty_delta} {m.unit}
                      </td>
                      <td className="num">
                        {m.quantity_after} {m.unit}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Rename Area Modal */}
      {renamingArea && (
        <div className="modal-backdrop" role="dialog" aria-modal="true">
          <div className="modal-card">
            <div className="section-header">
              <h3>Rename Shop Area</h3>
              <button className="btn btn-sm" type="button" onClick={() => setRenamingArea(null)}>
                Close
              </button>
            </div>
            <form onSubmit={handleSaveRename} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              <label className="field">
                Area Name *
                <input required value={renameValue} onChange={(e) => setRenameValue(e.target.value)} />
              </label>
              <label className="field">
                Description
                <input value={renameDesc} onChange={(e) => setRenameDesc(e.target.value)} />
              </label>
              <div className="toolbar" style={{ justifyContent: 'flex-end' }}>
                <button className="btn" type="button" onClick={() => setRenamingArea(null)}>
                  Cancel
                </button>
                <button className="btn btn-primary" type="submit">
                  Save Area Name
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
