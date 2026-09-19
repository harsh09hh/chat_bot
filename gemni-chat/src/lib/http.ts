import axios, { AxiosError, type InternalAxiosRequestConfig } from "axios";

/** Backend origin. Override with VITE_API_URL in gemni-chat/.env for deployments. */
export const API_URL = ((import.meta.env.VITE_API_URL as string | undefined) ?? "http://localhost:3001").replace(
  /\/+$/,
  "",
);

export interface AuthUser {
  id: string;
  email: string;
  name: string;
}

interface SessionResponse {
  accessToken: string;
  expiresIn: number;
  user: AuthUser;
}

// The access token lives only in memory (never localStorage), so XSS can't lift it
// from storage. The refresh token is an httpOnly cookie the browser manages itself.
let accessToken: string | null = null;
let onSessionLost: (() => void) | null = null;

export const getAccessToken = () => accessToken;
export const setAccessToken = (token: string | null) => {
  accessToken = token;
};
/** Called when a refresh fails, i.e. the user must sign in again. */
export const setSessionLostHandler = (fn: (() => void) | null) => {
  onSessionLost = fn;
};

export const http = axios.create({ baseURL: API_URL, withCredentials: true });

// Auth calls go through a bare instance so they skip the interceptors below
// (a failing refresh must not try to refresh itself).
const bare = axios.create({ baseURL: API_URL, withCredentials: true });

http.interceptors.request.use((req) => {
  if (accessToken) req.headers.set("Authorization", `Bearer ${accessToken}`);
  return req;
});

/**
 * One refresh at a time: concurrent 401s (and React StrictMode's double mount) share
 * a single request, because the refresh token rotates and a second use of the same
 * token would be rejected.
 */
let refreshing: Promise<SessionResponse> | null = null;

export function refreshSession(): Promise<SessionResponse> {
  refreshing ??= bare
    .post<SessionResponse>("/api/auth/refresh")
    .then((res) => {
      accessToken = res.data.accessToken;
      return res.data;
    })
    .finally(() => {
      refreshing = null;
    });
  return refreshing;
}

type Retryable = InternalAxiosRequestConfig & { _retried?: boolean };

http.interceptors.response.use(undefined, async (error: AxiosError) => {
  const original = error.config as Retryable | undefined;
  if (error.response?.status !== 401 || !original || original._retried) throw error;

  original._retried = true;
  try {
    await refreshSession();
  } catch {
    accessToken = null;
    onSessionLost?.();
    throw error;
  }
  return http(original);
});

// ── Auth endpoints ───────────────────────────────────────────────────────────

export async function login(email: string, password: string): Promise<AuthUser> {
  const { data } = await bare.post<SessionResponse>("/api/auth/login", { email, password });
  accessToken = data.accessToken;
  return data.user;
}

export async function register(name: string, email: string, password: string): Promise<AuthUser> {
  const { data } = await bare.post<SessionResponse>("/api/auth/register", { name, email, password });
  accessToken = data.accessToken;
  return data.user;
}

export async function logout(): Promise<void> {
  try {
    await bare.post("/api/auth/logout");
  } finally {
    accessToken = null;
  }
}

/** Message to show for a failed request: the server's `error` field when it sent one. */
export function errorMessage(err: unknown, fallback = "Something went wrong"): string {
  if (axios.isAxiosError(err)) {
    const data = err.response?.data as { error?: string } | undefined;
    if (typeof data?.error === "string") return data.error;
    if (!err.response) return "Can't reach the server";
  }
  return err instanceof Error ? err.message : fallback;
}
