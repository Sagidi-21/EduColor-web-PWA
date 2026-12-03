import { getSupabase, isSupabaseConfigured } from "./client";
import { isAuthEmailValid, isAuthPasswordValid, sanitizeEmailInput } from "./formLimits";

export type FamilyGradeId = "grade-1" | "grade-2";

export interface FamilyAccountRow {
  membership_id: string;
  user_id: string;
  email: string | null;
  /** Chip de 2 letras (referencia interna; p. ej. iniciales del niño). */
  initials: string | null;
  /** Color único de chip en el colegio (#RRGGBB). */
  avatar_color: string | null;
  grade_id: FamilyGradeId;
  is_active: boolean;
  created_at: string;
}

/** Normaliza iniciales de chip familia: exactamente 2 letras A–Z. */
export function normalizeFamilyInitials(raw: string): string | null {
  const letters = raw
    .trim()
    .toUpperCase()
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/[^A-Z]/g, "");
  if (letters.length !== 2) return null;
  return letters;
}

export type CreateFamilyResult =
  | { ok: true; email: string; gradeId: FamilyGradeId; membershipId?: string }
  | { ok: false; message: string };

export type ListFamilyResult =
  { ok: true; accounts: FamilyAccountRow[] } | { ok: false; message: string; accounts: [] };

export interface FamilyAuthorizationRow {
  authorization_id: string;
  user_id: string;
  email: string | null;
  activity_id: string;
  grade_id: FamilyGradeId;
  created_at: string;
}

export type ListFamilyAuthResult =
  | { ok: true; authorizations: FamilyAuthorizationRow[] }
  | { ok: false; message: string; authorizations: [] };

export type AssignFamilyResult =
  | { ok: true; inserted: number; already: number; invalidUsers: number }
  | { ok: false; message: string };

export type RevokeFamilyResult = { ok: true; deleted: number } | { ok: false; message: string };

export type ManageFamilyResult = { ok: true } | { ok: false; message: string; detail?: string };

function asArray<T>(value: unknown): T[] {
  if (Array.isArray(value)) return value as T[];
  if (typeof value === "string") {
    try {
      const parsed: unknown = JSON.parse(value);
      return Array.isArray(parsed) ? (parsed as T[]) : [];
    } catch {
      return [];
    }
  }
  return [];
}

export async function listFamilyAccounts(schoolId: string): Promise<ListFamilyResult> {
  if (!isSupabaseConfigured()) {
    return { ok: false, message: "Supabase no está configurado.", accounts: [] };
  }
  const { data, error } = await getSupabase().rpc("staff_list_family_accounts", {
    p_school_id: schoolId,
  });
  if (error || !data) {
    console.error("[family] staff_list_family_accounts", error);
    return {
      ok: false,
      message: error?.message
        ? `No se pudieron cargar las cuentas: ${error.message}`
        : "No se pudieron cargar las cuentas casa.",
      accounts: [],
    };
  }
  const raw =
    typeof data === "string"
      ? (JSON.parse(data) as { ok?: boolean; accounts?: unknown })
      : (data as { ok?: boolean; accounts?: unknown });
  const accounts = asArray<FamilyAccountRow>(raw.accounts)
    .filter((row) => row.grade_id === "grade-1" || row.grade_id === "grade-2")
    .map((row) => {
      const colorRaw = (row.avatar_color ?? "").trim().toUpperCase();
      const avatar_color = /^#[0-9A-F]{6}$/.test(colorRaw) ? colorRaw : null;
      return {
        ...row,
        initials: normalizeFamilyInitials(row.initials ?? "") ?? null,
        avatar_color,
      };
    });
  return { ok: true, accounts };
}

export async function createFamilyAccount(input: {
  schoolId: string;
  email: string;
  password: string;
  gradeId: FamilyGradeId;
  initials: string;
}): Promise<CreateFamilyResult> {
  if (!isSupabaseConfigured()) {
    return { ok: false, message: "Supabase no está configurado." };
  }
  const email = sanitizeEmailInput(input.email).trim().toLowerCase();
  if (!isAuthEmailValid(email)) {
    return { ok: false, message: "Email no válido." };
  }
  if (!isAuthPasswordValid(input.password)) {
    return {
      ok: false,
      message:
        "La contraseña debe tener 8–24 caracteres, mayúscula, minúscula, número y un símbolo.",
    };
  }
  if (input.gradeId !== "grade-1" && input.gradeId !== "grade-2") {
    return { ok: false, message: "Curso no válido." };
  }
  const initials = normalizeFamilyInitials(input.initials);
  if (!initials) {
    return { ok: false, message: "Iniciales: exactamente 2 letras (A–Z)." };
  }

  const { data, error } = await getSupabase().functions.invoke("manage-family", {
    body: {
      action: "create",
      schoolId: input.schoolId,
      email,
      password: input.password,
      gradeId: input.gradeId,
      initials,
    },
  });

  const payload = data as {
    ok?: boolean;
    message?: string;
    membership_id?: string;
    grade_id?: string;
  } | null;

  if (error && !payload) {
    return { ok: false, message: error.message || "No se pudo crear la cuenta." };
  }
  if (!payload?.ok) {
    return { ok: false, message: payload?.message ?? "No se pudo crear la cuenta." };
  }
  return {
    ok: true,
    email,
    gradeId: input.gradeId,
    membershipId: payload.membership_id,
  };
}

