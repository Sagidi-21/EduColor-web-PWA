import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import welcomeBgUrl from "../../assets/welcome-bg.png";
import { useSchoolAuth } from "../../core/context/SchoolAuthContext";
import {
  claimFamilySession,
  heartbeatFamilySession,
  markFamilySessionReplacedNotice,
} from "../../platform/supabase/familyAccess";
import { FamilySessionClosedNotice } from "./FamilySessionClosedNotice";
import "./FamiliasScreen.css";

/** Comprueba cada 15s; el primer tick es inmediato. En pestaña oculta el navegador retrasa timers. */
const HEARTBEAT_MS = 15_000;

/**
 * Sesión única para cuentas family (D-041 F3).
 * Si hay otra sesión, pide confirmación; si te sustituyen, cierra amablemente.
 */
export function FamilySessionGate({ children }: { children: ReactNode }) {
  const { schoolRole, session, loading } = useSchoolAuth();
  if (loading || schoolRole !== "family" || !session) {
    return <>{children}</>;
  }
  return <FamilySessionGateInner key={session.user.id}>{children}</FamilySessionGateInner>;
}

function FamilySessionGateInner({ children }: { children: ReactNode }) {
  const { signOut } = useSchoolAuth();
  const [ready, setReady] = useState(false);
  const [conflict, setConflict] = useState(false);
  const [busy, setBusy] = useState(false);
  const [kicked, setKicked] = useState(false);
  const [error, setError] = useState("");
  const startedRef = useRef(false);
  const closingRef = useRef(false);
  const signOutRef = useRef(signOut);
  const claimRef = useRef<(force: boolean) => Promise<void>>(async () => undefined);

  const claim = useCallback(async (force: boolean) => {
    setBusy(true);
    setError("");
    const result = await claimFamilySession(force);
    setBusy(false);
    if (result.ok) {
      setConflict(false);
      setReady(true);
      return;
    }
    if (result.conflict) {
      setConflict(true);
      setReady(false);
      return;
    }
    setError(result.message);
    setReady(false);
  }, []);

  useEffect(() => {
    signOutRef.current = signOut;
    claimRef.current = claim;
  }, [signOut, claim]);

  useEffect(() => {
    if (startedRef.current) return;
    startedRef.current = true;
    void claim(false);
  }, [claim]);

  useEffect(() => {
    if (!ready || conflict || kicked) return;

    let cancelled = false;
    let inFlight = false;

    const tick = () => {
      if (cancelled || closingRef.current || inFlight) return;
      if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
      inFlight = true;
      void heartbeatFamilySession()
        .then((status) => {
          if (cancelled || closingRef.current) return;
          if (status === "replaced") {
            closingRef.current = true;
            markFamilySessionReplacedNotice();
            setKicked(true);
            setReady(false);
            void signOutRef.current();
            return;
          }
          if (status === "missing") {
            void claimRef.current(true);
          }
        })
        .finally(() => {
          inFlight = false;
        });
    };

    tick();
    const id = window.setInterval(tick, HEARTBEAT_MS);
    const onResume = () => {
      if (document.visibilityState === "visible") tick();
    };
    document.addEventListener("visibilitychange", onResume);
    window.addEventListener("focus", onResume);

    return () => {
      cancelled = true;
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", onResume);
      window.removeEventListener("focus", onResume);
    };
  }, [ready, conflict, kicked]);

  if (kicked) {
    return <FamilySessionClosedNotice onDismiss={() => void signOut()} />;
  }

  if (conflict) {
    return (
      <div className="fam-session-gate" style={{ backgroundImage: `url(${welcomeBgUrl})` }}>
        <div className="fam-session-gate__card">
          <h2 className="fam-session-gate__title">Solo una sesión a la vez</h2>
          <p className="fam-session-gate__desc">
            Esta cuenta casa ya está abierta en otro dispositivo o navegador. Si pulsas{" "}
            <strong>Continuar aquí</strong>, la otra sesión se cerrará en unos segundos.
          </p>
          {error ? (
            <p className="fam-session-gate__error" role="alert">
              {error}
            </p>
          ) : null}
          <div className="fam-session-gate__actions">
            <button
              type="button"
              className="fam-session-gate__btn-primary"
              disabled={busy}
              onClick={() => void claim(true)}
            >
              {busy ? "Entrando…" : "Continuar aquí"}
            </button>
            <button
              type="button"
              className="fam-session-gate__btn-secondary"
              disabled={busy}
              onClick={() => void signOut()}
            >
              Cancelar
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (!ready) {
    return (
      <div className="fam-session-gate" style={{ backgroundImage: `url(${welcomeBgUrl})` }}>
        <p className="fam-session-gate__muted">Comprobando sesión…</p>
      </div>
    );
  }

  return <>{children}</>;
}
