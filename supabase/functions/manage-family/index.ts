import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-authorization",
};

const MSG_CREDS = "No se pudo crear la cuenta. Revisa los datos.";
const MSG_DUP = "Ese email ya está en uso.";
const MSG_FORBIDDEN = "Solo el profesorado del colegio puede crear cuentas casa.";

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
    };
    try {
      body = (await req.json()) as typeof body;
    } catch {
      return json({ ok: false, message: "Petición inválida." }, 400);
    }

    const action = (body.action ?? "").trim();
    if (action !== "create") {
      return json({ ok: false, message: "Acción no soportada." }, 400);
    }

    const schoolId = (body.schoolId ?? "").trim();
    const email = (body.email ?? "").trim().toLowerCase();
    const password = body.password ?? "";
    const gradeId = (body.gradeId ?? "").trim();

    if (!schoolId || !email.includes("@") || password.length < 8) {
      return json({ ok: false, message: MSG_CREDS }, 400);
    }
    if (gradeId !== "grade-1" && gradeId !== "grade-2") {
      return json({ ok: false, message: "Curso no válido." }, 400);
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

    const { data: staffOk, error: staffErr } = await asStaff.rpc("is_school_staff", {
      p_school_id: schoolId,
    });
    if (staffErr || staffOk !== true) {
      return json({ ok: false, message: MSG_FORBIDDEN }, 403);
    }

    const admin = createClient(supabaseUrl, serviceKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    // Unicidad global: Auth rechaza emails duplicados; createUser → mensaje amable.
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
      return json({
        ok: false,
        message: MSG_CREDS,
        detail: (createError?.message ?? "no user").slice(0, 160),
      }, 400);
    }

    const userId = created.user.id;
    const { data: reg, error: regError } = await asStaff.rpc("staff_register_family_member", {
      p_school_id: schoolId,
      p_user_id: userId,
      p_grade_id: gradeId,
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
      console.error("staff_register_family_member", detail);
      return json({
        ok: false,
        message: MSG_CREDS,
        detail: detail.slice(0, 160),
      }, 400);
    }

    return json({
      ok: true,
      membership_id: (reg as { membership_id?: string }).membership_id,
      user_id: userId,
      email,
      grade_id: gradeId,
    });
  } catch (err) {
    console.error("manage-family", err);
    return json({ ok: false, message: "No se pudo completar la operación." }, 500);
  }
});

function isPasswordOk(value: string): boolean {
  if (value.length < 8 || value.length > 24) return false;
  if (!/[a-z]/.test(value)) return false;
  if (!/[A-Z]/.test(value)) return false;
  if (!/[0-9]/.test(value)) return false;
  if (!/[^A-Za-z0-9]/.test(value)) return false;
  return true;
}

function json(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}
