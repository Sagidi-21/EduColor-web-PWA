import welcomeBgUrl from "../../assets/welcome-bg.png";
import "./FamiliasScreen.css";

/**
 * Popup a pantalla completa: la cuenta entró en otro dispositivo.
 * Se muestra desde AppShell tras el signOut para no perderse en el ErrorBoundary.
 */
export function FamilySessionClosedNotice({ onDismiss }: { onDismiss: () => void }) {
  return (
    <div
      className="fam-session-gate"
      style={{ backgroundImage: `url(${welcomeBgUrl})` }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="fam-session-closed-title"
    >
      <div className="fam-session-gate__card">
        <h2 id="fam-session-closed-title" className="fam-session-gate__title">
          Sesión cerrada
        </h2>
        <p className="fam-session-gate__desc">
          Has iniciado sesión con esta cuenta en otro dispositivo o navegador. Por eso esta sesión
          se ha cerrado. Puedes volver a entrar desde aquí cuando quieras; la otra sesión seguirá
          activa.
        </p>
        <div className="fam-session-gate__actions">
          <button type="button" className="fam-session-gate__btn-primary" onClick={onDismiss}>
            Entendido
          </button>
        </div>
      </div>
    </div>
  );
}
