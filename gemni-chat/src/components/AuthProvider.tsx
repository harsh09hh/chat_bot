import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { AuthContext, type AuthState } from "../lib/authContext";
import * as api from "../lib/http";

export default function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<AuthState["status"]>("loading");
  const [user, setUser] = useState<api.AuthUser | null>(null);

  // On load, the httpOnly refresh cookie (if any) is exchanged for an access token,
  // which is how a page reload keeps you signed in without storing a token in JS.
  useEffect(() => {
    let cancelled = false;
    api
      .refreshSession()
      .then((session) => {
        if (cancelled) return;
        setUser(session.user);
        setStatus("authenticated");
      })
      .catch(() => {
        if (!cancelled) setStatus("anonymous");
      });

    // A refresh that fails mid-session (expired or revoked) drops back to the login screen.
    api.setSessionLostHandler(() => {
      setUser(null);
      setStatus("anonymous");
    });
    return () => {
      cancelled = true;
      api.setSessionLostHandler(null);
    };
  }, []);

  const login = useCallback(async (email: string, password: string) => {
    setUser(await api.login(email, password));
    setStatus("authenticated");
  }, []);

  const register = useCallback(async (name: string, email: string, password: string) => {
    setUser(await api.register(name, email, password));
    setStatus("authenticated");
  }, []);

  const logout = useCallback(async () => {
    try {
      await api.logout();
    } finally {
      setUser(null);
      setStatus("anonymous");
    }
  }, []);

  const value = useMemo(() => ({ status, user, login, register, logout }), [status, user, login, register, logout]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
