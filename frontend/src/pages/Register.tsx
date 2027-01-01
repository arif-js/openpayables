import React, { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { apiRequest } from '../api/client';
import { AuthShell } from '../components/AuthShell';
import { ErrorNote } from '../components/ui';

export const Register: React.FC = () => {
  const { register } = useAuth();
  const navigate = useNavigate();
  const [demoMode, setDemoMode] = useState<boolean | null>(null);

  const [formData, setFormData] = useState({
    organization_name: '',
    name: '',
    email: '',
    currency: 'USD',
    password: '',
    password_confirmation: '',
  });

  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => {
    setFormData((prev) => ({
      ...prev,
      [e.target.name]: e.target.value,
    }));
  };

  useEffect(() => {
    apiRequest<{ ephemeralDemo?: boolean; demoMode?: boolean }>('/health')
      .then((res) => setDemoMode(Boolean(res.ephemeralDemo ?? res.demoMode)))
      .catch(() => setDemoMode(false));
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (formData.password !== formData.password_confirmation) {
      setError('Passwords do not match');
      return;
    }

    setIsSubmitting(true);

    try {
      await register(formData);
      navigate('/');
    } catch (err: any) {
      setError(err.message || 'Registration failed. Please check form entries.');
    } finally {
      setIsSubmitting(false);
    }
  };

  if (demoMode) {
    return (
      <AuthShell title="This is a public demo" intro="New organizations can’t be created here.">
        <p className="text-base">
          The demo keeps its data only for a short while and is for trying the workflow. Use one of
          the one tap demo accounts on the sign in screen instead.
        </p>
        <Link to="/login" className="btn btn-primary mt-5">
          Go to sign in
        </Link>
      </AuthShell>
    );
  }

  return (
    <AuthShell title="Set up your organization" intro="You’ll be its first admin.">
      {error && <ErrorNote className="mb-5">{error}</ErrorNote>}

      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="label" htmlFor="reg-org">
            Organization name
          </label>
          <input
            id="reg-org"
            type="text"
            name="organization_name"
            required
            autoComplete="organization"
            value={formData.organization_name}
            onChange={handleChange}
            placeholder="Acme Logistics LLC"
            className="field"
          />
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-[minmax(0,1fr)_140px]">
          <div>
            <label className="label" htmlFor="reg-name">
              Your full name
            </label>
            <input
              id="reg-name"
              type="text"
              name="name"
              required
              autoComplete="name"
              value={formData.name}
              onChange={handleChange}
              placeholder="Jane Doe"
              className="field"
            />
          </div>
          <div>
            <label className="label" htmlFor="reg-currency">
              Currency
            </label>
            <select
              id="reg-currency"
              name="currency"
              value={formData.currency}
              onChange={handleChange}
              className="field"
            >
              <option value="USD">USD ($)</option>
              <option value="EUR">EUR (€)</option>
              <option value="GBP">GBP (£)</option>
              <option value="SGD">SGD (S$)</option>
              <option value="CAD">CAD ($)</option>
            </select>
          </div>
        </div>

        <div>
          <label className="label" htmlFor="reg-email">
            Work email
          </label>
          <input
            id="reg-email"
            type="email"
            name="email"
            required
            autoComplete="username"
            value={formData.email}
            onChange={handleChange}
            placeholder="admin@company.com"
            className="field"
          />
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="reg-password">
              Password
            </label>
            <input
              id="reg-password"
              type="password"
              name="password"
              required
              minLength={8}
              autoComplete="new-password"
              aria-describedby="reg-password-hint"
              value={formData.password}
              onChange={handleChange}
              className="field"
            />
            <p id="reg-password-hint" className="hint">
              At least 8 characters
            </p>
          </div>
          <div>
            <label className="label" htmlFor="reg-confirm">
              Same password again
            </label>
            <input
              id="reg-confirm"
              type="password"
              name="password_confirmation"
              required
              minLength={8}
              autoComplete="new-password"
              value={formData.password_confirmation}
              onChange={handleChange}
              className="field"
            />
          </div>
        </div>

        <button type="submit" disabled={isSubmitting} className="btn btn-primary w-full">
          {isSubmitting ? 'Setting up…' : 'Create organization and sign in'}
        </button>
      </form>

      <p className="mt-6 text-base text-ink-muted">
        Already registered?{' '}
        <Link to="/login" className="font-bold text-ink underline underline-offset-4">
          Sign in
        </Link>
      </p>
    </AuthShell>
  );
};
