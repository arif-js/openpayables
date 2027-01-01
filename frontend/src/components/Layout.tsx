import React, { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { AI_PRESET_DEFAULTS, getClientAiSettings } from '../api/client';
import {
  Building2,
  LayoutDashboard,
  Users,
  FileSpreadsheet,
  FileText,
  CheckSquare,
  LogOut,
  ShieldCheck,
  Sliders,
  Sparkles,
} from 'lucide-react';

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

  const navItems = [
    { label: 'Dashboard', path: '/', icon: LayoutDashboard },
    { label: 'Suppliers', path: '/suppliers', icon: Users },
    { label: 'Purchase Orders', path: '/purchase-orders', icon: FileSpreadsheet },
    { label: 'Invoices', path: '/invoices', icon: FileText },
    { label: 'Approvals', path: '/approvals', icon: CheckSquare },
    { label: 'AI & Settings', path: '/settings', icon: Sliders },
  ];

  const roleBadgeColor = {
    admin: 'bg-purple-100 text-purple-700 border-purple-200',
    approver: 'bg-blue-100 text-blue-700 border-blue-200',
    member: 'bg-slate-100 text-slate-700 border-slate-200',
  }[user?.role || 'member'];

  const aiBadgeText =
    aiSettings.mode === 'demo'
      ? 'AI: Demo Mode'
      : aiSettings.mode === 'server_default'
      ? 'AI: Server Default'
      : `AI: ${AI_PRESET_DEFAULTS[aiSettings.mode].label}`;

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      {/* Top Navigation Bar */}
      <header className="bg-white border-b border-slate-200 sticky top-0 z-30">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex justify-between h-16">
            <div className="flex items-center space-x-6">
              <Link to="/" className="flex items-center space-x-2.5">
                <div className="w-9 h-9 rounded-lg bg-emerald-600 flex items-center justify-center text-white font-bold text-lg shadow-sm">
                  OP
                </div>
                <div>
                  <span className="text-lg font-bold tracking-tight text-slate-900 block leading-tight">
                    OpenPayables
                  </span>
                  <span className="text-xs text-slate-500 font-medium tracking-wide uppercase">
                    Accounts Payable
                  </span>
                </div>
              </Link>

              {user?.organization && (
                <div className="hidden sm:flex items-center space-x-2 px-3 py-1 bg-slate-100 rounded-md border border-slate-200 text-xs font-medium text-slate-700">
                  <Building2 className="w-3.5 h-3.5 text-slate-500" />
                  <span>{user.organization.name}</span>
                  <span className="text-slate-400">•</span>
                  <span className="text-emerald-700 font-semibold">{user.organization.currency}</span>
                </div>
              )}
            </div>

            <div className="flex items-center space-x-3">
              <Link
                to="/settings"
                className="hidden md:inline-flex items-center space-x-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-800 border border-emerald-200 hover:bg-emerald-100 transition-colors"
                title="Configure AI API Key or Demo Mode"
              >
                <Sparkles className="w-3 h-3 text-emerald-600" />
                <span>{aiBadgeText}</span>
              </Link>

              <div className="flex items-center space-x-2">
                <span className={`text-xs px-2.5 py-0.5 rounded-full font-semibold border ${roleBadgeColor} uppercase tracking-wider flex items-center space-x-1`}>
                  <ShieldCheck className="w-3 h-3 mr-1 inline" />
                  {user?.role}
                </span>
                <span className="text-sm font-medium text-slate-800 hidden lg:inline">
                  {user?.name}
                </span>
              </div>

              <button
                onClick={() => logout()}
                className="inline-flex items-center space-x-1 px-3 py-1.5 text-xs font-medium text-slate-600 hover:text-red-600 hover:bg-red-50 rounded-md transition-colors"
                title="Sign out"
              >
                <LogOut className="w-4 h-4" />
                <span className="hidden sm:inline">Logout</span>
              </button>
            </div>
          </div>
        </div>

        {/* Secondary Sub-Nav Bar */}
        <nav className="border-t border-slate-100 bg-slate-50/50 px-4 sm:px-6 lg:px-8">
          <div className="max-w-7xl mx-auto flex space-x-1 overflow-x-auto py-1">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = location.pathname === item.path;
              return (
                <Link
                  key={item.path}
                  to={item.path}
                  className={`inline-flex items-center space-x-2 px-3 py-2 text-xs font-medium rounded-md whitespace-nowrap transition-colors ${
                    isActive
                      ? 'bg-emerald-50 text-emerald-800 font-semibold'
                      : 'text-slate-600 hover:text-slate-900 hover:bg-slate-100'
                  }`}
                >
                  <Icon className={`w-4 h-4 ${isActive ? 'text-emerald-600' : 'text-slate-400'}`} />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </div>
        </nav>
      </header>

      {/* Main Container */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {children}
      </main>

      <footer className="border-t border-slate-200 bg-white py-4 text-center text-xs text-slate-500">
        OpenPayables • Open-Source Self-Hosted Accounts Payable Automation
      </footer>
    </div>
  );
};
