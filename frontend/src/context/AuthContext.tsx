import React, { createContext, useContext, useEffect, useState } from 'react';
import { apiRequest } from '../api/client';
import { AuthResponse, Organization, User } from '../types';

interface AuthContextType {
  user: User | null;
  token: string | null;
  isLoading: boolean;
  login: (email: string, password: string) => Promise<void>;
  register: (data: {
    organization_name: string;
    name: string;
    email: string;
    password: string;
    password_confirmation: string;
    currency?: string;
  }) => Promise<void>;
  logout: () => Promise<void>;
  updateOrganization: (data: Partial<Organization>) => Promise<void>;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [token, setToken] = useState<string | null>(localStorage.getItem('openpayables_token'));
  const [isLoading, setIsLoading] = useState<boolean>(true);

  useEffect(() => {
    async function loadUser() {
      if (!token) {
        setIsLoading(false);
        return;
      }

      try {
        const response = await apiRequest<{ user: User }>('/auth/me');
        setUser(response.user);
      } catch (err) {
        console.error('Failed to authenticate session:', err);
        localStorage.removeItem('openpayables_token');
        setToken(null);
        setUser(null);
      } finally {
        setIsLoading(false);
      }
    }

    loadUser();
  }, [token]);

  const login = async (email: string, password: string) => {
    const data = await apiRequest<AuthResponse>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });

    localStorage.setItem('openpayables_token', data.token);
    setToken(data.token);
    setUser(data.user);
  };

  const register = async (payload: {
    organization_name: string;
    name: string;
    email: string;
    password: string;
    password_confirmation: string;
    currency?: string;
  }) => {
    const data = await apiRequest<AuthResponse>('/auth/register', {
      method: 'POST',
      body: JSON.stringify(payload),
    });

    localStorage.setItem('openpayables_token', data.token);
    setToken(data.token);
    setUser(data.user);
  };

  const logout = async () => {
    try {
      if (token) {
        await apiRequest('/auth/logout', { method: 'POST' });
      }
    } catch (err) {
      console.warn('Logout request warning:', err);
    } finally {
      localStorage.removeItem('openpayables_token');
      setToken(null);
      setUser(null);
    }
  };

  const updateOrganization = async (payload: Partial<Organization>) => {
    const data = await apiRequest<{ organization: Organization }>('/organization', {
      method: 'PUT',
      body: JSON.stringify(payload),
    });

    if (user) {
      setUser({
        ...user,
        organization: data.organization,
      });
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        isLoading,
        login,
        register,
        logout,
        updateOrganization,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};

