import React from 'react';
import type { NavSection, ShopSettings, User } from '../types';

interface SetupBannerProps {
  settings: ShopSettings;
  user: User;
  onNavigate: (section: NavSection) => void;
}

export const SetupBanner: React.FC<SetupBannerProps> = ({ settings, user, onNavigate }) => {
  const needsSetup =
    !settings.setup_completed ||
    settings.shop_name.includes('[SHOP NAME]') ||
    settings.country_region.includes('[COUNTRY') ||
    settings.currency_symbol.includes('[CURRENCY]') ||
    settings.tax_mode === 'configure_later';

  if (!needsSetup) return null;

  return (
    <div className="banner no-print" role="status">
      <div>
        <strong>Configuration needed before live use:</strong>{' '}
        {settings.shop_name.includes('[SHOP NAME]') && <span className="pill pill-amber">Shop Name</span>}{' '}
        {settings.country_region.includes('[COUNTRY') && <span className="pill pill-amber">Country/Region</span>}{' '}
        {settings.currency_symbol.includes('[CURRENCY]') && <span className="pill pill-amber">Currency</span>}{' '}
        {settings.tax_mode === 'configure_later' && <span className="pill pill-amber">Tax Rules: CONFIGURE LATER</span>}
        <div style={{ fontSize: '0.82rem', marginTop: '4px', color: '#fde68a' }}>
          Sample records marked <code>[SAMPLE]</code> are pre-loaded for demonstration. Replace placeholders in Settings before entering real shop transactions.
        </div>
      </div>
      {user.role === 'owner' && (
        <button className="btn btn-sm btn-primary" type="button" onClick={() => onNavigate('settings')}>
          Configure Shop Settings
        </button>
      )}
    </div>
  );
};

