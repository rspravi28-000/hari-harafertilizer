import React, { useState } from 'react';
import { apiRequest } from '../api';
import type { ShopSettings, User, UserRole } from '../types';
import { LeafIcon } from './Icons';

interface LoginScreenProps {
  shopBanner: {
    shop_name: string;
    country_region: string;
    currency_symbol: string;
  };
  onLoggedIn: (user: User, settings: ShopSettings) => void;
}

export const LoginScreen: React.FC<LoginScreenProps> = ({ shopBanner, onLoggedIn }) => {
  const [username, setUsername] = useState('owner');
  const [password, setPassword] = useState('demo123');
  const [role, setRole] = useState<UserRole>('owner');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const signInDemo = async (demoUser: string, demoRole: UserRole) => {
    setError('');
    setLoading(true);
    try {
      const data = await apiRequest<{ user: User; settings: ShopSettings }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({
          username: demoUser.trim() || 'owner',
          role: demoRole,
          full_name: demoRole === 'owner' ? 'Demo Shop Owner' : 'Demo Counter Staff',
        }),
      });
      onLoggedIn(data.user, data.settings);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Demo login failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await signInDemo(username, role);
  };

  return (
    <div
      style={{
        position: 'relative',
        zIndex: 2,
        minHeight: '100vh',
        display: 'grid',
        placeItems: 'center',
        padding: '20px',
      }}
    >
      <div className="holo-panel" style={{ width: '100%', maxWidth: '450px', padding: '28px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '14px' }}>
          <div className="brand-orb">
            <LeafIcon size={22} />
          </div>
          <div>
            <h1 style={{ fontSize: '1.35rem' }}>{shopBanner.shop_name}</h1>
            <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
              Fertilizers, Seeds &amp; Pesticides • {shopBanner.country_region}
            </div>
          </div>
        </div>

        <div
          className="banner"
          style={{
            marginBottom: '16px',
            padding: '10px 12px',
            borderRadius: '10px',
            fontSize: '0.82rem',
          }}
        >
          <div>
            <strong>Demo Login (Frontend-Only):</strong> Not real authentication. All products, stock, customers,
            sales, and reports are saved locally in your browser&apos;s <code>localStorage</code> and stay saved across
            page refreshes.
          </div>
        </div>

        {error && (
          <div className="alert-error" role="alert" style={{ marginBottom: '14px' }}>
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '13px' }}>
          <label className="field">
            Demo Role
            <select
              value={role}
              onChange={(e) => {
                const nextRole = e.target.value as UserRole;
                setRole(nextRole);
                setUsername(nextRole === 'owner' ? 'owner' : 'staff');
              }}
            >
              <option value="owner">Demo Owner (Full Access &amp; Edit/Delete)</option>
              <option value="staff">Demo Counter Staff (Billing &amp; Inventory)</option>
            </select>
          </label>

          <label className="field">
            Demo Username
            <input
              type="text"
              autoComplete="username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="e.g. owner"
              required
              autoFocus
            />
          </label>

          <label className="field">
            Demo Passcode (prefilled — any value works)
            <input
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="demo123"
            />
          </label>

          <button className="btn btn-primary" type="submit" disabled={loading} style={{ marginTop: '4px', padding: '11px' }}>
            {loading ? 'Opening Demo...' : 'Enter Shop Demo'}
          </button>
        </form>

        <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', marginTop: '14px' }}>
          <button
            className="btn btn-sm"
            type="button"
            disabled={loading}
            onClick={() => signInDemo('owner', 'owner')}
            style={{ flex: 1 }}
          >
            Quick Demo: Owner
          </button>
          <button
            className="btn btn-sm"
            type="button"
            disabled={loading}
            onClick={() => signInDemo('staff', 'staff')}
            style={{ flex: 1 }}
          >
            Quick Demo: Staff
          </button>
        </div>
      </div>
    </div>
  );
};
