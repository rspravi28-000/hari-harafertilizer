import React, { useEffect, useMemo, useRef, useState } from 'react';
import { apiRequest, formatMoney, todayISO } from '../api';
import { DownloadIcon, PrintIcon } from '../components/Icons';
import { downloadReceiptPdf } from '../pdfReceipt';
import type {
  Batch,
  Customer,
  Product,
  Sale,
  SaleItem,
  ShopSettings,
  User,
  WhatsAppDelivery,
  WhatsAppStatusInfo,
} from '../types';

interface SalesPageProps {
  settings: ShopSettings;
  user: User;
  whatsappStatus: WhatsAppStatusInfo | null;
  initialReceiptId?: number;
  jumpStamp?: number;
}

interface CartLine {
  product: Product;
  batch_id: string; // '' means FEFO Auto-Split across earliest-expiring batches
  quantity: string;
  unit_price: string;
}

export const SalesPage: React.FC<SalesPageProps> = ({
  settings,
  user,
  whatsappStatus,
  initialReceiptId,
  jumpStamp,
}) => {
  const [tab, setTab] = useState<'pos' | 'history'>('pos');
  const [products, setProducts] = useState<Product[]>([]);
  const [batches, setBatches] = useState<Batch[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [sales, setSales] = useState<Sale[]>([]);

  const [search, setSearch] = useState('');
  const [cart, setCart] = useState<CartLine[]>([]);
  const [customerId, setCustomerId] = useState('');
  const [saleDate, setSaleDate] = useState(todayISO());
  const [paymentMethod, setPaymentMethod] = useState(settings.payment_methods[0] || 'Cash');
  const [discount, setDiscount] = useState('0');
  const [paidAmount, setPaidAmount] = useState('');
  const [notes, setNotes] = useState('');
  const [allowNegativeOverride, setAllowNegativeOverride] = useState(false);

  const [sendWhatsAppOnSale, setSendWhatsAppOnSale] = useState(false);
  const [whatsAppPhone, setWhatsAppPhone] = useState('');

  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // Receipt modal + WhatsApp resend state
  const [receiptData, setReceiptData] = useState<{
    sale: Sale;
    items: SaleItem[];
    deliveries: WhatsAppDelivery[];
  } | null>(null);
  const [modalPhone, setModalPhone] = useState('');
  const [sendingWa, setSendingWa] = useState(false);

  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const loadAll = async () => {
    try {
      const [pRes, bRes, cRes, sRes] = await Promise.all([
        apiRequest<{ products: Product[] }>('/api/products'),
        apiRequest<{ batches: Batch[] }>('/api/batches?available=1'),
        apiRequest<{ customers: Customer[] }>('/api/customers'),
        apiRequest<{ sales: Sale[] }>('/api/sales'),
      ]);
      setProducts(pRes.products.filter((p) => p.active));
      setBatches(bRes.batches);
      setCustomers(cRes.customers.filter((c) => c.active));
      setSales(sRes.sales);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load sales data.');
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  useEffect(() => {
    if (initialReceiptId) {
      setTab('history');
      openReceipt(initialReceiptId);
    }
  }, [initialReceiptId, jumpStamp]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (
        e.key === '/' &&
        tab === 'pos' &&
        document.activeElement?.tagName !== 'INPUT' &&
        document.activeElement?.tagName !== 'SELECT' &&
        document.activeElement?.tagName !== 'TEXTAREA'
      ) {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [tab]);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return products;
    return products.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        p.npk_grade.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q)
    );
  }, [products, search]);

  const addToCart = (prod: Product) => {
    const prodBatches = batches.filter((b) => b.product_id === prod.id && b.remaining_qty > 0);
    // Suggest earliest-expiring batch first; if user increases qty above that batch, UI offers FEFO Auto-Split
    const defaultBatchId = prodBatches[0] ? String(prodBatches[0].id) : '';
    const existingIdx = cart.findIndex(
      (line) => line.product.id === prod.id && line.batch_id === defaultBatchId
    );
    if (existingIdx >= 0) {
      const next = [...cart];
      const nextQty = (Number(next[existingIdx].quantity) || 0) + 1;
      const chosenBatch = prodBatches.find((b) => String(b.id) === next[existingIdx].batch_id);
      // If adding more exceeds single batch and more batches exist, automatically switch to FEFO Auto-Split
      if (chosenBatch && nextQty > chosenBatch.remaining_qty && prodBatches.length > 1) {
        next[existingIdx] = { ...next[existingIdx], batch_id: '', quantity: String(nextQty) };
      } else {
        next[existingIdx] = { ...next[existingIdx], quantity: String(nextQty) };
      }
      setCart(next);
    } else {
      setCart([
        ...cart,
        {
          product: prod,
          batch_id: defaultBatchId,
          quantity: '1',
          unit_price: String(prod.selling_price),
        },
      ]);
    }
  };

  const summary = useMemo(() => {
    let subtotal = 0;
    let taxTotal = 0;

    for (const line of cart) {
      const qty = Number(line.quantity) || 0;
      const price = Number(line.unit_price) || 0;
      const gross = qty * price;
      let rate = 0;
      if (settings.tax_mode === 'exclusive' || settings.tax_mode === 'inclusive') {
        if (line.product.tax_setting === 'default') rate = Number(settings.default_tax_rate) || 0;
        else if (line.product.tax_setting === 'custom') rate = Number(line.product.custom_tax_rate) || 0;
      }
      if (rate > 0) {
        if (settings.tax_mode === 'exclusive') {
          const lineTax = (gross * rate) / 100;
          subtotal += gross;
          taxTotal += lineTax;
        } else {
          const lineTax = gross - gross / (1 + rate / 100);
          subtotal += gross - lineTax;
          taxTotal += lineTax;
        }
      } else {
        subtotal += gross;
      }
    }

    const disc = Math.max(0, Number(discount) || 0);
    const total = Math.max(0, subtotal + taxTotal - disc);
    return {
      subtotal: Math.round(subtotal * 100) / 100,
      taxTotal: Math.round(taxTotal * 100) / 100,
      discount: Math.round(disc * 100) / 100,
      total: Math.round(total * 100) / 100,
    };
  }, [cart, discount, settings]);

  const effectivePaid = useMemo(() => {
    if (paidAmount !== '') return Number(paidAmount) || 0;
    if (paymentMethod.toLowerCase().includes('credit')) return 0;
    return summary.total;
  }, [paidAmount, paymentMethod, summary.total]);

  const balanceDue = Math.max(0, Math.round((summary.total - effectivePaid) * 100) / 100);

  const openReceipt = async (saleId: number) => {
    try {
      const res = await apiRequest<{ sale: Sale; items: SaleItem[]; deliveries: WhatsAppDelivery[] }>(
        `/api/sales/${saleId}`
      );
      setReceiptData(res);
      setModalPhone(res.deliveries[0]?.recipient_phone || res.sale.customer_phone || '');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load receipt.');
    }
  };

  const sendWhatsAppFromModal = async (saleId: number, phone: string, retryId?: number) => {
    setSendingWa(true);
    setError('');
    setNotice('');
    try {
      const endpoint = retryId
        ? `/api/whatsapp-deliveries/${retryId}/retry`
        : `/api/sales/${saleId}/whatsapp`;
      const res = await apiRequest<{ delivery: WhatsAppDelivery; needsSetup: boolean }>(endpoint, {
        method: 'POST',
        body: JSON.stringify({ phone }),
      });

      if (res.delivery.status === 'successful') {
        setNotice(`WhatsApp receipt accepted by Meta Cloud API (ID: ${res.delivery.provider_message_id}).`);
      } else if (res.needsSetup) {
        setError('WhatsApp delivery needs server setup (WHATSAPP_ACCESS_TOKEN & WHATSAPP_PHONE_NUMBER_ID). Receipt remains safely saved.');
      } else {
        setError(`WhatsApp send failed: ${res.delivery.error_message}`);
      }
      await openReceipt(saleId);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'WhatsApp send request failed.');
    } finally {
      setSendingWa(false);
    }
  };

  const deleteSale = async (s: Sale) => {
    if (!window.confirm(`Delete demo receipt "${s.receipt_no}" and restore sold stock?`)) return;
    setError('');
    setNotice('');
    try {
      await apiRequest(`/api/sales/${s.id}`, { method: 'DELETE' });
      setNotice(`Deleted receipt "${s.receipt_no}" and restored inventory.`);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete receipt.');
    }
  };

  const completeSale = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    if (cart.length === 0) {
      setError('Add at least one item to the cart.');
      return;
    }
    if (sendWhatsAppOnSale && !whatsAppPhone.trim()) {
      setError('Enter the customer phone number (with country code) to send via WhatsApp.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await apiRequest<{ sale: Sale }>('/api/sales', {
        method: 'POST',
        body: JSON.stringify({
          customer_id: customerId ? Number(customerId) : null,
          sale_date: saleDate,
          discount_amount: Number(discount) || 0,
          payment_method: paymentMethod,
          paid_amount: effectivePaid,
          allow_negative_override: allowNegativeOverride,
          notes,
          items: cart.map((line) => ({
            product_id: line.product.id,
            batch_id: line.batch_id ? Number(line.batch_id) : null,
            quantity: Number(line.quantity),
            unit_price: Number(line.unit_price),
          })),
        }),
      });

      const completedSaleId = res.sale.id;
      let waNotice = '';

      if (sendWhatsAppOnSale && whatsAppPhone.trim()) {
        try {
          const waRes = await apiRequest<{ delivery: WhatsAppDelivery; needsSetup: boolean }>(
            `/api/sales/${completedSaleId}/whatsapp`,
            {
              method: 'POST',
              body: JSON.stringify({ phone: whatsAppPhone.trim() }),
            }
          );
          if (waRes.delivery.status === 'successful') {
            waNotice = ` WhatsApp confirmed (${waRes.delivery.provider_message_id}).`;
          } else if (waRes.needsSetup) {
            waNotice = ' WhatsApp needs server setup — receipt saved locally.';
          } else {
            waNotice = ` WhatsApp failed (${waRes.delivery.error_message}) — you can retry from the receipt.`;
          }
        } catch (waErr) {
          waNotice = ` WhatsApp send error: ${waErr instanceof Error ? waErr.message : 'Unknown error'}.`;
        }
      }

      setNotice(`Completed sale ${res.sale.receipt_no}. Batch stock updated.${waNotice}`);
      setCart([]);
      setDiscount('0');
      setPaidAmount('');
      setNotes('');
      setAllowNegativeOverride(false);
      setSendWhatsAppOnSale(false);
      await loadAll();
      await openReceipt(completedSaleId);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to complete sale.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
      <div className="section-header no-print" style={{ marginBottom: 0 }}>
        <div>
          <h2 style={{ fontSize: '1.45rem' }}>Sell &amp; Digital Receipts</h2>
          <div style={{ fontSize: '0.86rem', color: 'var(--text-muted)' }}>
            Earliest-expiring batches are suggested first (FEFO). Receipts include batch details, PDF download, and WhatsApp delivery.
          </div>
        </div>
        <div className="toolbar">
          <button className={`btn ${tab === 'pos' ? 'btn-primary' : ''}`} type="button" onClick={() => setTab('pos')}>
            Sell Counter
          </button>
          <button
            className={`btn ${tab === 'history' ? 'btn-primary' : ''}`}
            type="button"
            onClick={() => setTab('history')}
          >
            Sales History ({sales.length})
          </button>
        </div>
      </div>

      {error && <div className="alert-error no-print">{error}</div>}
      {notice && <div className="alert-success no-print">{notice}</div>}

      {tab === 'pos' ? (
        <div className="pos-grid no-print">
          {/* Left: Product Search Grid */}
          <div className="holo-panel">
            <div className="section-header">
              <h3 style={{ fontSize: '1.06rem' }}>Select Fertilizer Products</h3>
              <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                Shortcut: <kbd>/</kbd>
              </span>
            </div>
            <input
              ref={searchInputRef}
              type="search"
              placeholder="Search name, SKU, NPK grade (e.g. 46-0-0)..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              style={{ marginBottom: '14px' }}
            />

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fill, minmax(210px, 1fr))',
                gap: '10px',
                maxHeight: '580px',
                overflowY: 'auto',
              }}
            >
              {filteredProducts.map((p) => {
                const prodBatches = batches.filter((b) => b.product_id === p.id);
                const firstExp = prodBatches[0]?.expiry_date;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => addToCart(p)}
                    style={{
                      textAlign: 'left',
                      padding: '13px',
                      borderRadius: '11px',
                      border: '1px solid var(--border-holo)',
                      background: 'var(--bg-subcard)',
                      color: 'var(--text-main)',
                      cursor: 'pointer',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '5px',
                      minHeight: '44px',
                    }}
                  >
                    <div style={{ fontWeight: 600, fontSize: '0.93rem' }}>{p.name}</div>
                    <div style={{ fontSize: '0.76rem', color: 'var(--cyan)' }}>
                      {p.sku} {p.npk_grade ? `• ${p.npk_grade}` : ''} • {p.package_size} {p.unit}
                    </div>
                    <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>
                      {prodBatches.length} active batch(es){firstExp ? ` • Next exp: ${firstExp}` : ''}
                    </div>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '4px' }}>
                      <span className="mono" style={{ fontWeight: 700, color: 'var(--lime)' }}>
                        {formatMoney(p.selling_price, settings)}
                      </span>
                      <span className={`pill ${p.stock_qty <= p.reorder_level ? 'pill-rose' : 'pill-cyan'}`}>
                        {p.stock_qty} {p.unit}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Right: Cart & Checkout */}
          <form className="holo-panel" onSubmit={completeSale} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
            <div className="section-header" style={{ marginBottom: 0 }}>
              <h3 style={{ fontSize: '1.06rem' }}>Current Sale Cart</h3>
              {cart.length > 0 && (
                <button className="btn btn-sm btn-danger" type="button" onClick={() => setCart([])}>
                  Clear Cart
                </button>
              )}
            </div>

            {cart.length === 0 ? (
              <div style={{ padding: '24px 12px', textAlign: 'center', color: 'var(--text-muted)', border: '1px dashed rgba(34,211,238,0.22)', borderRadius: '10px' }}>
                Tap or click a product to add it. Earliest-expiring batch is suggested automatically.
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                {cart.map((line, idx) => {
                  const prodBatches = batches.filter((b) => b.product_id === line.product.id);
                  const earliestBatchId = prodBatches[0] ? String(prodBatches[0].id) : '';
                  const chosenBatch = prodBatches.find((b) => String(b.id) === line.batch_id);
                  const qtyNum = Number(line.quantity) || 0;
                  const exceedsSingleBatch = chosenBatch && qtyNum > chosenBatch.remaining_qty;
                  const notEarliest = line.batch_id && earliestBatchId && line.batch_id !== earliestBatchId;

                  return (
                    <div
                      key={`${line.product.id}-${idx}`}
                      style={{
                        padding: '11px',
                        borderRadius: '10px',
                        border: '1px solid var(--border-holo)',
                        background: 'var(--bg-subcard)',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '8px',
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
                        <div>
                          <div style={{ fontWeight: 600, fontSize: '0.92rem' }}>{line.product.name}</div>
                          <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                            Total available: {line.product.stock_qty} {line.product.unit} across {prodBatches.length} batch(es)
                          </div>
                        </div>
                        <button
                          className="btn btn-sm btn-danger"
                          type="button"
                          onClick={() => setCart(cart.filter((_, i) => i !== idx))}
                          aria-label={`Remove ${line.product.name}`}
                        >
                          ×
                        </button>
                      </div>

                      <div className="cart-line-grid">
                        <label className="field">
                          Batch Selection (FEFO)
                          <select
                            value={line.batch_id}
                            onChange={(e) => {
                              const next = [...cart];
                              next[idx] = { ...next[idx], batch_id: e.target.value };
                              setCart(next);
                            }}
                          >
                            <option value="">Auto-Split (Earliest Expiry First)</option>
                            {prodBatches.map((b, bIdx) => (
                              <option key={b.id} value={b.id}>
                                {bIdx === 0 ? '[Suggested FEFO] ' : ''}
                                {b.batch_number || `Batch #${b.id}`} — Rem: {b.remaining_qty}
                                {b.expiry_date ? ` (Exp ${b.expiry_date})` : ' (No Exp)'}
                              </option>
                            ))}
                          </select>
                        </label>

                        <label className="field">
                          Qty ({line.product.unit})
                          <input
                            type="number"
                            step="0.01"
                            min="0.01"
                            required
                            value={line.quantity}
                            onChange={(e) => {
                              const next = [...cart];
                              next[idx] = { ...next[idx], quantity: e.target.value };
                              setCart(next);
                            }}
                          />
                        </label>

                        <label className="field">
                          Price
                          <input
                            type="number"
                            step="0.01"
                            min="0"
                            required
                            value={line.unit_price}
                            onChange={(e) => {
                              const next = [...cart];
                              next[idx] = { ...next[idx], unit_price: e.target.value };
                              setCart(next);
                            }}
                          />
                        </label>
                      </div>

                      {notEarliest && (
                        <div style={{ fontSize: '0.76rem', color: 'var(--cyan)' }}>
                          Note: An earlier-expiring batch ({prodBatches[0].batch_number || `#${prodBatches[0].id}`}) is available.
                        </div>
                      )}
                      {exceedsSingleBatch && prodBatches.length > 1 && (
                        <div style={{ fontSize: '0.76rem', color: 'var(--amber)' }}>
                          Quantity ({qtyNum}) exceeds this batch ({chosenBatch.remaining_qty}).{' '}
                          <button
                            type="button"
                            className="btn btn-sm"
                            style={{ padding: '2px 8px', fontSize: '0.74rem' }}
                            onClick={() => {
                              const next = [...cart];
                              next[idx] = { ...next[idx], batch_id: '' };
                              setCart(next);
                            }}
                          >
                            Switch to FEFO Auto-Split
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            <div className="form-grid">
              <label className="field">
                Customer {balanceDue > 0.005 ? '*' : '(optional)'}
                <select
                  value={customerId}
                  onChange={(e) => {
                    const id = e.target.value;
                    setCustomerId(id);
                    const found = customers.find((c) => String(c.id) === id);
                    if (found?.phone && !whatsAppPhone) {
                      setWhatsAppPhone(found.phone);
                    }
                  }}
                >
                  <option value="">Walk-in Customer</option>
                  {customers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name} {Number(c.outstanding_balance) > 0 ? `(Due: ${formatMoney(c.outstanding_balance, settings)})` : ''}
                    </option>
                  ))}
                </select>
              </label>

              <label className="field">
                Payment Method
                <select
                  value={paymentMethod}
                  onChange={(e) => {
                    setPaymentMethod(e.target.value);
                    if (e.target.value.toLowerCase().includes('credit')) {
                      setPaidAmount('0');
                    } else {
                      setPaidAmount('');
                    }
                  }}
                >
                  {settings.payment_methods.map((pm) => (
                    <option key={pm} value={pm}>
                      {pm}
                    </option>
                  ))}
                </select>
              </label>

              <label className="field">
                Sale Date
                <input type="date" value={saleDate} onChange={(e) => setSaleDate(e.target.value)} required />
              </label>

              <label className="field">
                Discount ({settings.currency_symbol})
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={discount}
                  onChange={(e) => setDiscount(e.target.value)}
                />
              </label>

              <label className="field">
                Amount Paid Now ({settings.currency_symbol})
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  placeholder={String(summary.total)}
                  value={paidAmount}
                  onChange={(e) => setPaidAmount(e.target.value)}
                />
              </label>

              <label className="field">
                Receipt Notes
                <input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Optional crop/delivery note" />
              </label>
            </div>

            {/* Optional WhatsApp Delivery on Sale */}
            <div
              style={{
                padding: '11px 12px',
                borderRadius: '10px',
                border: '1px solid var(--border-holo)',
                background: 'var(--bg-subcard)',
                display: 'flex',
                flexDirection: 'column',
                gap: '8px',
              }}
            >
              <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.88rem', fontWeight: 600 }}>
                <input
                  type="checkbox"
                  checked={sendWhatsAppOnSale}
                  onChange={(e) => setSendWhatsAppOnSale(e.target.checked)}
                  style={{ width: 'auto' }}
                />
                Send digital receipt via WhatsApp after completing sale
              </label>
              {sendWhatsAppOnSale && (
                <>
                  <label className="field">
                    Customer WhatsApp Number (with country code) *
                    <input
                      type="tel"
                      value={whatsAppPhone}
                      onChange={(e) => setWhatsAppPhone(e.target.value)}
                      placeholder="e.g. 919876543210"
                    />
                  </label>
                  {!whatsappStatus?.configured && (
                    <div style={{ fontSize: '0.78rem', color: 'var(--amber)' }}>
                      Demo Mode: WhatsApp receipt delivery is simulated locally in your browser without sending real messages.
                    </div>
                  )}
                </>
              )}
            </div>

            {user.role === 'owner' && (
              <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.84rem', color: 'var(--amber)' }}>
                <input
                  type="checkbox"
                  checked={allowNegativeOverride}
                  onChange={(e) => setAllowNegativeOverride(e.target.checked)}
                  style={{ width: 'auto' }}
                />
                Owner override: permit sale even if stock falls below zero
              </label>
            )}

            <div
              style={{
                padding: '12px 14px',
                borderRadius: '10px',
                background: 'var(--bg-subcard)',
                border: '1px solid var(--border-holo)',
                display: 'flex',
                flexDirection: 'column',
                gap: '5px',
                fontSize: '0.9rem',
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: 'var(--text-muted)' }}>Subtotal</span>
                <span className="mono">{formatMoney(summary.subtotal, settings)}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: 'var(--text-muted)' }}>
                  {settings.tax_label} ({settings.tax_mode === 'configure_later' ? 'CONFIGURE LATER' : settings.tax_mode})
                </span>
                <span className="mono">{formatMoney(summary.taxTotal, settings)}</span>
              </div>
              {summary.discount > 0 && (
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span style={{ color: 'var(--text-muted)' }}>Discount</span>
                  <span className="mono">-{formatMoney(summary.discount, settings)}</span>
                </div>
              )}
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  paddingTop: '6px',
                  borderTop: '1px solid rgba(34,211,238,0.16)',
                  fontSize: '1.12rem',
                  fontWeight: 700,
                }}
              >
                <span>Total</span>
                <span className="mono" style={{ color: 'var(--lime)' }}>
                  {formatMoney(summary.total, settings)}
                </span>
              </div>
              {balanceDue > 0.005 && (
                <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--amber)' }}>
                  <span>Credit Balance Due</span>
                  <span className="mono">{formatMoney(balanceDue, settings)}</span>
                </div>
              )}
            </div>

            <button className="btn btn-primary" type="submit" disabled={submitting || cart.length === 0} style={{ padding: '12px' }}>
              {submitting ? 'Completing Sale...' : 'Complete Sale & Generate Receipt'}
            </button>
          </form>
        </div>
      ) : (
        <div className="holo-panel no-print">
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Receipt #</th>
                  <th>Date</th>
                  <th>Customer</th>
                  <th>Payment</th>
                  <th className="num">Total</th>
                  <th className="num">Balance Due</th>
                  <th>WhatsApp Status</th>
                  <th>Actions</th>
                </tr>
              </thead>
              <tbody>
                {sales.map((s) => (
                  <tr key={s.id}>
                    <td className="mono" style={{ fontWeight: 600 }}>
                      {s.receipt_no}
                    </td>
                    <td>{s.sale_date}</td>
                    <td>{s.customer_name}</td>
                    <td>{s.payment_method}</td>
                    <td className="num">{formatMoney(s.total_amount, settings)}</td>
                    <td className="num">
                      {s.balance_due > 0.005 ? (
                        <span className="pill pill-amber">{formatMoney(s.balance_due, settings)}</span>
                      ) : (
                        <span className="pill pill-lime">Paid</span>
                      )}
                    </td>
                    <td>
                      {s.last_whatsapp_status === 'successful' ? (
                        <span className="pill pill-lime">Sent ({s.last_whatsapp_phone})</span>
                      ) : s.last_whatsapp_status === 'pending' ? (
                        <span className="pill pill-cyan">Pending</span>
                      ) : s.last_whatsapp_status === 'failed' ? (
                        <span className="pill pill-rose" title={s.last_whatsapp_error || ''}>
                          Failed
                        </span>
                      ) : (
                        <span style={{ color: 'var(--text-dim)', fontSize: '0.8rem' }}>Not sent</span>
                      )}
                    </td>
                    <td>
                      <div style={{ display: 'flex', gap: '6px', flexWrap: 'wrap' }}>
                        <button className="btn btn-sm" type="button" onClick={() => openReceipt(s.id)}>
                          Receipt / Resend
                        </button>
                        <button className="btn btn-sm btn-danger" type="button" onClick={() => deleteSale(s)}>
                          Delete
                        </button>
                        {s.last_whatsapp_status === 'failed' && s.last_whatsapp_id && (
                          <button
                            className="btn btn-sm btn-primary"
                            type="button"
                            onClick={() =>
                              sendWhatsAppFromModal(s.id, s.last_whatsapp_phone || s.customer_phone || '', s.last_whatsapp_id!)
                            }
                          >
                            Retry WA
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Printable / PDF / WhatsApp Receipt Modal */}
      {receiptData && (
        <div className="modal-backdrop" role="dialog" aria-modal="true">
          <div className="modal-card" style={{ maxWidth: '720px' }}>
            <div className="section-header no-print">
              <h3>Digital Receipt — {receiptData.sale.receipt_no}</h3>
              <div className="toolbar">
                <button
                  className="btn btn-sm btn-primary"
                  type="button"
                  onClick={() => downloadReceiptPdf(receiptData.sale, receiptData.items, settings)}
                >
                  <DownloadIcon /> Download PDF
                </button>
                <button className="btn btn-sm" type="button" onClick={() => window.print()}>
                  <PrintIcon /> Print
                </button>
                <button className="btn btn-sm" type="button" onClick={() => setReceiptData(null)}>
                  Close
                </button>
              </div>
            </div>

            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              <div style={{ textAlign: 'center', borderBottom: '1px dashed rgba(34,211,238,0.3)', paddingBottom: '12px' }}>
                <h2 style={{ fontSize: '1.3rem' }}>{settings.shop_name}</h2>
                <div style={{ fontSize: '0.84rem', color: 'var(--text-muted)' }}>
                  {settings.address || settings.country_region}
                </div>
                {settings.gstin && (
                  <div className="mono" style={{ fontSize: '0.78rem', color: 'var(--cyan)', marginTop: '2px' }}>
                    GSTIN: {settings.gstin}
                  </div>
                )}
                <div className="mono" style={{ fontSize: '0.88rem', marginTop: '4px' }}>
                  Receipt: {receiptData.sale.receipt_no} • Date: {receiptData.sale.sale_date}
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px', fontSize: '0.86rem' }}>
                <div>
                  <strong>Customer:</strong> {receiptData.sale.customer_name}
                  {receiptData.sale.customer_phone ? ` (${receiptData.sale.customer_phone})` : ''}
                </div>
                <div>
                  <strong>Served by:</strong> {receiptData.sale.created_by}
                </div>
              </div>

              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Product &amp; Sold Batch Traceability</th>
                      <th className="num">Qty</th>
                      <th className="num">Price</th>
                      <th className="num">Total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {receiptData.items.map((it) => (
                      <tr key={it.id}>
                        <td>
                          <div style={{ fontWeight: 600 }}>{it.product_name}</div>
                          <div style={{ fontSize: '0.76rem', color: 'var(--cyan)' }}>
                            {it.npk_grade || it.sku} • {it.package_size} {it.unit}
                          </div>
                          <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: '2px' }}>
                            Lot: {it.batch_number || 'Not entered'} • Mfr: {it.batch_manufacturer || 'Not entered'} • Mfg:{' '}
                            {it.mfg_date || 'Not entered'} • Exp: {it.expiry_date || 'Not entered'}
                          </div>
                        </td>
                        <td className="num">
                          {it.quantity} {it.unit}
                        </td>
                        <td className="num">{formatMoney(it.unit_price, settings)}</td>
                        <td className="num">{formatMoney(it.line_total, settings)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', alignItems: 'flex-end', fontSize: '0.9rem' }}>
                <div>Subtotal: {formatMoney(receiptData.sale.subtotal, settings)}</div>
                <div>
                  {settings.tax_label}: {formatMoney(receiptData.sale.tax_amount, settings)}
                </div>
                {receiptData.sale.discount_amount > 0 && (
                  <div>Discount: -{formatMoney(receiptData.sale.discount_amount, settings)}</div>
                )}
                <div style={{ fontSize: '1.1rem', fontWeight: 700 }}>
                  Total: {formatMoney(receiptData.sale.total_amount, settings)}
                </div>
                <div>
                  Paid ({receiptData.sale.payment_method}): {formatMoney(receiptData.sale.paid_amount, settings)}
                </div>
                {receiptData.sale.balance_due > 0.005 && (
                  <div style={{ fontWeight: 700, color: 'var(--amber)' }}>
                    Balance Due: {formatMoney(receiptData.sale.balance_due, settings)}
                  </div>
                )}
              </div>

              {receiptData.sale.notes && (
                <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                  <strong>Note:</strong> {receiptData.sale.notes}
                </div>
              )}

              <div
                style={{
                  textAlign: 'center',
                  fontSize: '0.8rem',
                  color: 'var(--text-muted)',
                  borderTop: '1px dashed rgba(34,211,238,0.25)',
                  paddingTop: '10px',
                }}
              >
                {settings.receipt_footer}
              </div>

              {/* WhatsApp Delivery Panel (hidden when printing) */}
              <div
                className="no-print"
                style={{
                  marginTop: '8px',
                  padding: '14px',
                  borderRadius: '12px',
                  border: '1px solid var(--border-holo)',
                  background: 'var(--bg-subcard)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '10px',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
                  <strong>WhatsApp Receipt Delivery</strong>
                  <span className={`pill ${whatsappStatus?.configured ? 'pill-lime' : 'pill-amber'}`}>
                    {whatsappStatus?.configured
                      ? `Connected (${whatsappStatus.messageMode} mode)`
                      : 'Needs Server Setup'}
                  </span>
                </div>

                {!whatsappStatus?.configured && (
                  <div style={{ fontSize: '0.8rem', color: 'var(--amber)' }}>
                    WhatsApp Business Cloud API credentials are not configured on the server yet. Your receipt is saved and downloadable as PDF. Set{' '}
                    <code>WHATSAPP_ACCESS_TOKEN</code> and <code>WHATSAPP_PHONE_NUMBER_ID</code> on the server to enable live WhatsApp sending.
                  </div>
                )}

                <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'end' }}>
                  <label className="field" style={{ flex: 1, minWidth: '210px' }}>
                    Customer Phone (with country code)
                    <input
                      type="tel"
                      value={modalPhone}
                      onChange={(e) => setModalPhone(e.target.value)}
                      placeholder="e.g. 919876543210"
                    />
                  </label>
                  <button
                    className="btn btn-primary"
                    type="button"
                    disabled={sendingWa || !modalPhone.trim()}
                    onClick={() => sendWhatsAppFromModal(receiptData.sale.id, modalPhone)}
                  >
                    {sendingWa ? 'Sending...' : 'Send / Resend via WhatsApp'}
                  </button>
                </div>

                {receiptData.deliveries.length > 0 && (
                  <div className="table-wrap">
                    <table>
                      <thead>
                        <tr>
                          <th>Phone</th>
                          <th>Status</th>
                          <th>Attempts</th>
                          <th>Details / Meta ID</th>
                          <th>Action</th>
                        </tr>
                      </thead>
                      <tbody>
                        {receiptData.deliveries.map((d) => (
                          <tr key={d.id}>
                            <td className="mono">{d.recipient_phone}</td>
                            <td>
                              <span
                                className={`pill ${
                                  d.status === 'successful'
                                    ? 'pill-lime'
                                    : d.status === 'pending'
                                    ? 'pill-cyan'
                                    : 'pill-rose'
                                }`}
                              >
                                {d.status}
                              </span>
                            </td>
                            <td className="num">{d.attempt_count}</td>
                            <td style={{ fontSize: '0.76rem' }}>
                              {d.provider_message_id ? (
                                <span className="mono">
                                  {d.provider_message_id} ({d.provider_status_detail})
                                </span>
                              ) : (
                                <span style={{ color: 'var(--rose)' }}>{d.error_message || 'Pending'}</span>
                              )}
                            </td>
                            <td>
                              {d.status === 'failed' && (
                                <button
                                  className="btn btn-sm"
                                  type="button"
                                  disabled={sendingWa}
                                  onClick={() => sendWhatsAppFromModal(receiptData.sale.id, modalPhone || d.recipient_phone, d.id)}
                                >
                                  Retry
                                </button>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
