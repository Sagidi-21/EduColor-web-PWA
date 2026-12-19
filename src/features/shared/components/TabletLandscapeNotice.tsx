import { useEffect, useRef, useState, type JSX } from "react";

import "./TabletLandscapeNotice.css";

const TABLET_PORTRAIT_QUERY =
  "(orientation: portrait) and (min-width: 600px) and (max-width: 1279px)";

function readTabletPortrait(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }
  return window.matchMedia(TABLET_PORTRAIT_QUERY).matches;
}

/**
 * Aviso bloqueante: en tablet la app se usa en horizontal.
 * No se cierra con el botón; desaparece al volver a horizontal.
 */
export function TabletLandscapeNotice(): JSX.Element | null {
  const [blocked, setBlocked] = useState(readTabletPortrait);
  const buttonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (typeof window.matchMedia !== "function") return;

    const media = window.matchMedia(TABLET_PORTRAIT_QUERY);
    const sync = () => setBlocked(media.matches);
    sync();

    media.addEventListener("change", sync);
    window.addEventListener("resize", sync);
    window.addEventListener("orientationchange", sync);
    return () => {
      media.removeEventListener("change", sync);
      window.removeEventListener("resize", sync);
      window.removeEventListener("orientationchange", sync);
    };
  }, []);

  useEffect(() => {
    if (!blocked) return;
    buttonRef.current?.focus();
  }, [blocked]);

  if (!blocked) return null;

  return (
    <div
      className="tablet-landscape-gate"
      role="dialog"
      aria-modal="true"
      aria-labelledby="tablet-landscape-title"
      aria-describedby="tablet-landscape-desc"
    >
      <div className="tablet-landscape-gate__card">
        <h2 id="tablet-landscape-title" className="tablet-landscape-gate__title">
          Pon la tablet en horizontal
        </h2>
        <p id="tablet-landscape-desc" className="tablet-landscape-gate__desc">
          EduColor se usa con la tablet girada. Gírala para continuar.
        </p>
        <button ref={buttonRef} type="button" className="tablet-landscape-gate__btn">
          Girar la tablet
        </button>
      </div>
    </div>
  );
}
