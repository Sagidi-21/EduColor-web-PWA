import type { ReactNode } from "react";
import "./ActivityCelebration.css";

export interface ActivityCelebrationProps {
  /** Texto del aviso. Por defecto el estándar de pizarra. */
  children?: ReactNode;
  /**
   * `popup` (default): tarjeta centrada sobre el viewport de la actividad (overlay).
   * `overlay`: anclado arriba-centro del contenedor posicionado (legado).
   * `inline`: en el flujo del layout, sin absolute.
   */
  variant?: "popup" | "overlay" | "inline";
  className?: string;
}

/**
 * Feedback visual de acierto compartido para ejercicios de pizarra.
 * Misma tipografía/color/animación que el antiguo `.ops__celebration`.
 */
export function ActivityCelebration({
  children = "¡Correcto! ⭐",
  variant = "popup",
  className = "",
}: ActivityCelebrationProps): JSX.Element {
  const textClasses = [
    "activity-celebration",
    variant === "inline" ? "activity-celebration--inline" : "",
    variant === "popup" ? "activity-celebration--popup-card" : "",
    className,
  ]
    .filter(Boolean)
    .join(" ");

  const message = (
    <div className={textClasses} role="status" aria-live="polite">
      {children}
    </div>
  );

  if (variant === "popup") {
    return <div className="activity-celebration-popup">{message}</div>;
  }

  return message;
}
