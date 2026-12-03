/** Acceso casa (F3): catálogo autorizado + sesión única. */

import { getSupabase, isSupabaseConfigured } from "./client";
import type { FamilyGradeId } from "./familyAccounts";

const FP_KEY = "educolor_family_session_fp";
const REPLACED_KEY = "educolor_family_session_replaced";

export type MyFamilyAccess =
  | { ok: true; schoolId: string; gradeId: FamilyGradeId; activityIds: string[] }
  | { ok: false; message: string; activityIds: []; gradeId: null };

export type ClaimSessionResult =
  { ok: true; superseded: boolean } | { ok: false; conflict?: boolean; message: string };

function asStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((item) => (typeof item === "string" ? item : String(item ?? "")).trim())
    .filter(Boolean);
}

export function getOrCreateFamilySessionFingerprint(): string {
  if (typeof window === "undefined") return `srv-${Date.now()}`;
  try {
    const existing = window.localStorage.getItem(FP_KEY)?.trim();
    if (existing && existing.length >= 8) return existing;
    const next =
      typeof crypto !== "undefined" && "randomUUID" in crypto
        ? crypto.randomUUID()
        : `fp-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    window.localStorage.setItem(FP_KEY, next);
    return next;
  } catch {
    return `fp-${Date.now()}`;
  }
}

export async function listMyFamilyAccess(): Promise<MyFamilyAccess> {
  if (!isSupabaseConfigured()) {
    return { ok: false, message: "Supabase no está configurado.", activityIds: [], gradeId: null };
  }
  const { data, error } = await getSupabase().rpc("family_list_my_authorized_activities");
  if (error || !data) {
    console.error("[family] family_list_my_authorized_activities", error);
    return {
      ok: false,
      message: error?.message ?? "No se pudo cargar el acceso casa.",
      activityIds: [],
      gradeId: null,
    };
  }
  const raw = (typeof data === "string" ? JSON.parse(data) : data) as {
    ok?: boolean;
    message?: string;
    school_id?: string;
    grade_id?: string;
    activity_ids?: unknown;
  };
  if (!raw.ok || (raw.grade_id !== "grade-1" && raw.grade_id !== "grade-2")) {
    return {
      ok: false,
      message: raw.message ?? "No hay cuenta familia activa.",
      activityIds: [],
      gradeId: null,
    };
  }
  return {
    ok: true,
    schoolId: String(raw.school_id ?? ""),
    gradeId: raw.grade_id,
    activityIds: asStringArray(raw.activity_ids),
  };
}

export async function claimFamilySession(force = false): Promise<ClaimSessionResult> {
  if (!isSupabaseConfigured()) {
    return { ok: false, message: "Supabase no está configurado." };
  }
  const fingerprint = getOrCreateFamilySessionFingerprint();
  const { data, error } = await getSupabase().rpc("family_claim_session", {
    p_fingerprint: fingerprint,
    p_force: force,
  });
  const payload = (typeof data === "string" ? JSON.parse(data) : data) as {
    ok?: boolean;
    conflict?: boolean;
    superseded?: boolean;
    message?: string;
  } | null;
  if (error && !payload) {
    return { ok: false, message: error.message || "No se pudo validar la sesión." };
  }
  if (payload?.conflict) {
    return {
      ok: false,
      conflict: true,
      message: payload.message ?? "Ya hay una sesión activa en otro dispositivo.",
    };
  }
  if (!payload?.ok) {
    return { ok: false, message: payload?.message ?? "No se pudo validar la sesión." };
  }
  return { ok: true, superseded: Boolean(payload.superseded) };
}

export async function heartbeatFamilySession(): Promise<"ok" | "replaced" | "missing" | "error"> {
  if (!isSupabaseConfigured()) return "error";
  const fingerprint = getOrCreateFamilySessionFingerprint();
  const { data, error } = await getSupabase().rpc("family_heartbeat_session", {
    p_fingerprint: fingerprint,
  });
  if (error) return "error";
  const payload = (typeof data === "string" ? JSON.parse(data) : data) as {
    ok?: boolean;
    reason?: string;
  } | null;
  if (payload?.ok) return "ok";
  if (payload?.reason === "replaced") return "replaced";
  if (payload?.reason === "missing") return "missing";
  return "error";
}

export async function releaseFamilySession(): Promise<void> {
  if (!isSupabaseConfigured()) return;
  try {
    const fingerprint = getOrCreateFamilySessionFingerprint();
    await getSupabase().rpc("family_release_session", { p_fingerprint: fingerprint });
  } catch {
    // ignore
  }
}

export function gradeIdToNumber(gradeId: FamilyGradeId): 1 | 2 {
  return gradeId === "grade-2" ? 2 : 1;
}

/** Aviso a pantalla completa tras expulsión por sesión única (sobrevive al signOut). */
export function markFamilySessionReplacedNotice(): void {
  try {
    sessionStorage.setItem(REPLACED_KEY, "1");
  } catch {
    // ignore
  }
}

export function hasFamilySessionReplacedNotice(): boolean {
  try {
    return sessionStorage.getItem(REPLACED_KEY) === "1";
  } catch {
    return false;
  }
}

export function clearFamilySessionReplacedNotice(): void {
  try {
    sessionStorage.removeItem(REPLACED_KEY);
  } catch {
    // ignore
  }
}
