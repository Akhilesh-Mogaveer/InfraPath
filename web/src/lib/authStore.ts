import { create } from "zustand";
import { useUI } from "./store";

export type AuthRole = "citizen" | "engineer" | "commissioner";

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  phone?: string;
  role: AuthRole;
  department?: string;
}

interface StoredAccount extends AuthUser {
  password: string;
}

const AUTH_USER_KEY = "infrapath.auth.user.v1";
const AUTH_ACCOUNTS_KEY = "infrapath.auth.accounts.v1";

const SEED_ACCOUNTS: StoredAccount[] = [
  {
    id: "USR-CIT-01",
    name: "Rohan Prabhu",
    email: "citizen@infrapath.demo",
    password: "password123",
    role: "citizen",
  },
  {
    id: "USR-ENG-01",
    name: "R. Kulkarni",
    email: "engineer@infrapath.demo",
    password: "password123",
    role: "engineer",
    department: "Roads & Highways Department",
  },
  {
    id: "USR-COM-01",
    name: "Commissioner Office",
    email: "commissioner@infrapath.demo",
    password: "password123",
    role: "commissioner",
    department: "Municipal Corporation HQ",
  },
];

function loadAccounts(): StoredAccount[] {
  try {
    const raw = localStorage.getItem(AUTH_ACCOUNTS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as StoredAccount[];
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
  } catch {
    /* ignore */
  }
  return SEED_ACCOUNTS;
}

function loadCurrentUser(): AuthUser | null {
  try {
    const raw = localStorage.getItem(AUTH_USER_KEY);
    if (raw) return JSON.parse(raw) as AuthUser;
  } catch {
    /* ignore */
  }
  return null;
}

interface AuthState {
  user: AuthUser | null;
  accounts: StoredAccount[];
  login: (email: string, password: string, expectedGroup?: "citizen" | "authority", preferredRole?: AuthRole) => { ok: true; user: AuthUser } | { ok: false; error: string };
  registerCitizen: (name: string, email: string, phone: string, password: string) => { ok: true; user: AuthUser } | { ok: false; error: string };
  requestPasswordReset: (email: string) => { ok: true; message: string } | { ok: false; error: string };
  logout: () => void;
}

export const useAuthStore = create<AuthState>((set, get) => ({
  user: loadCurrentUser(),
  accounts: loadAccounts(),

  login: (email, password, expectedGroup, preferredRole) => {
    const cleanEmail = email.trim().toLowerCase();
    const acc = get().accounts.find((a) => a.email.toLowerCase() === cleanEmail);
    if (!acc) {
      return { ok: false, error: "No account found with that email address." };
    }
    if (acc.password !== password) {
      return { ok: false, error: "Incorrect password. Please try again." };
    }
    if (expectedGroup === "citizen" && acc.role !== "citizen") {
      return { ok: false, error: "This account is an Authority account. Please use Authority Login." };
    }
    if (expectedGroup === "authority" && acc.role === "citizen") {
      return { ok: false, error: "Citizen accounts cannot access the Authority Portal. Use Citizen Login." };
    }

    const finalRole: AuthRole =
      expectedGroup === "authority" && preferredRole && preferredRole !== "citizen"
        ? preferredRole
        : acc.role;

    const user: AuthUser = {
      id: acc.id,
      name: acc.name,
      email: acc.email,
      role: finalRole,
      department: acc.department,
    };

    try {
      localStorage.setItem(AUTH_USER_KEY, JSON.stringify(user));
    } catch {
      /* ignore */
    }
    useUI.getState().setRole(finalRole);
    set({ user });
    return { ok: true, user };
  },

  registerCitizen: (name, email, phone, password) => {
    const cleanEmail = email.trim().toLowerCase();
    if (get().accounts.some((a) => a.email.toLowerCase() === cleanEmail)) {
      return { ok: false, error: "An account with this email already exists." };
    }
    const created: StoredAccount = {
      id: `USR-CIT-${Math.floor(100 + Math.random() * 899)}`,
      name: name.trim(),
      email: cleanEmail,
      phone: phone.trim(),
      password,
      role: "citizen",
    };
    const nextAccounts = [...get().accounts, created];
    const user: AuthUser = { id: created.id, name: created.name, email: created.email, phone: created.phone, role: "citizen" };
    try {
      localStorage.setItem(AUTH_ACCOUNTS_KEY, JSON.stringify(nextAccounts));
      localStorage.setItem(AUTH_USER_KEY, JSON.stringify(user));
    } catch {
      /* ignore */
    }
    useUI.getState().setRole("citizen");
    set({ accounts: nextAccounts, user });
    return { ok: true, user };
  },

  requestPasswordReset: (email) => {
    const cleanEmail = email.trim().toLowerCase();
    const exists = get().accounts.some((a) => a.email.toLowerCase() === cleanEmail);
    if (!exists) {
      return { ok: false, error: "No registered account matches this email address." };
    }
    return {
      ok: true,
      message: `Simulated reset link sent to ${cleanEmail}. (Demo password remains "password123".)`,
    };
  },

  logout: () => {
    try {
      localStorage.removeItem(AUTH_USER_KEY);
    } catch {
      /* ignore */
    }
    set({ user: null });
  },
}));
