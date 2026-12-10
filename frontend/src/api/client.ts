const API_BASE = (import.meta.env.VITE_API_BASE_URL || '/api').replace(/\/+$/, '');

export type AiProviderMode =
  | 'demo'
  | 'server_default'
  | 'gemini'
  | 'openai'
  | 'groq'
  | 'deepseek'
  | 'openrouter';

export interface ClientAiSettings {
  mode: AiProviderMode;
  apiKey: string;
  model: string;
}

const AI_SETTINGS_STORAGE_KEY = 'openpayables_ai_settings';

export const AI_PRESET_DEFAULTS: Record<
  Exclude<AiProviderMode, 'demo' | 'server_default'>,
  { label: string; defaultModel: string; placeholderKey: string; docsHint: string }
> = {
  gemini: {
    label: 'Google Gemini',
    defaultModel: 'gemini-2.0-flash',
    placeholderKey: 'AIzaSy...',
    docsHint: 'Get a free API key from Google AI Studio (aistudio.google.com)',
  },
  openai: {
    label: 'OpenAI',
    defaultModel: 'gpt-4o-mini',
    placeholderKey: 'sk-proj-...',
    docsHint: 'OpenAI Platform API key (platform.openai.com)',
  },
  groq: {
    label: 'Groq',
    defaultModel: 'llama-3.3-70b-versatile',
    placeholderKey: 'gsk_...',
    docsHint: 'Fast inference API key from GroqCloud (console.groq.com)',
  },
  deepseek: {
    label: 'DeepSeek',
    defaultModel: 'deepseek-chat',
    placeholderKey: 'sk-...',
    docsHint: 'DeepSeek Platform API key (platform.deepseek.com)',
  },
  openrouter: {
    label: 'OpenRouter',
    defaultModel: 'google/gemini-2.0-flash-001',
    placeholderKey: 'sk-or-v1-...',
    docsHint: 'Unified router key from OpenRouter (openrouter.ai)',
  },
};

export function getClientAiSettings(): ClientAiSettings {
  try {
    const raw = localStorage.getItem(AI_SETTINGS_STORAGE_KEY);
    if (!raw) {
      return { mode: 'demo', apiKey: '', model: 'gemini-2.0-flash' };
    }
    const parsed = JSON.parse(raw);
    return {
      mode: parsed.mode || 'demo',
      apiKey: parsed.apiKey || '',
      model: parsed.model || '',
    };
  } catch {
    return { mode: 'demo', apiKey: '', model: 'gemini-2.0-flash' };
  }
}

export function saveClientAiSettings(settings: ClientAiSettings): void {
  localStorage.setItem(AI_SETTINGS_STORAGE_KEY, JSON.stringify(settings));
  window.dispatchEvent(new Event('openpayables-ai-settings-changed'));
}

export function clearClientAiSettings(): void {
  localStorage.removeItem(AI_SETTINGS_STORAGE_KEY);
  window.dispatchEvent(new Event('openpayables-ai-settings-changed'));
}

export function getAiHeaders(): Record<string, string> {
  const settings = getClientAiSettings();
  const headers: Record<string, string> = {
    'X-AI-Provider': settings.mode,
  };

  if (
    settings.mode !== 'demo' &&
    settings.mode !== 'server_default' &&
    settings.apiKey.trim()
  ) {
    headers['X-AI-Api-Key'] = settings.apiKey.trim();
    if (settings.model.trim()) {
      headers['X-AI-Model'] = settings.model.trim();
    }
  }

  return headers;
}

export class ApiError extends Error {
  status: number;
  data: any;

  constructor(status: number, message: string, data?: any) {
    super(message);
    this.status = status;
    this.data = data;
  }
}

export async function apiRequest<T>(
  endpoint: string,
  options: RequestInit = {}
): Promise<T> {
  const token = localStorage.getItem('openpayables_token');

  const headers: Record<string, string> = {
    Accept: 'application/json',
    ...((options.headers as Record<string, string>) || {}),
  };

  if (!(options.body instanceof FormData)) {
    headers['Content-Type'] = 'application/json';
  }

  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  const response = await fetch(`${API_BASE}${endpoint}`, {
    ...options,
    headers,
  });

  const contentType = response.headers.get('content-type');
  const isJson = contentType && contentType.includes('application/json');
  const data = isJson ? await response.json() : null;

  if (!response.ok) {
    // Friendly message when the demo server is overloaded or rate-limited.
    // 429 = api rate limit; 502/503/504 = Vercel free-tier cold start / capacity.
    if (
      response.status === 429 ||
      response.status === 502 ||
      response.status === 503 ||
      response.status === 504
    ) {
      throw new ApiError(
        response.status,
        'The demo server is busy handling many requests right now. Please wait a moment and try again.',
        data
      );
    }

    const errorMessage =
      data?.message ||
      (data?.errors ? Object.values(data.errors).flat().join(' ') : 'Request failed');
    throw new ApiError(response.status, errorMessage, data);
  }

  return data as T;
}

export async function downloadAuthenticatedFile(
  endpoint: string,
  fallbackFilename: string
): Promise<void> {
  const token = localStorage.getItem('openpayables_token');
  const headers: Record<string, string> = {};
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  const response = await fetch(`${API_BASE}${endpoint}`, { headers });
  if (!response.ok) {
    throw new ApiError(response.status, 'Failed to download export file.');
  }

  const blob = await response.blob();
  const disposition = response.headers.get('content-disposition') || '';
  const match = disposition.match(/filename="?([^"]+)"?/i);
  const filename = match?.[1] || fallbackFilename;

  const url = window.URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.URL.revokeObjectURL(url);
}

export async function fetchAuthenticatedBlob(
  endpoint: string
): Promise<{ blob: Blob; contentType: string }> {
  const token = localStorage.getItem('openpayables_token');
  const headers: Record<string, string> = {};
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }

  const response = await fetch(`${API_BASE}${endpoint}`, { headers });
  if (!response.ok) {
    throw new ApiError(response.status, 'Failed to load document preview.');
  }

  const contentType = response.headers.get('content-type') || 'application/pdf';
  const blob = await response.blob();
  return { blob, contentType };
}
