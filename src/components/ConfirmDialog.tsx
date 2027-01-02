import { useLayoutEffect, useRef } from "react";
import { useT } from "../i18n.ts";

export interface Confirmation {
  title: string;
  message: string;
  action: string;
  detail?: string;
  cancelLabel?: string;
  allowDismiss?: boolean;
  save?: () => Promise<boolean>;
}

export default function ConfirmDialog({
  prompt,
  onChoose,
}: {
  prompt: Confirmation;
  onChoose: (confirmed: boolean | Promise<boolean>) => void;
}) {
  const ref = useRef<HTMLDialogElement>(null),
    t = useT();
  const save = prompt.save;
  // Close before removal so the browser returns focus to the invoking dialog.
  useLayoutEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => {
      if (dialog?.open) dialog.close();
    };
  }, []);
  return (
    <dialog
      ref={ref}
      className="close-tab-dialog"
      aria-labelledby="confirm-title"
      aria-describedby="confirm-message"
      onKeyDown={(event) => {
        if (event.key === "Escape" && prompt.allowDismiss === false) {
          event.preventDefault();
          event.stopPropagation();
        }
      }}
      onCancel={(event) => {
        event.preventDefault();
        if (prompt.allowDismiss !== false) onChoose(false);
      }}
    >
      <h2 id="confirm-title">{t(prompt.title)}</h2>
      <p id="confirm-message">{t(prompt.message)}</p>
      {prompt.detail && <p className="confirm-detail">{prompt.detail}</p>}
      <div className="close-tab-actions">
        <button type="button" autoFocus onClick={() => onChoose(false)}>
          {t(prompt.cancelLabel || "Cancel")}
        </button>
        {save && (
          <button
            type="button"
            className="save-first"
            onClick={() => onChoose(save())}
          >
            {t("Save and continue")}
          </button>
        )}
        <button
          type="button"
          className={save ? "confirm-action discard-action" : "confirm-action"}
          onClick={() => onChoose(true)}
        >
          {t(prompt.action)}
        </button>
      </div>
    </dialog>
  );
}
