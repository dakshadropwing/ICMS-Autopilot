import { getApiBaseUrl, isDevelopmentEnvironment } from './api';

export function getToken(): string | null {
  if (typeof window === 'undefined') return null;
  return localStorage.getItem('icms_token');
}

export async function apiFetch<T>(path: string, options: RequestInit = {}): Promise<T> {
  const token = getToken();
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string>),
  };
  if (token) headers['Authorization'] = `Bearer ${token}`;

  const primaryBaseUrl = getApiBaseUrl();
  const method = (options.method || 'GET').toUpperCase();
  const isSafeMethod = method === 'GET';

  let res: Response;
  try {
    res = await fetch(`${primaryBaseUrl}${path}`, { ...options, headers });
  } catch (primaryErr: any) {
    if (isSafeMethod && isDevelopmentEnvironment() && primaryBaseUrl !== 'http://localhost:8000') {
      try {
        res = await fetch(`http://localhost:8000${path}`, { ...options, headers });
      } catch {
        throw new Error('Unable to connect to server. Please check your network connection or try again.');
      }
    } else {
      if (primaryErr instanceof TypeError || primaryErr?.name === 'TypeError') {
        throw new Error('Unable to connect to server. Please check your network connection or try again.');
      }
      throw primaryErr;
    }
  }
  if (!res.ok) {
    let detail = `HTTP ${res.status}`;
    try {
      const err = await res.json();
      if (typeof err.detail === 'string') {
        detail = err.detail;
      } else if (Array.isArray(err.detail)) {
        detail = err.detail.map((d: any) => d.msg || JSON.stringify(d)).join(', ');
      } else if (err.detail && typeof err.detail === 'object') {
        detail = err.detail.msg || JSON.stringify(err.detail);
      } else {
        detail = err.message || JSON.stringify(err);
      }
    } catch {}
    throw new Error(detail);
  }
  if (res.status === 204) return undefined as T;
  return res.json() as Promise<T>;
}
