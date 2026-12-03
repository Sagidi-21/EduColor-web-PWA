import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-authorization",
};

const MSG_CREDS = "No se pudo crear la cuenta. Revisa los datos.";
const MSG_DUP = "Ese email ya está en uso.";
const MSG_FORBIDDEN = "Solo el profesorado del colegio puede gestionar cuentas casa.";

type ManageAction = "create" | "activate" | "deactivate" | "remove";

type StaffClient = ReturnType<typeof createClient>;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    let body: {
      action?: string;
      schoolId?: string;
      email?: string;
      password?: string;
      gradeId?: string;
      initials?: string;
      membershipId?: string;
    };
    try {
      body = (await req.json()) as typeof body;
    } catch {
      return json({ ok: false, message: "Petición inválida." }, 400);
    }

    const action = (body.action ?? "").trim() as ManageAction;
    if (!["create", "activate", "deactivate", "remove"].includes(action)) {
      return json({ ok: false, message: "Acción no soportada." }, 400);
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
    const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
    const anonKey =
      Deno.env.get("SUPABASE_ANON_KEY") ?? Deno.env.get("SUPABASE_PUBLISHABLE_KEY") ?? "";
    if (!supabaseUrl || !serviceKey || !anonKey) {
      return json({ ok: false, message: "Servidor no configurado." }, 500);
    }

    const authHeader = req.headers.get("Authorization") ?? "";
    if (!authHeader.toLowerCase().startsWith("bearer ")) {
      return json({ ok: false, message: "No autenticado." }, 401);
    }

    const asStaff = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
      auth: { autoRefreshToken: false, persistSession: false },
    });
    const {
      data: { user },
      error: userError,
    } = await asStaff.auth.getUser();
    if (userError || !user) {
      return json({ ok: false, message: "No autenticado." }, 401);
    }

    const admin = createClient(supabaseUrl, serviceKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    if (action === "create") {
      return await handleCreate(body, asStaff, admin);
    }

    return await handleLifecycle(action, body.membershipId ?? "", asStaff, admin);
  } catch (err) {
    console.error("manage-family", err);
    return json({ ok: false, message: "No se pudo completar la operación." }, 500);
  }
});

async function handleCreate(
  body: {
    schoolId?: string;
    email?: string;
    password?: string;
    gradeId?: string;
    initials?: string;
  },
  asStaff: StaffClient,
  admin: StaffClient,
) {
  const schoolId = (body.schoolId ?? "").trim();
  const email = (body.email ?? "").trim().toLowerCase();
  const password = body.password ?? "";
  const gradeId = (body.gradeId ?? "").trim();
  const initials = normalizeInitials(body.initials ?? "");

  if (!schoolId || !email.includes("@") || password.length < 8) {
    return json({ ok: false, message: MSG_CREDS }, 400);
  }
  if (gradeId !== "grade-1" && gradeId !== "grade-2") {
    return json({ ok: false, message: "Curso no válido." }, 400);
  }
  if (!initials) {
    return json({ ok: false, message: "Iniciales: exactamente 2 letras (A–Z)." }, 400);
  }
  if (!isPasswordOk(password)) {
    return json(
      {
        ok: false,
        message:
          "La contraseña debe tener 8–24 caracteres, mayúscula, minúscula, número y un símbolo.",
      },
      400,
    );
  }

  const { data: staffOk, error: staffErr } = await asStaff.rpc("is_school_staff", {
    p_school_id: schoolId,
  });
  if (staffErr || staffOk !== true) {
    return json({ ok: false, message: MSG_FORBIDDEN }, 403);
  }

  const { data: created, error: createError } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    app_metadata: { educolor_role: "family" },
  });

  if (createError || !created.user) {
    const msg = (createError?.message ?? "").toLowerCase();
    if (
      msg.includes("already") ||
      msg.includes("registered") ||
      msg.includes("exists") ||
      msg.includes("duplicate")
    ) {
      return json({ ok: false, message: MSG_DUP }, 409);
    }
    if (msg.includes("password") || msg.includes("weak") || msg.includes("pwned")) {
      return json(
        {
          ok: false,
          message:
            "Esa contraseña es demasiado común o ha aparecido en filtraciones. Elige otra distinta.",
        },
        400,
      );
    }
    console.error("manage-family createUser", createError?.message);
    return json(
      {
        ok: false,
        message: MSG_CREDS,
        detail: (createError?.message ?? "no user").slice(0, 160),
      },
      400,
    );
  }

  const userId = created.user.id;
  const { data: reg, error: regError } = await asStaff.rpc("staff_register_family_member", {
    p_school_id: schoolId,
    p_user_id: userId,
    p_grade_id: gradeId,
    p_initials: initials,
  });

  if (regError || !reg || (reg as { ok?: boolean }).ok !== true) {
    try {
      await admin.auth.admin.deleteUser(userId);
    } catch (cleanupErr) {
      console.error("manage-family deleteUser cleanup", cleanupErr);
    }
    const detail = regError?.message ?? "register failed";
    if (detail.toLowerCase().includes("email unavailable")) {
      return json({ ok: false, message: MSG_DUP }, 409);
    }
    if (detail.toLowerCase().includes("not staff")) {
      return json({ ok: false, message: MSG_FORBIDDEN }, 403);
    }
    if (detail.toLowerCase().includes("invalid initials")) {
      return json({ ok: false, message: "Iniciales: exactamente 2 letras (A–Z)." }, 400);
    }
    console.error("staff_register_family_member", detail);
    return json(
      {
        ok: false,
        message: MSG_CREDS,
        detail: detail.slice(0, 160),
      },
      400,
    );
  }

  return json({
    ok: true,
    membership_id: (reg as { membership_id?: string }).membership_id,
    user_id: userId,
    email,
    grade_id: gradeId,
    initials,
  });
}

