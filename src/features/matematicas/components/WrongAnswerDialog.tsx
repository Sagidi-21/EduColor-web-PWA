import { ActionButtons, type ActionButtonsProps } from "./ActivityActionButtons";
import "./WrongAnswerDialog.css";

export interface WrongAnswerDialogProps extends ActionButtonsProps {
  /** Si false, no se monta (misma API que un condicional en el padre). */
  open?: boolean;
  /** Título opcional sobre los botones. */
  title?: string;
  titleId?: string;
}

/**
 * Popup centrado para fallo: bloquea el ejercicio y muestra Reintentar / Siguiente.
 * El padre debe tener `position: relative` y ocupar el viewport de la actividad.
 */
export function WrongAnswerDialog({
  open = true,
  title = "¡Inténtalo de nuevo!",
  titleId = "wrong-answer-title",
  onRetry,
  onNext,
  retryLabel,
  nextLabel,
  className,
}: WrongAnswerDialogProps): JSX.Element | null {
  if (!open) return null;

  return (
    <div className="wrong-answer-dialog__overlay">
      <div
        className="wrong-answer-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby={title ? titleId : undefined}
      >
        {title ? (
          <p id={titleId} className="wrong-answer-dialog__title">
            {title}
          </p>
        ) : null}
        <ActionButtons
          onRetry={onRetry}
          onNext={onNext}
          retryLabel={retryLabel}
          nextLabel={nextLabel}
          className={className}
        />
      </div>
    </div>
  );
}
