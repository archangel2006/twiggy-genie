import type { ApiErrorCode, ApiErrorPayload, UnsafeDishConflict } from '../../shared/types';

const AUTH_TOKEN_KEY = 'twiggy_auth_token';

function readStoredToken(): string | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    const raw = window.localStorage.getItem(AUTH_TOKEN_KEY);
    return raw && raw.trim().length > 0 ? raw : null;
  } catch {
    return null;
  }
}

function writeStoredToken(token: string | null): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    if (token) {
      window.localStorage.setItem(AUTH_TOKEN_KEY, token);
    } else {
      window.localStorage.removeItem(AUTH_TOKEN_KEY);
    }
  } catch {
    // ignore storage errors (e.g. privacy mode / quota)
  }
}

let memoryToken: string | null = readStoredToken();

export function getAuthToken(): string | null {
  return memoryToken;
}

export function setAuthToken(token: string | null): void {
  memoryToken = token;
  writeStoredToken(token);
}

export class ApiClientError extends Error {
  public readonly status: number;
  public readonly error_code: ApiErrorCode;
  public readonly alternatives?: ApiErrorPayload['alternatives'];
  public readonly conflicts?: UnsafeDishConflict[];

  constructor(status: number, payload: Partial<ApiErrorPayload>) {
    super(payload.message || 'Request failed.');
    this.name = 'ApiClientError';
    this.status = status;
    this.error_code = payload.error_code ?? 'VALIDATION_ERROR';
    this.alternatives = payload.alternatives;
    this.conflicts = payload.conflicts;
  }
}

export async function apiRequest<T>(
  path: string,
  options?: {
    method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
    body?: unknown;
    auth?: boolean;
  },
): Promise<T> {
  const headers: Record<string, string> = {};
  if (options?.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  const requiresAuth = options?.auth !== false;
  if (requiresAuth && memoryToken) {
    headers.Authorization = `Bearer ${memoryToken}`;
  }

  const res = await fetch(path, {
    method: options?.method ?? 'GET',
    headers,
    body: options?.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  if (res.status === 204) {
    return undefined as T;
  }

  const text = await res.text();
  let json: unknown = null;
  if (text) {
    try {
      json = JSON.parse(text);
    } catch {
      json = null;
    }
  }

  if (!res.ok) {
    if (requiresAuth && res.status === 401) {
      setAuthToken(null);
    }
    const payload = (json && typeof json === 'object' ? json : {}) as Partial<ApiErrorPayload>;
    throw new ApiClientError(res.status, payload);
  }

  return json as T;
}
