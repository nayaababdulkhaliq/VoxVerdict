/* eslint-disable react-refresh/only-export-components */
import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { api } from "../lib/api";

const Ctx = createContext(null);
export const useAuth = () => useContext(Ctx);

const read = () => { try { return localStorage.getItem("token"); } catch { return null; } };
const write = (t) => { try { if (t) localStorage.setItem("token", t); else localStorage.removeItem("token"); } catch { /* ignore */ } };

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [ready, setReady] = useState(() => !read());

  useEffect(() => {
    if (!read()) return;
    let alive = true;
    api("/auth/me")
      .then((d) => alive && setUser(d.user))
      .catch((e) => { if (e.status === 401) write(null); })
      .finally(() => alive && setReady(true));
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    const onExpired = () => { write(null); setUser(null); };
    window.addEventListener("auth:expired", onExpired);
    return () => window.removeEventListener("auth:expired", onExpired);
  }, []);

  const accept = useCallback((d) => { write(d.token); setUser(d.user); return d.user; }, []);
  const signIn = useCallback(async (form) => accept(await api("/auth/signin", { method: "POST", body: form })), [accept]);
  const signUp = useCallback(async (form) => accept(await api("/auth/signup", { method: "POST", body: form })), [accept]);
  const signOut = useCallback(() => { write(null); setUser(null); }, []);

  return <Ctx.Provider value={{ user, ready, signIn, signUp, signOut }}>{children}</Ctx.Provider>;
}