import React, { useEffect, useState } from 'react';
import { apiRequest } from './api';
import { GlobalSearch, SearchResultItem } from './components/GlobalSearch';
import { HoloBackdrop } from './components/HoloBackdrop';
import { LeafIcon, MenuIcon } from './components/Icons';
import { LoginScreen } from './components/LoginScreen';
import { SetupBanner } from './components/SetupBanner';
import { BatchesPage } from './pages/BatchesPage';
import { CustomersPage } from './pages/CustomersPage';
import { DashboardPage } from './pages/DashboardPage';
import { ExpensesPage } from './pages/ExpensesPage';
import { ProductsPage } from './pages/ProductsPage';
import { PurchasesPage } from './pages/PurchasesPage';
import { ReportsPage } from './pages/ReportsPage';
import { SalesPage } from './pages/SalesPage';
import { SettingsPage } from './pages/SettingsPage';
import { SuppliersPage } from './pages/SuppliersPage';
import type { NavSection, ShopSettings, User, WhatsAppStatusInfo } from './types';

interface AuthMeResponse {
  user: User | null;
  shop: {
    shop_name: string;
    country_region: string;
    currency_code: string;
    currency_symbol: string;
    tax_mode: string;
    setup_completed: boolean;
  };
  settings: ShopSettings | null;
  whatsapp: WhatsAppStatusInfo | null;
}

const NAV_ITEMS: Array<{ id: NavSection; label: string }> = [
  { id: 'dashboard', label: '1. Dashboard' },
  { id: 'sales', label: '2. Sell & Receipts' },
  { id: 'purchases', label: '3. Add Stock & Purchases' },
  { id: 'products', label: '4. Products & Inventory' },
  { id: 'batches', label: '5. Batches & Expiry' },
  { id: 'customers', label: '6. Customers & Credit' },
  { id: 'suppliers', label: '7. Suppliers' },
  { id: 'expenses', label: '8. Expenses' },
  { id: 'reports', label: '9. Reports & CSV' },
  { id: 'settings', label: '10. Settings' },
];

