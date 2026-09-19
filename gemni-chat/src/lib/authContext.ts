import { createContext, useContext } from "react";
import type { AuthUser } from "./http";

export interface AuthState {
  /** "loading" while the first refresh (restoring a session from the cookie) is in flight. */
  status: "loading" | "authenticated" | "anonymous";
  user: AuthUser | null;
  login: (email: string, password: string) => Promise<void>;
  register: (name: string, email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
}

export const AuthContext = createContext<AuthState | null>(null);

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside <AuthProvider>");
  return ctx;
}
