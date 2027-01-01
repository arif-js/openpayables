import React, { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { AI_PRESET_DEFAULTS, getClientAiSettings } from '../api/client';
import {
  CheckSquare,
  ClipboardList,
  FileText,
  LayoutDashboard,
  LogOut,
  Sliders,
  Users,
} from 'lucide-react';
import { Mark } from './Cut';

const NAV_ITEMS = [
  { label: 'Dashboard', short: 'Home', path: '/', icon: LayoutDashboard },
  { label: 'Invoices', short: 'Invoices', path: '/invoices', icon: FileText },
  { label: 'Approvals', short: 'Approvals', path: '/approvals', icon: CheckSquare },
  { label: 'Purchase orders', short: 'Orders', path: '/purchase-orders', icon: ClipboardList },
  { label: 'Suppliers', short: 'Suppliers', path: '/suppliers', icon: Users },
  { label: 'AI and settings', short: 'Settings', path: '/settings', icon: Sliders },
];

export const Layout: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, logout } = useAuth();
  const location = useLocation();
  const [aiSettings, setAiSettings] = useState(getClientAiSettings());

  useEffect(() => {
    const sync = () => setAiSettings(getClientAiSettings());
    window.addEventListener('openpayables-ai-settings-changed', sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener('openpayables-ai-settings-changed', sync);
      window.removeEventListener('storage', sync);
    };
  }, []);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [location.pathname]);

  const aiMode =
    aiSettings.mode === 'demo'
      ? 'Demo mode'
      : aiSettings.mode === 'server_default'
      ? 'Server default'
      : AI_PRESET_DEFAULTS[aiSettings.mode].label;

  return (
    <div className="min-h-screen lg:pl-[232px]">
      <a
        href="#main"
        className="sr-only z-50 bg-bill px-4 py-3 font-bold text-ink focus:not-sr-only focus:fixed focus:left-2 focus:top-2"
      >
        Skip to content
      </a>

      {/* Wide screens: the rail */}
      <aside className="on-dark fixed inset-y-0 left-0 z-30 hidden w-[232px] flex-col overflow-y-auto bg-ink text-white lg:flex">
        <Link to="/" className="flex items-center gap-3 px-5 pb-6 pt-6">
          <Mark size={38} />
          <span className="font-display text-[27px] font-bold leading-none">OpenPayables</span>
        </Link>

        <nav aria-label="Main" className="flex flex-col gap-1 pl-3">
          {NAV_ITEMS.map(({ label, path, icon: Icon }) => {
            const isActive = location.pathname === path;
            return (
              <Link
                key={path}
                to={path}
                aria-current={isActive ? 'page' : undefined}
                className={`relative flex min-h-[46px] items-center gap-3 pl-5 pr-4 text-[16px] font-bold transition-colors ${
                  isActive ? 'text-ink' : 'text-[#d9d1e6] hover:text-white'
                }`}
              >
                {isActive && (
                  <span className="rail-notch absolute inset-0 bg-ground" aria-hidden="true" />
                )}
                <Icon className="relative h-5 w-5 flex-none" aria-hidden="true" />
                <span className="relative">{label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="mt-auto space-y-4 px-5 pb-5 pt-8 text-sm leading-snug text-[#d9d1e6]">
          <Link to="/settings" className="block hover:text-white">
            <span className="block">Invoice reading</span>
            <span className="font-bold text-bill">{aiMode}</span>
          </Link>
          {user?.organization && (
            <p>
              <span className="block break-words font-bold text-white">
                {user.organization.name}
              </span>
              Books in {user.organization.currency}
            </p>
          )}
          <p>
            <span className="block break-words font-bold text-white">{user?.name}</span>
            Signed in as {user?.role}
          </p>
          <button
            type="button"
            onClick={() => logout()}
            className="-ml-2 inline-flex min-h-[44px] items-center gap-2 rounded-[3px] px-2 font-bold text-white hover:bg-white/10"
          >
            <LogOut className="h-4 w-4" aria-hidden="true" />
            Sign out
          </button>
        </div>
      </aside>

      {/* Narrow screens: a top strip and a bottom bar */}
      <header className="on-dark sticky top-0 z-30 flex items-center gap-3 bg-ink py-2 pl-4 pr-2 text-white lg:hidden">
        <Link to="/" aria-label="OpenPayables, dashboard" className="flex-none">
          <Mark size={32} />
        </Link>
        <p className="min-w-0 flex-1 text-sm leading-tight">
          <span className="block truncate font-bold">
            {user?.organization?.name || 'OpenPayables'}
          </span>
          <span className="block truncate text-[#d9d1e6]">
            {user?.name}, {user?.role}
          </span>
        </p>
        <button
          type="button"
          onClick={() => logout()}
          className="inline-flex min-h-[44px] flex-none items-center gap-2 rounded-[3px] px-3 text-sm font-bold hover:bg-white/10"
        >
          <LogOut className="h-4 w-4" aria-hidden="true" />
          Sign out
        </button>
      </header>

      <main
        id="main"
        tabIndex={-1}
        className="mx-auto max-w-[1240px] pb-28 outline-none lg:px-8 lg:pb-16 lg:pt-8"
      >
        {children}
      </main>

      <nav
        aria-label="Main"
        className="on-dark fixed inset-x-0 bottom-0 z-30 grid grid-cols-6 bg-ink pb-[env(safe-area-inset-bottom)] lg:hidden"
      >
        {NAV_ITEMS.map(({ short, label, path, icon: Icon }) => {
          const isActive = location.pathname === path;
          return (
            <Link
              key={path}
              to={path}
              aria-label={label}
              aria-current={isActive ? 'page' : undefined}
              className={`relative flex min-h-[58px] flex-col items-center justify-center gap-1 text-[11px] font-bold leading-none max-[359px]:text-[10px] ${
                isActive ? 'text-ink' : 'text-[#d9d1e6]'
              }`}
            >
              {isActive && (
                <span className="bar-notch absolute inset-x-0 top-0 h-[52px] bg-ground" aria-hidden="true" />
              )}
              <Icon className="relative h-5 w-5" aria-hidden="true" />
              <span className="relative">{short}</span>
            </Link>
          );
        })}
      </nav>
    </div>
  );
};