export async function listFamilyAuthorizations(schoolId: string): Promise<ListFamilyAuthResult> {
  if (!isSupabaseConfigured()) {
    return { ok: false, message: "Supabase no está configurado.", authorizations: [] };
  }
  const { data, error } = await getSupabase().rpc("staff_list_family_authorizations", {
    p_school_id: schoolId,
  });
  if (error || !data) {
    console.error("[family] staff_list_family_authorizations", error);
    return {
      ok: false,
      message: error?.message
        ? `No se pudieron cargar las asignaciones: ${error.message}`
        : "No se pudieron cargar las asignaciones.",
      authorizations: [],
    };
  }
  const raw =
    typeof data === "string"
      ? (JSON.parse(data) as { ok?: boolean; authorizations?: unknown })
      : (data as { ok?: boolean; authorizations?: unknown });
  const authorizations = asArray<FamilyAuthorizationRow>(raw.authorizations).filter(
    (row) => Boolean(row.activity_id) && (row.grade_id === "grade-1" || row.grade_id === "grade-2"),
  );
  return { ok: true, authorizations };
}

export async function assignFamilyActivities(input: {
  schoolId: string;
  userIds: string[];
  activityIds: string[];
}): Promise<AssignFamilyResult> {
  if (!isSupabaseConfigured()) {
    return { ok: false, message: "Supabase no está configurado." };
  }
  const userIds = [...new Set(input.userIds.filter(Boolean))];
  const activityIds = [...new Set(input.activityIds.map((id) => id.trim()).filter(Boolean))];
  if (userIds.length === 0) {
    return { ok: false, message: "Selecciona al menos un email." };
  }
  if (activityIds.length === 0) {
    return { ok: false, message: "Selecciona al menos un ejercicio." };
  }

  const { data, error } = await getSupabase().rpc("staff_assign_family_activities", {
    p_school_id: input.schoolId,
    p_user_ids: userIds,
    p_activity_ids: activityIds,
  });

  const payload = (typeof data === "string" ? JSON.parse(data) : data) as {
    ok?: boolean;
    message?: string;
    inserted?: number;
    already?: number;
    invalid_users?: number;
  } | null;

  if (error && !payload) {
    return { ok: false, message: error.message || "No se pudo asignar." };
  }
  if (!payload?.ok) {
    return { ok: false, message: payload?.message ?? "No se pudo asignar." };
  }
  return {
    ok: true,
    inserted: Number(payload.inserted ?? 0),
    already: Number(payload.already ?? 0),
    invalidUsers: Number(payload.invalid_users ?? 0),
  };
}

export async function revokeFamilyActivities(input: {
  schoolId: string;
  userIds: string[];
  activityIds: string[];
}): Promise<RevokeFamilyResult> {
  if (!isSupabaseConfigured()) {
    return { ok: false, message: "Supabase no está configurado." };
  }
  const userIds = [...new Set(input.userIds.filter(Boolean))];
  const activityIds = [...new Set(input.activityIds.map((id) => id.trim()).filter(Boolean))];
  if (userIds.length === 0 || activityIds.length === 0) {
    return { ok: false, message: "Nada que revocar." };
  }

  const { data, error } = await getSupabase().rpc("staff_revoke_family_activities", {
    p_school_id: input.schoolId,
    p_user_ids: userIds,
    p_activity_ids: activityIds,
  });

  const payload = (typeof data === "string" ? JSON.parse(data) : data) as {
    ok?: boolean;
    message?: string;
    deleted?: number;
  } | null;

  if (error && !payload) {
    return { ok: false, message: error.message || "No se pudo revocar." };
  }
  if (!payload?.ok) {
    return { ok: false, message: payload?.message ?? "No se pudo revocar." };
  }
  return { ok: true, deleted: Number(payload.deleted ?? 0) };
}

async function invokeManageFamily(
  action: "activate" | "deactivate" | "remove",
  membershipId: string,
): Promise<ManageFamilyResult> {
  if (!isSupabaseConfigured()) {
    return { ok: false, message: "Supabase no está configurado." };
  }
  const id = membershipId.trim();
  if (!id) {
    return { ok: false, message: "Cuenta no válida." };
  }

  const { data, error } = await getSupabase().functions.invoke("manage-family", {
    body: { action, membershipId: id },
  });

  const payload = data as { ok?: boolean; message?: string; detail?: string } | null;
  if (error && !payload) {
    return { ok: false, message: error.message || "No se pudo completar la operación." };
  }
  if (!payload?.ok) {
    return {
      ok: false,
      message: payload?.message ?? "No se pudo completar la operación.",
      detail: payload?.detail,
    };
  }
  return { ok: true };
}

export function setFamilyAccountActive(
  membershipId: string,
  active: boolean,
): Promise<ManageFamilyResult> {
  return invokeManageFamily(active ? "activate" : "deactivate", membershipId);
}

export function removeFamilyAccount(membershipId: string): Promise<ManageFamilyResult> {
  return invokeManageFamily("remove", membershipId);
}
