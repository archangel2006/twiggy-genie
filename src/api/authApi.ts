import type {
  AuthCredentialsPayload,
  SafetyEvent,
  SignupPayload,
  UnsafeDishConflict,
  UserProfile,
} from '../../shared/types';
import { ApiClientError, apiRequest, getAuthToken, setAuthToken } from './httpClient';

interface AuthResponse {
  token: string;
  expires_at: string;
  user: UserProfile;
}

export async function signup(payload: SignupPayload): Promise<UserProfile> {
  const res = await apiRequest<AuthResponse>('/api/auth/signup', {
    method: 'POST',
    body: payload,
    auth: false,
  });
  setAuthToken(res.token);
  return res.user;
}

export async function login(payload: AuthCredentialsPayload): Promise<UserProfile> {
  const res = await apiRequest<AuthResponse>('/api/auth/login', {
    method: 'POST',
    body: payload,
    auth: false,
  });
  setAuthToken(res.token);
  return res.user;
}

export async function getMe(): Promise<UserProfile | null> {
  if (!getAuthToken()) return null;
  try {
    const res = await apiRequest<{ user: UserProfile }>('/api/me');
    return res.user;
  } catch (err) {
    if (err instanceof ApiClientError && err.status === 401) {
      setAuthToken(null);
    }
    return null;
  }
}

export async function updateMe(
  updates: Partial<UserProfile> & { removeConflicting?: boolean },
): Promise<UserProfile> {
  const res = await apiRequest<{
    user: UserProfile;
    conflicting_items: UnsafeDishConflict[];
    removed_dish_ids: string[];
  }>('/api/me', {
    method: 'PATCH',
    body: updates,
  });
  return res.user;
}

export async function getSafetyEvents(limit = 50): Promise<SafetyEvent[]> {
  if (!getAuthToken()) return [];
  const res = await apiRequest<{ events: SafetyEvent[] }>(
    `/api/me/safety-events?limit=${encodeURIComponent(String(limit))}`,
  );
  return res.events;
}

export async function logout(): Promise<void> {
  if (getAuthToken()) {
    await apiRequest<{ ok: boolean }>('/api/auth/logout', {
      method: 'POST',
    }).catch(() => undefined);
  }
  setAuthToken(null);
}
