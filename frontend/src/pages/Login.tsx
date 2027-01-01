import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { apiRequest } from '../api/client';
import { AuthShell } from '../components/AuthShell';
import { ErrorNote } from '../components/ui';

const DEMO_ACCOUNTS = [
  { role: 'Admin', email: 'admin@openpayables.local', can: 'Signs off any amount and runs the settings' },
  { role: 'Approver', email: 'approver@openpayables.local', can: 'Signs off invoices sent to approvers' },
  { role: 'Member', email: 'member@openpayables.local', can: 'Adds and corrects invoices' },
];

export const Login: React.FC = () => {
  const { login } = useAuth();
  const navigate = useNavigate();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showDemoAccounts, setShowDemoAccounts] = useState(true);

  useEffect(() => {
    apiRequest<{ demoMode?: boolean }>('/health')
      .then((res) => {
        if (res.demoMode === false) {
          setShowDemoAccounts(false);
        }
      })
      .catch(() => undefined);
  }, []);

  const signIn = async (withEmail: string, withPassword: string, fallback: string) => {
    setError(null);
    setIsSubmitting(true);
    try {
      await login(withEmail, withPassword);
      navigate('/');
    } catch (err: any) {
      setError(err.message || fallback);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    signIn(email, password, 'Login failed. Please check your credentials.');
  };

  const handleQuickLogin = (demoEmail: string) => {
    setEmail(demoEmail);
    setPassword('password');
    signIn(demoEmail, 'password', 'Demo login failed.');
  };

  return (
    <AuthShell title="Sign in" intro="To your own accounts payable desk.">
      {error && <ErrorNote className="mb-5">{error}</ErrorNote>}

      {showDemoAccounts && (
        <div className="mb-8">
          <h2 className="text-base font-bold">Try it with one tap, no password</h2>
          <div className="mt-2 space-y-[3px]">
            {DEMO_ACCOUNTS.map((a) => (
              <button
                key={a.email}
                type="button"
                disabled={isSubmitting}
                onClick={() => handleQuickLogin(a.email)}
                className="flex min-h-[52px] w-full flex-wrap items-baseline gap-x-3 bg-bill px-4 py-3 text-left transition-colors hover:bg-[#ffcb5c] disabled:cursor-not-allowed disabled:opacity-50"
              >
                <span className="text-base font-bold">{a.role}</span>
                <span className="text-sm">{a.can}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4">
        {showDemoAccounts && <h2 className="text-base font-bold">Or use your own account</h2>}
        <div>
          <label className="label" htmlFor="login-email">
            Email address
          </label>
          <input
            id="login-email"
            type="email"
            required
            autoComplete="username"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="user@organization.com"
            className="field"
          />
        </div>
        <div>
          <label className="label" htmlFor="login-password">
            Password
          </label>
          <input
            id="login-password"
            type="password"
            required
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="field"
          />
        </div>
        <button type="submit" disabled={isSubmitting} className="btn btn-primary w-full">
          {isSubmitting ? 'Signing in…' : 'Sign in'}
        </button>
      </form>

      {!showDemoAccounts && (
        <p className="mt-6 text-base text-ink-muted">
          New here?{' '}
          <Link to="/register" className="font-bold text-ink underline underline-offset-4">
            Register an organization
          </Link>
        </p>
      )}
    </AuthShell>
  );
};