async function resolveFamilyTarget(asStaff: StaffClient, membershipId: string) {
  const { data, error } = await asStaff.rpc("staff_get_family_manage_target", {
    p_membership_id: membershipId,
  });
  const payload = (typeof data === "string" ? JSON.parse(data) : data) as {
    ok?: boolean;
    message?: string;
    user_id?: string;
  } | null;
  if (error || !payload?.ok || !payload.user_id) {
    return {
      ok: false as const,
      message: payload?.message ?? "Cuenta no encontrada.",
      detail: (error?.message ?? payload?.message ?? "rpc").slice(0, 160),
    };
  }
  return { ok: true as const, userId: payload.user_id };
}

async function handleLifecycle(
  action: "activate" | "deactivate" | "remove",
  membershipIdRaw: string,
  asStaff: StaffClient,
  admin: StaffClient,
) {
  const membershipId = membershipIdRaw.trim();
  if (!membershipId) {
    return json({ ok: false, message: "Revisa los datos." }, 400);
  }

  if (action === "activate" || action === "deactivate") {
    const active = action === "activate";
    const { data, error: rpcError } = await asStaff.rpc("staff_set_family_active", {
      p_membership_id: membershipId,
      p_active: active,
    });
    const payload = (typeof data === "string" ? JSON.parse(data) : data) as {
      ok?: boolean;
      message?: string;
      user_id?: string;
    } | null;

    if (rpcError || !payload?.ok || !payload.user_id) {
      return json(
        {
          ok: false,
          message: active
            ? "No se pudo activar la cuenta casa."
            : "No se pudo desactivar la cuenta casa.",
          detail: (rpcError?.message ?? payload?.message ?? "rpc").slice(0, 160),
        },
        400,
      );
    }

    if (active) {
      const { error: unbanError } = await admin.auth.admin.updateUserById(payload.user_id, {
        ban_duration: "none",
      });
      if (unbanError) {
        console.error("manage-family unban", unbanError.message);
        return json(
          {
            ok: false,
            message:
              "Se marcó activa en el colegio, pero no se pudo desbloquear el login. Inténtalo de nuevo.",
            detail: unbanError.message.slice(0, 160),
          },
          400,
        );
      }
    } else {
      const { error: banError } = await admin.auth.admin.updateUserById(payload.user_id, {
        ban_duration: "87600h",
      });
      if (banError) {
        console.error("manage-family ban", banError.message);
        return json(
          {
            ok: false,
            message:
              "Se desactivó en el colegio, pero no se pudo cerrar el acceso Auth. Inténtalo de nuevo.",
            detail: banError.message.slice(0, 160),
          },
          400,
        );
      }
    }

    return json({ ok: true });
  }

  // remove: localizar → ban → borrar membresía/autorizaciones → deleteUser
  const target = await resolveFamilyTarget(asStaff, membershipId);
  if (!target.ok) {
    return json({ ok: false, message: target.message, detail: target.detail }, 400);
  }

  const { error: banBeforeRemoveError } = await admin.auth.admin.updateUserById(target.userId, {
    ban_duration: "87600h",
  });
  if (banBeforeRemoveError) {
    console.error("manage-family ban before remove", banBeforeRemoveError.message);
    return json(
      {
        ok: false,
        message: "No se pudo cerrar la sesión de la cuenta casa. Inténtalo de nuevo.",
        detail: banBeforeRemoveError.message.slice(0, 160),
      },
      400,
    );
  }

  const { data: remData, error: remErr } = await asStaff.rpc("staff_remove_family_member", {
    p_membership_id: membershipId,
  });
  const remPayload = (typeof remData === "string" ? JSON.parse(remData) : remData) as {
    ok?: boolean;
    message?: string;
  } | null;
  if (remErr || !remPayload?.ok) {
    return json(
      {
        ok: false,
        message: "Se cerró el acceso, pero no se pudo quitar del colegio.",
        detail: (remErr?.message ?? remPayload?.message ?? "rpc").slice(0, 160),
      },
      400,
    );
  }

  const { error: delUserError } = await admin.auth.admin.deleteUser(target.userId);
  if (delUserError) {
    console.error("manage-family deleteUser", delUserError.message);
    return json(
      {
        ok: false,
        message:
          "Se quitó del colegio, pero no se pudo borrar la cuenta Auth. Contacta con soporte.",
        detail: delUserError.message.slice(0, 160),
      },
      400,
    );
  }

  return json({ ok: true });
}

function isPasswordOk(value: string): boolean {
  if (value.length < 8 || value.length > 24) return false;
  if (!/[a-z]/.test(value)) return false;
  if (!/[A-Z]/.test(value)) return false;
  if (!/[0-9]/.test(value)) return false;
  if (!/[^A-Za-z0-9]/.test(value)) return false;
  return true;
}

function normalizeInitials(raw: string): string | null {
  const letters = raw
    .trim()
    .toUpperCase()
    .replace(/[^A-Z]/g, "");
  if (letters.length !== 2) return null;
  return letters;
}

function json(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}
