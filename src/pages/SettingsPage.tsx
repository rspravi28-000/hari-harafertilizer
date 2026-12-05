import React, { useEffect, useState } from 'react';
import { apiRequest } from '../api';
import type { AuditLog, ShopArea, ShopSettings, User, WhatsAppStatusInfo } from '../types';

interface SettingsPageProps {
  settings: ShopSettings;
  user: User;
  whatsappStatus: WhatsAppStatusInfo | null;
  onSettingsUpdated: (next: ShopSettings) => void;
}

export const SettingsPage: React.FC<SettingsPageProps> = ({ settings, user, whatsappStatus, onSettingsUpdated }) => {
  const [form, setForm] = useState({
    shop_name: settings.shop_name,
    country_region: settings.country_region,
    address: settings.address || '',
    gstin: settings.gstin || '',
    plus_code: settings.plus_code || '',
    latitude: String(settings.latitude ?? 17.763477),
    longitude: String(settings.longitude ?? 77.713225),
    currency_code: settings.currency_code,
    currency_symbol: settings.currency_symbol,
    tax_mode: settings.tax_mode,
    tax_label: settings.tax_label,
    default_tax_rate: String(settings.default_tax_rate),
    units_text: settings.units.join(', '),
    payment_methods_text: settings.payment_methods.join(', '),
    expense_categories_text: settings.expense_categories.join(', '),
    receipt_footer: settings.receipt_footer,
  });

  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [areas, setAreas] = useState<ShopArea[]>([]);
  const [areaDrafts, setAreaDrafts] = useState<Record<number, { name: string; description: string }>>({});

  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const loadOwnerData = async () => {
    try {
      const [aRes, areaRes] = await Promise.all([
        apiRequest<{ logs: AuditLog[] }>('/api/audit-logs'),
        apiRequest<{ areas: ShopArea[] }>('/api/areas'),
      ]);
      setAuditLogs(aRes.logs);
      setAreas(areaRes.areas);
      const drafts: Record<number, { name: string; description: string }> = {};
      for (const a of areaRes.areas) {
        drafts[a.id] = { name: a.name, description: a.description };
      }
      setAreaDrafts(drafts);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load settings data.');
    }
  };

  const saveArea = async (areaId: number) => {
    const draft = areaDrafts[areaId];
    if (!draft) return;
    setError('');
    setNotice('');
    try {
      await apiRequest(`/api/areas/${areaId}`, {
        method: 'PUT',
        body: JSON.stringify(draft),
      });
      setNotice(`Renamed shop area to "${draft.name}".`);
      await loadOwnerData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update shop area.');
    }
  };

  useEffect(() => {
    loadOwnerData();
  }, []);

  const saveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');
    try {
      const splitList = (s: string) =>
        s
          .split(',')
          .map((x) => x.trim())
          .filter(Boolean);

      const res = await apiRequest<{ settings: ShopSettings }>('/api/settings', {
        method: 'PUT',
        body: JSON.stringify({
          shop_name: form.shop_name,
          country_region: form.country_region,
          address: form.address,
          gstin: form.gstin,
          plus_code: form.plus_code,
          latitude: Number(form.latitude),
          longitude: Number(form.longitude),
          currency_code: form.currency_code,
          currency_symbol: form.currency_symbol,
          tax_mode: form.tax_mode,
          tax_label: form.tax_label,
          default_tax_rate: Number(form.default_tax_rate) || 0,
          units: splitList(form.units_text),
          payment_methods: splitList(form.payment_methods_text),
          expense_categories: splitList(form.expense_categories_text),
          receipt_footer: form.receipt_footer,
          setup_completed: true,
        }),
      });
      onSettingsUpdated(res.settings);
      setNotice('Shop settings saved to database.');
      await loadOwnerData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update settings.');
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      <div>
        <h2 style={{ fontSize: '1.45rem' }}>Shop Settings, WhatsApp &amp; Change History</h2>
        <div style={{ fontSize: '0.86rem', color: 'var(--text-muted)' }}>
          Configure shop identity, currency, tax behavior, units, payment methods, and WhatsApp integration.
        </div>
      </div>

      {error && <div className="alert-error">{error}</div>}
      {notice && <div className="alert-success">{notice}</div>}

      {user.role === 'owner' ? (
        <>
          <form className="holo-panel" onSubmit={saveSettings} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
            <h3 style={{ fontSize: '1.08rem' }}>Shop Profile, Currency &amp; Tax Rules</h3>
            <div className="form-grid">
              <label className="field">
                Shop Name
                <input
                  required
                  value={form.shop_name}
                  onChange={(e) => setForm({ ...form, shop_name: e.target.value })}
                  placeholder="[SHOP NAME]"
                />
              </label>
              <label className="field">
                Country / Region
                <input
                  required
                  value={form.country_region}
                  onChange={(e) => setForm({ ...form, country_region: e.target.value })}
                  placeholder="Jharasangam, Sangareddy, Telangana, India"
                />
              </label>
              <label className="field">
                GSTIN / Tax Registration (optional)
                <input
                  value={form.gstin}
                  onChange={(e) => setForm({ ...form, gstin: e.target.value })}
                  placeholder="e.g. 36JHAPS7130H1Z4"
                />
              </label>
              <label className="field">
                Latitude (for 3D Shop Pin &amp; Maps)
                <input
                  type="number"
                  step="0.000001"
                  required
                  value={form.latitude}
                  onChange={(e) => setForm({ ...form, latitude: e.target.value })}
                />
              </label>
              <label className="field">
                Longitude (for 3D Shop Pin &amp; Maps)
                <input
                  type="number"
                  step="0.000001"
                  required
                  value={form.longitude}
                  onChange={(e) => setForm({ ...form, longitude: e.target.value })}
                />
              </label>
              <label className="field">
                Plus Code
                <input
                  value={form.plus_code}
                  onChange={(e) => setForm({ ...form, plus_code: e.target.value })}
                  placeholder="e.g. Qp77+888"
                />
              </label>
              <label className="field">
                Currency Code (e.g. INR, USD, KES)
                <input
                  required
                  value={form.currency_code}
                  onChange={(e) => setForm({ ...form, currency_code: e.target.value })}
                />
              </label>
              <label className="field">
                Currency Symbol (e.g. ₹, $, KSh)
                <input
                  required
                  value={form.currency_symbol}
                  onChange={(e) => setForm({ ...form, currency_symbol: e.target.value })}
                />
              </label>
              <label className="field">
                Tax Setting
                <select
                  value={form.tax_mode}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      tax_mode: e.target.value as ShopSettings['tax_mode'],
                    })
                  }
                >
                  <option value="configure_later">CONFIGURE LATER (0% tax applied)</option>
                  <option value="exempt">Tax Exempt / No Sales Tax</option>
                  <option value="exclusive">Add Tax on Top of Price (Exclusive)</option>
                  <option value="inclusive">Tax Included in Price (Inclusive)</option>
                </select>
              </label>
              <label className="field">
                Tax Label (e.g. GST, VAT, Sales Tax)
                <input value={form.tax_label} onChange={(e) => setForm({ ...form, tax_label: e.target.value })} />
              </label>
              <label className="field">
                Default Tax Rate (%)
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  max="100"
                  value={form.default_tax_rate}
                  onChange={(e) => setForm({ ...form, default_tax_rate: e.target.value })}
                />
              </label>
            </div>

            <div className="form-grid">
              <label className="field">
                Units (comma-separated)
                <input value={form.units_text} onChange={(e) => setForm({ ...form, units_text: e.target.value })} />
              </label>
              <label className="field">
                Payment Methods (comma-separated)
                <input
                  value={form.payment_methods_text}
                  onChange={(e) => setForm({ ...form, payment_methods_text: e.target.value })}
                />
              </label>
              <label className="field">
                Expense Categories (comma-separated)
                <input
                  value={form.expense_categories_text}
                  onChange={(e) => setForm({ ...form, expense_categories_text: e.target.value })}
                />
              </label>
            </div>

            <label className="field">
              Full Shop Address (shown on receipts &amp; 3D locator)
              <input value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} />
            </label>

            <label className="field">
              Receipt Footer Message
              <input value={form.receipt_footer} onChange={(e) => setForm({ ...form, receipt_footer: e.target.value })} />
            </label>

            <div style={{ display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '10px' }}>
              <button
                className="btn btn-sm"
                type="button"
                onClick={() => {
                  if (!navigator.geolocation) {
                    setError('Geolocation is not supported by this browser.');
                    return;
                  }
                  navigator.geolocation.getCurrentPosition(
                    (pos) => {
                      setForm((prev) => ({
                        ...prev,
                        latitude: pos.coords.latitude.toFixed(6),
                        longitude: pos.coords.longitude.toFixed(6),
                      }));
                      setNotice('Updated latitude and longitude from your device GPS. Click Save Shop Configuration to store.');
                    },
                    () => setError('Could not read GPS location. Check browser location permissions.')
                  );
                }}
              >
                Use Current Device GPS
              </button>
              <button className="btn btn-primary" type="submit">
                Save Shop Configuration
              </button>
            </div>
          </form>

          {/* Configurable Shop Areas */}
          <div className="holo-panel" style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            <div>
              <h3 style={{ fontSize: '1.08rem' }}>Configurable Shop &amp; Storage Areas (3D Campus Buildings)</h3>
              <div style={{ fontSize: '0.84rem', color: 'var(--text-muted)' }}>
                Rename the buildings shown on your 3D dashboard to match your physical shop layout.
              </div>
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              {areas.map((a) => (
                <div
                  key={a.id}
                  style={{
                    display: 'grid',
                    gridTemplateColumns: '1fr 1.5fr auto',
                    gap: '10px',
                    alignItems: 'end',
                    padding: '10px',
                    borderRadius: '10px',
                    border: '1px solid rgba(34,211,238,0.18)',
                    background: 'rgba(4,16,20,0.65)',
                  }}
                >
                  <label className="field">
                    Area Name ({a.building_type})
                    <input
                      value={areaDrafts[a.id]?.name ?? a.name}
                      onChange={(e) =>
                        setAreaDrafts({
                          ...areaDrafts,
                          [a.id]: { name: e.target.value, description: areaDrafts[a.id]?.description ?? a.description },
                        })
                      }
                    />
                  </label>
                  <label className="field">
                    Description
                    <input
                      value={areaDrafts[a.id]?.description ?? a.description}
                      onChange={(e) =>
                        setAreaDrafts({
                          ...areaDrafts,
                          [a.id]: { name: areaDrafts[a.id]?.name ?? a.name, description: e.target.value },
                        })
                      }
                    />
                  </label>
                  <button className="btn btn-sm btn-primary" type="button" onClick={() => saveArea(a.id)}>
                    Save Area
                  </button>
                </div>
              ))}
            </div>
          </div>

          {/* WhatsApp Business Platform Status */}
          <div className="holo-panel" style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            <div className="section-header" style={{ marginBottom: 0 }}>
              <h3 style={{ fontSize: '1.08rem' }}>WhatsApp Business Platform Connection</h3>
              <span className={`pill ${whatsappStatus?.configured ? 'pill-lime' : 'pill-amber'}`}>
                {whatsappStatus?.configured ? 'Connected on Server' : 'Needs Server Setup'}
              </span>
            </div>
            <p style={{ margin: 0, fontSize: '0.86rem', color: 'var(--text-muted)' }}>
              For security, WhatsApp access tokens are stored only in server environment variables—never in browser code.
            </p>
            <div style={{ fontSize: '0.84rem', color: 'var(--text-main)' }}>
              <div>
                <strong>Graph API Version:</strong> <code className="mono">{whatsappStatus?.apiVersion || 'v21.0'}</code> •{' '}
                <strong>Message Mode:</strong> <code className="mono">{whatsappStatus?.messageMode || 'template/text'}</code>
                {whatsappStatus?.templateName && (
                  <>
                    {' '}• <strong>Template:</strong> <code className="mono">{whatsappStatus.templateName}</code>
                  </>
                )}
              </div>
              <div style={{ marginTop: '8px', color: 'var(--text-muted)' }}>
                To connect WhatsApp, set <code className="mono">WHATSAPP_ACCESS_TOKEN</code> and{' '}
                <code className="mono">WHATSAPP_PHONE_NUMBER_ID</code> before starting the server (plus optional{' '}
                <code className="mono">WHATSAPP_TEMPLATE_NAME</code> and <code className="mono">WHATSAPP_WEBHOOK_VERIFY_TOKEN</code>).
                See <code>README.md</code> for step-by-step Meta Developer instructions.
              </div>
            </div>
          </div>

          {/* Audit Log */}
          <div className="holo-panel">
            <h3 style={{ fontSize: '1.08rem', marginBottom: '10px' }}>Recent Audit Log (Who Changed What &amp; When)</h3>
            <div className="table-wrap" style={{ maxHeight: '340px' }}>
              <table>
                <thead>
                  <tr>
                    <th>Timestamp</th>
                    <th>User</th>
                    <th>Action</th>
                    <th>Entity</th>
                    <th>Details</th>
                  </tr>
                </thead>
                <tbody>
                  {auditLogs.map((log) => (
                    <tr key={log.id}>
                      <td style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>{log.created_at}</td>
                      <td className="mono">{log.username}</td>
                      <td>
                        <span className="pill pill-cyan">{log.action}</span>
                      </td>
                      <td>
                        {log.entity_type} {log.entity_id ? `#${log.entity_id}` : ''}
                      </td>
                      <td className="mono" style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                        {log.details_json}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      ) : (
        <div className="holo-panel">
          <p style={{ margin: 0, color: 'var(--text-muted)' }}>
            Signed in as <strong>Staff</strong>. Only an <strong>Owner</strong> can change shop-wide settings, tax configuration, or manage user accounts.
          </p>
        </div>
      )}
    </div>
  );
};

