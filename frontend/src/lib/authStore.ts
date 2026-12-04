/**
 * Who is signed in. The server checks the password and issues a session token; the browser keeps only that
 * token and the public profile, never a password. Every API call sends the token (see api.ts).
 */
import { create } from "zustand";
import { useUI } from "./store";

export type AuthRole = "citizen" | "engineer" | "commissioner";

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  phone?: string | null;
  role: AuthRole;
  department?: string | null;
  /** the view chosen at sign-in (staff may sign in to the engineer or commissioner view) */
  view?: AuthRole;
}

export const SESSION_KEY = "infrapath.session.v1";
type Session = { token: string; user: AuthUser };
type Result = { ok: true; user: AuthUser } | { ok: false; error: string };

function load(): Session | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    const s = raw ? (JSON.parse(raw) as Session) : null;
    return s?.token && s.user ? s : null;
  } catch {
    return null;
  }
}

export function sessionToken(): string | null {
  return useAuthStore.getState().token;
}

async function call(path: string, body?: unknown, token?: string | null): Promise<any> {
  let res: Response;
  try {
    res = await fetch(`/api/auth${path}`, {
      method: body === undefined ? "GET" : "POST",
      headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new Error("The InfraPath server is not reachable.");
  }
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(typeof j.detail === "string" ? j.detail : `${res.status} ${res.statusText}`), { status: res.status });
  return j;
}

interface AuthState {
  token: string | null;
  user: AuthUser | null;
  login: (email: string, password: string, portal?: "citizen" | "authority", role?: AuthRole) => Promise<Result>;
  registerCitizen: (name: string, email: string, phone: string, password: string) => Promise<Result>;
  requestPasswordReset: (email: string) => Promise<{ ok: true; message: string } | { ok: false; error: string }>;
  /** Ask the server whether the stored session is still good; signs out locally if not. */
  check: () => Promise<void>;
  logout: () => Promise<void>;
  /** The server refused the token: forget it. */
  expire: () => void;
}

const start = load();

export const useAuthStore = create<AuthState>((set, get) => {
  const open = (s: Session): Result => {
    localStorage.setItem(SESSION_KEY, JSON.stringify(s));
    set({ token: s.token, user: s.user });
    useUI.getState().setRole(s.user.view ?? s.user.role);
    return { ok: true, user: s.user };
  };
  const forget = () => {
    localStorage.removeItem(SESSION_KEY);
    set({ token: null, user: null });
  };
  return {
    token: start?.token ?? null,
    user: start?.user ?? null,
    login: async (email, password, portal, role) => {
      try {
        return open(await call("/login", { email, password, portal, role }));
      } catch (e) {
        return { ok: false, error: (e as Error).message };
      }
    },
    registerCitizen: async (name, email, phone, password) => {
      try {
        return open(await call("/register", { name, email, phone, password }));
      } catch (e) {
        return { ok: false, error: (e as Error).message };
      }
    },
    requestPasswordReset: async (email) => {
      try {
        const r = await call("/forgot", { email });
        return { ok: true, message: r.message };
      } catch (e) {
        return { ok: false, error: (e as Error).message };
      }
    },
    check: async () => {
      const t = get().token;
      if (!t) return;
      try {
        const r = await call("/me", undefined, t);
        const user = { ...r.user, view: get().user?.view ?? r.user.role };
        localStorage.setItem(SESSION_KEY, JSON.stringify({ token: t, user }));
        set({ user });
      } catch (e) {
        if ((e as { status?: number }).status === 401) forget();
      }
    },
    logout: async () => {
      const t = get().token;
      forget();
      if (t) await call("/logout", {}, t).catch(() => {});
    },
    expire: forget,
  };
});
