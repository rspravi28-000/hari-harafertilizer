import React, { useState } from 'react';
import { apiRequest } from '../api';
import type { ShopSettings, User } from '../types';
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
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const data = await apiRequest<{ user: User; settings: ShopSettings }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ username, password }),
      });
      onLoggedIn(data.user, data.settings);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Sign in failed.');
    } finally {
      setLoading(false);
    }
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
      <div className="holo-panel" style={{ width: '100%', maxWidth: '430px', padding: '28px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '18px' }}>
          <div className="brand-orb">
            <LeafIcon size={22} />
          </div>
          <div>
            <h1 style={{ fontSize: '1.35rem' }}>{shopBanner.shop_name}</h1>
            <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
              Fertilizer &amp; Agri-Input Management • {shopBanner.country_region}
            </div>
          </div>
        </div>

        <p style={{ margin: '0 0 18px', fontSize: '0.9rem', color: 'var(--text-muted)' }}>
          Sign in with your shop account. All inventory, purchases, sales, and credit records are saved securely on the server database.
        </p>

        {error && (
          <div className="alert-error" role="alert" style={{ marginBottom: '14px' }}>
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
          <label className="field">
            Username
            <input
              type="text"
              autoComplete="username"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="Enter username"
              required
              autoFocus
            />
          </label>

          <label className="field">
            Password
            <input
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter password"
              required
            />
          </label>

          <button className="btn btn-primary" type="submit" disabled={loading} style={{ marginTop: '4px', padding: '11px' }}>
            {loading ? 'Signing in...' : 'Sign In'}
          </button>
        </form>

        <div
          style={{
            marginTop: '18px',
            paddingTop: '14px',
            borderTop: '1px solid rgba(34, 211, 238, 0.14)',
            fontSize: '0.8rem',
            color: 'var(--text-muted)',
          }}
        >
          First-time setup? Use the sample Owner or Staff credentials from your Setup Guide, then change the passwords under <strong>Settings &amp; Users</strong>.
        </div>
      </div>
    </div>
  );
};

