import { useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from "react";
import logoUrl from "../../assets/splash-logo.png";
import defaultSchoolBgUrl from "../../assets/demo-school-exterior.jpg";
import grade1Icon from "../../assets/course-preview/mochila.png";
import grade2Icon from "../../assets/course-preview/cuaderno.png";
import pizarraModeIcon from "../../assets/course-preview/pantalla.png";
import generadorModeIcon from "../../assets/course-preview/generador.png";
import { getAulaLabel, useClassProfile } from "../../core/context/ClassProfileContext";
import { useSchoolAuth } from "../../core/context/SchoolAuthContext";
import { OWNER_AVATAR_COLOR, avatarTextColor } from "../shared/teacherAvatar";
import "./HomeScreen.css";

/** Tilt 3D al estilo EduApps (fx-tilt): la tarjeta se inclina hacia atrás según el ratón. */
function setCardTilt(el: HTMLButtonElement, clientX: number, clientY: number) {
  const rect = el.getBoundingClientRect();
  if (rect.width < 2 || rect.height < 2) return;
  const px = (clientX - rect.left) / rect.width;
  const py = (clientY - rect.top) / rect.height;
  const ry = (px - 0.5) * 12;
  const rx = (0.5 - py) * 14;
  el.style.setProperty("--rx", `${rx.toFixed(2)}deg`);
  el.style.setProperty("--ry", `${ry.toFixed(2)}deg`);
}

function resetCardTilt(el: HTMLButtonElement) {
  el.style.setProperty("--rx", "0deg");
  el.style.setProperty("--ry", "0deg");
}

export type AppView =
  "home" | "configuration" | "profesorado" | "familias" | "mathematics" | "generator" | "mascota";
const modes: readonly {
  id: AppView;
  label: string;
  description: string;
  icon: string;
  color: string;
  /** Si true, no se muestra a cuentas family (D-041). */
  staffOnly?: boolean;
}[] = [
  {
    id: "mathematics",
    label: "Pizarra Digital",
    description: "Actividades interactivas para clase",
    icon: pizarraModeIcon,
    color: "#eab308",
  },
  {
    id: "generator",
    label: "Generador de Fichas",
    description: "Crea ejercicios imprimibles",
    icon: generadorModeIcon,
    color: "#16a34a",
    staffOnly: true,
  },
];

/** Preview rama: solo cursos con contenido (1º y 2º). Color/hover propios + icono flotante. */
const gradeMetadata: Record<1 | 2, { color: string; light: string; icon: string; age: string }> = {
  1: { color: "#2563eb", light: "#dbeafe", icon: grade1Icon, age: "6-7 años" },
  2: { color: "#7c3aed", light: "#ede9fe", icon: grade2Icon, age: "7-8 años" },
};

export function HomeScreen({
  onNavigate,
  onOpenSchoolAccess,
  demoMode = false,
  onExitDemo,
  onBackToAdmin,
}: {
  onNavigate: (view: AppView) => void;
  onOpenSchoolAccess?: () => void;
  demoMode?: boolean;
  onExitDemo?: () => void;
  /** Admin en modo OW: volver a la Central. */
  onBackToAdmin?: () => void;
}) {
  const { aulas, setActiveAula } = useClassProfile();
  const {
    primarySchool,
    session,
    loading: authLoading,
    schoolBootstrapError,
    retrySchoolBootstrap,
    signOut,
    isOwner,
    schoolRole,
    familyGradeId,
    avatarColor,
    avatarInitials,
  } = useSchoolAuth();
  const isFamily = schoolRole === "family";
  const headerAvatarBg = isOwner ? OWNER_AVATAR_COLOR : (avatarColor ?? "#2563EB");
  const headerAvatarFg = avatarTextColor(headerAvatarBg);
  const visibleModes = modes.filter((mode) => !(isFamily && mode.staffOnly));
  const visibleAulas =
    isFamily && familyGradeId
      ? aulas.filter((aula) => aula.grade === (familyGradeId === "grade-2" ? 2 : 1))
      : aulas;
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [bootstrapBusy, setBootstrapBusy] = useState(false);
  const selectedIdEffective =
    selectedId && visibleAulas.some((aula) => aula.id === selectedId)
      ? selectedId
      : isFamily
        ? (visibleAulas[0]?.id ?? null)
        : selectedId;
  const selected = visibleAulas.find((aula) => aula.id === selectedIdEffective);
  // Nombre del colegio; nunca el copy de alta de owner en la cabecera del docente.
  const schoolLabel = demoMode
    ? "Modo DEMO"
    : (primarySchool?.name ?? (session && authLoading ? "Cargando colegio…" : "EduColor"));
  const selectAula = (id: string) => {
    setSelectedId(id);
    setActiveAula(id);
  };
  const retryBootstrap = async () => {
    setBootstrapBusy(true);
    try {
      await retrySchoolBootstrap();
    } finally {
      setBootstrapBusy(false);
    }
  };
  return (
    <div
      className={`home${demoMode ? " home--demo" : ""}`}
      style={
        {
          "--home-bg-image": `url(${
            demoMode ? defaultSchoolBgUrl : (primarySchool?.background_url ?? defaultSchoolBgUrl)
          })`,
        } as CSSProperties
      }
    >
      <header className="home__header">
        <div className="home__logo-area">
          <img className="home__logo-img" src={logoUrl} alt="Logo del colegio" />
          <div className="home__title-area">
            <h1 className="home__app-name">EduColor</h1>
            <p className="home__school-name">
              {schoolLabel}
              {!demoMode && !session && onOpenSchoolAccess ? (
                <>
                  {" · "}
                  <button
                    type="button"
                    className="home__school-access-link"
                    onClick={onOpenSchoolAccess}
                  >
                    Acceso colegio
                  </button>
                </>
              ) : null}
            </p>
          </div>
        </div>
        <div className="home__header-right">
          {onBackToAdmin ? (
            <button type="button" className="home__exit-demo" onClick={onBackToAdmin}>
              ← Central admin
            </button>
          ) : null}
          {demoMode && onExitDemo ? (
            <button type="button" className="home__exit-demo" onClick={onExitDemo}>
              Salir al registro
            </button>
          ) : !isFamily ? (
            <div className="home__settings">
              <button
                type="button"
                className="home__settings-gear"
                aria-label="Configuración"
                onClick={() => onNavigate("configuration")}
              >
                ⚙️
              </button>
              <div className="home__settings-tooltip">Temas, clases y ajustes</div>
            </div>
          ) : null}
        </div>
      </header>
      {!demoMode && session && schoolBootstrapError ? (
        <div className="home__auth-alert" role="alert">
          <p className="home__auth-alert-text">{schoolBootstrapError}</p>
          <div className="home__auth-alert-actions">
            <button
              type="button"
              className="home__auth-alert-btn"
              disabled={bootstrapBusy}
              onClick={() => void retryBootstrap()}
            >
              {bootstrapBusy ? "Reintentando…" : "Reintentar"}
            </button>
            <button
              type="button"
              className="home__auth-alert-btn home__auth-alert-btn--ghost"
              disabled={bootstrapBusy}
              onClick={() => void signOut()}
            >
              Cerrar sesión
            </button>
          </div>
        </div>
      ) : null}
      <main className="home__main">
        <section className="home__section">
          <h2 className="home__section-title home__section-title--class">
            ¿Con qué clase trabajamos hoy?
          </h2>
          <p className="home__preview-banner" role="note">
            Vista previa · tarjetas de curso (rama feature/course-cards-preview)
          </p>
          <div className="home__grade-grid">
            {visibleAulas.map((aula) => {
              const meta = gradeMetadata[aula.grade as 1 | 2];
              if (!meta) return null;
              const fullLabel = getAulaLabel(aula, aulas);
              const sameGradeCount = visibleAulas.filter(
                (item) => item.grade === aula.grade,
              ).length;
              const subtitle = sameGradeCount === 1 ? "Primaria" : aula.letter;
              return (
                <button
                  key={aula.id}
                  type="button"
                  className={`grade-card grade-card--tilt ${selectedIdEffective === aula.id ? "grade-card--selected" : ""}`}
                  aria-label={fullLabel}
                  style={
                    {
                      "--grade-color": meta.color,
                      "--grade-color-hover": `${meta.color}99`,
                      "--grade-color-light": meta.light,
                      "--rx": "0deg",
                      "--ry": "0deg",
                    } as React.CSSProperties
                  }
                  onPointerMove={(e: ReactPointerEvent<HTMLButtonElement>) => {
                    setCardTilt(e.currentTarget, e.clientX, e.clientY);
                  }}
                  onPointerLeave={(e: ReactPointerEvent<HTMLButtonElement>) => {
                    resetCardTilt(e.currentTarget);
                  }}
                  onClick={() => selectAula(aula.id)}
                >
                  <span className="grade-card__sheen" aria-hidden />
                  <span className="grade-card__icon-wrap" aria-hidden>
                    <img className="grade-card__icon" src={meta.icon} alt="" draggable={false} />
                  </span>
                  <span className="grade-card__title">
                    <span className="grade-card__num">{aula.grade}º</span>
                    <span className="grade-card__label">{subtitle}</span>
                  </span>
                  <span className="grade-card__age">{meta.age}</span>
                  {selectedIdEffective === aula.id && <span className="grade-card__check">✓</span>}
                </button>
              );
            })}
          </div>
        </section>
        <section className="home__section">
          <h2 className={`home__section-title ${!selected ? "home__section-title--muted" : ""}`}>
            {selected
              ? `¿Qué hacemos con ${getAulaLabel(selected, aulas)}?`
              : "← Selecciona una clase primero"}
          </h2>
          <div className="home__mode-grid">
            {visibleModes.map((mode) => {
              const blocked = !selected;
              return (
                <button
                  key={mode.id}
                  type="button"
                  className={`mode-card mode-card--tilt ${blocked ? "mode-card--dimmed" : ""}`}
                  style={
                    {
                      "--mode-color": mode.color,
                      "--mode-color-hover": `${mode.color}99`,
                      "--rx": "0deg",
                      "--ry": "0deg",
                    } as React.CSSProperties
                  }
                  disabled={blocked}
                  onPointerMove={(e: ReactPointerEvent<HTMLButtonElement>) => {
                    if (blocked) return;
                    setCardTilt(e.currentTarget, e.clientX, e.clientY);
                  }}
                  onPointerLeave={(e: ReactPointerEvent<HTMLButtonElement>) => {
                    resetCardTilt(e.currentTarget);
                  }}
                  onClick={() => {
                    if (selectedIdEffective) selectAula(selectedIdEffective);
                    onNavigate(mode.id);
                  }}
                >
                  <span className="mode-card__sheen" aria-hidden />
                  <span className="mode-card__icon-wrap" aria-hidden>
                    <img className="mode-card__icon" src={mode.icon} alt="" draggable={false} />
                  </span>
                  <span className="mode-card__label">{mode.label}</span>
                  <span className="mode-card__desc">{mode.description}</span>
                  <span className="mode-card__check">✓</span>
                </button>
              );
            })}
          </div>
        </section>
      </main>
      <footer className="home__footer">
        <span className="home__footer-copy">Software educativo · {schoolLabel}</span>
        {!demoMode && session ? (
          <div className="home__footer-session">
            <span
              className="home__avatar"
              style={{ backgroundColor: headerAvatarBg, color: headerAvatarFg }}
              title={avatarInitials || "Usuario"}
              aria-label={`Sesión ${avatarInitials || "activa"}`}
            >
              {avatarInitials || "?"}
            </span>
            <button type="button" className="home__sign-out" onClick={() => void signOut()}>
              Cerrar Sesión
            </button>
          </div>
        ) : null}
      </footer>
    </div>
  );
}