export const App: React.FC = () => {
  const [loading, setLoading] = useState(true);
  const [user, setUser] = useState<User | null>(null);
  const [shopBanner, setShopBanner] = useState({
    shop_name: 'HARI HARA FERTILIZERS',
    country_region: 'Jharasangam, Sangareddy, Telangana, India',
    currency_symbol: '₹',
  });
  const [settings, setSettings] = useState<ShopSettings | null>(null);
  const [whatsappStatus, setWhatsappStatus] = useState<WhatsAppStatusInfo | null>(null);
  const [section, setSection] = useState<NavSection>('dashboard');
  const [searchFilterHint, setSearchFilterHint] = useState<{ section: NavSection; text: string; id?: number; stamp: number } | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [reducedMotion, setReducedMotion] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return localStorage.getItem('agricore_reduced_motion') === '1';
  });
  const [theme, setTheme] = useState<'dark' | 'light'>(() => {
    if (typeof window === 'undefined') return 'dark';
    return localStorage.getItem('agricore_theme') === 'light' ? 'light' : 'dark';
  });

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('agricore_theme', theme);
  }, [theme]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && mobileMenuOpen) {
        setMobileMenuOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [mobileMenuOpen]);

  useEffect(() => {
    apiRequest<AuthMeResponse>('/api/auth/me')
      .then((res) => {
        setUser(res.user);
        setSettings(res.settings);
        setWhatsappStatus(res.whatsapp);
        setShopBanner({
          shop_name: res.shop.shop_name,
          country_region: res.shop.country_region,
          currency_symbol: res.shop.currency_symbol,
        });
      })
      .finally(() => setLoading(false));
  }, []);

  const toggleReducedMotion = () => {
    const next = !reducedMotion;
    setReducedMotion(next);
    localStorage.setItem('agricore_reduced_motion', next ? '1' : '0');
  };

  const navigate = (next: NavSection) => {
    setSection(next);
    setMobileMenuOpen(false);
  };

  const handleGlobalSearchSelect = (item: SearchResultItem) => {
    setSearchFilterHint({
      section: item.section,
      text: item.filterText,
      id: item.id,
      stamp: Date.now(),
    });
    navigate(item.section);
  };

  const handleDemoLogout = async () => {
    await apiRequest('/api/auth/logout', { method: 'POST' });
    setUser(null);
    setMobileMenuOpen(false);
  };

  const handleResetDemo = async () => {
    if (!window.confirm('Reset all demo products, sales, customers, and settings back to initial sample data?')) {
      return;
    }
    const res = await apiRequest<{ ok: boolean; settings: ShopSettings }>('/api/demo/reset', { method: 'POST' });
    setSettings(res.settings);
    setMobileMenuOpen(false);
    window.location.reload();
  };

  return (
    <div className={reducedMotion ? 'reduced-motion' : ''}>
      <HoloBackdrop reducedMotion={reducedMotion} />

      {loading ? (
        <div style={{ position: 'relative', zIndex: 2, minHeight: '100vh', display: 'grid', placeItems: 'center' }}>
          <div className="holo-panel">Loading local browser demo...</div>
        </div>
      ) : !user || !settings ? (
        <LoginScreen
          shopBanner={shopBanner}
          onLoggedIn={(nextUser, nextSettings) => {
            setUser(nextUser);
            setSettings(nextSettings);
          }}
        />
      ) : (
        <div className="app-shell">
          {mobileMenuOpen && (
            <div className="sidebar-overlay" onClick={() => setMobileMenuOpen(false)} aria-hidden="true" />
          )}

          <aside className={`sidebar no-print ${mobileMenuOpen ? 'open' : ''}`} aria-label="Main navigation">
            <div className="brand-box" style={{ justifyContent: 'space-between' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
                <div className="brand-orb">
                  <LeafIcon size={20} />
                </div>
                <div style={{ minWidth: 0 }}>
                  <div className="brand-title">{settings.shop_name}</div>
                  <div className="brand-sub">
                    Demo Mode • {settings.currency_code}
                  </div>
                </div>
              </div>
              <button
                className="btn btn-sm"
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Close navigation menu"
                style={{ padding: '4px 9px', minHeight: '30px' }}
              >
                ×
              </button>
            </div>

            <nav className="nav-list">
              {NAV_ITEMS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className={`nav-btn ${section === item.id ? 'active' : ''}`}
                  onClick={() => navigate(item.id)}
                  aria-current={section === item.id ? 'page' : undefined}
                >
                  <span>{item.label}</span>
                </button>
              ))}
            </nav>

            <div className="sidebar-footer">
              <div style={{ fontSize: '0.82rem' }}>
                <div style={{ fontWeight: 600 }}>{user.full_name} ({user.username})</div>
                <div style={{ color: 'var(--text-muted)' }}>Frontend Demo • Saved in Browser</div>
              </div>

              <div className="theme-switch" role="group" aria-label="Theme mode">
                <button
                  type="button"
                  className={theme === 'dark' ? 'active' : ''}
                  onClick={() => setTheme('dark')}
                >
                  Dark
                </button>
                <button
                  type="button"
                  className={theme === 'light' ? 'active' : ''}
                  onClick={() => setTheme('light')}
                >
                  Light
                </button>
              </div>

              <button className="btn btn-sm" type="button" onClick={toggleReducedMotion}>
                {reducedMotion ? 'Motion: Reduced' : 'Motion: Holographic'}
              </button>

              <div style={{ display: 'flex', gap: '6px' }}>
                <button className="btn btn-sm" type="button" onClick={handleDemoLogout} style={{ flex: 1 }}>
                  Demo Logout
                </button>
                <button className="btn btn-sm btn-danger" type="button" onClick={handleResetDemo} style={{ flex: 1 }}>
                  Reset Demo
                </button>
              </div>
            </div>
          </aside>

          <div className="main-area">
            <header className="topbar no-print">
              <div className="topbar-left">
                <button
                  className="mobile-menu-btn"
                  type="button"
                  onClick={() => setMobileMenuOpen((v) => !v)}
                  aria-label="Open menu"
                  aria-expanded={mobileMenuOpen}
                  title="Menu"
                >
                  <MenuIcon />
                </button>
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                  <div className="brand-orb" style={{ width: '34px', height: '34px' }}>
                    <LeafIcon size={18} />
                  </div>
                  <div>
                    <div style={{ fontWeight: 700, fontSize: '0.98rem' }}>
                      {settings.shop_name}
                    </div>
                    <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                      {NAV_ITEMS.find((n) => n.id === section)?.label} • {settings.currency_symbol} • Demo Mode
                    </div>
                  </div>
                </div>
              </div>

              <GlobalSearch settings={settings} onSelectResult={handleGlobalSearchSelect} />

              <div className="toolbar">
                <div className="theme-switch" role="group" aria-label="Switch Dark or Light theme">
                  <button
                    type="button"
                    className={theme === 'dark' ? 'active' : ''}
                    onClick={() => setTheme('dark')}
                  >
                    Dark
                  </button>
                  <button
                    type="button"
                    className={theme === 'light' ? 'active' : ''}
                    onClick={() => setTheme('light')}
                  >
                    Light
                  </button>
                </div>
                <button className="btn btn-sm" type="button" onClick={() => navigate('purchases')}>
                  + Add Stock
                </button>
                <button className="btn btn-sm btn-primary" type="button" onClick={() => navigate('sales')}>
                  Sell
                </button>
              </div>
            </header>

            <main className="content-wrap">
              <SetupBanner settings={settings} user={user} onNavigate={navigate} />

              {section === 'dashboard' && (
                <DashboardPage
                  settings={settings}
                  user={user}
                  reducedMotion={reducedMotion}
                  theme={theme}
                  initialAreaId={searchFilterHint?.section === 'dashboard' ? searchFilterHint.id : undefined}
                  onNavigate={navigate}
                />
              )}
              {section === 'sales' && (
                <SalesPage
                  settings={settings}
                  user={user}
                  whatsappStatus={whatsappStatus}
                  initialReceiptId={searchFilterHint?.section === 'sales' ? searchFilterHint.id : undefined}
                  jumpStamp={searchFilterHint?.section === 'sales' ? searchFilterHint.stamp : undefined}
                />
              )}
              {section === 'products' && (
                <ProductsPage
                  settings={settings}
                  user={user}
                  initialSearch={searchFilterHint?.section === 'products' ? searchFilterHint.text : undefined}
                  jumpStamp={searchFilterHint?.section === 'products' ? searchFilterHint.stamp : undefined}
                />
              )}
              {section === 'batches' && <BatchesPage settings={settings} />}
              {section === 'purchases' && <PurchasesPage settings={settings} />}
              {section === 'customers' && (
                <CustomersPage
                  settings={settings}
                  initialSearch={searchFilterHint?.section === 'customers' ? searchFilterHint.text : undefined}
                  jumpStamp={searchFilterHint?.section === 'customers' ? searchFilterHint.stamp : undefined}
                />
              )}
              {section === 'suppliers' && <SuppliersPage settings={settings} />}
              {section === 'expenses' && <ExpensesPage settings={settings} user={user} />}
              {section === 'reports' && <ReportsPage settings={settings} />}
              {section === 'settings' && (
                <SettingsPage
                  settings={settings}
                  user={user}
                  whatsappStatus={whatsappStatus}
                  onSettingsUpdated={(next) => setSettings(next)}
                />
              )}
            </main>
          </div>
        </div>
      )}
    </div>
  );
};
