"use client";
import { useEffect, useId, useRef } from "react";
import { Icon } from "./icon";

export type Confirmation = {
  title: string;
  description: string;
  actionLabel: string;
  onConfirm: () => void;
};

export function ConfirmDialog({
  confirmation,
  onClose,
}: {
  confirmation: Confirmation;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const title = useId();
  const description = useId();

  useEffect(() => {
    const element = dialog.current;
    const previous = document.activeElement;
    element?.showModal();
    cancel.current?.focus();
    return () => {
      element?.close();
      if (previous instanceof HTMLElement) previous.focus();
    };
  }, []);

  return (
    <dialog
      ref={dialog}
      className="confirm-dialog"
      aria-labelledby={title}
      aria-describedby={description}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
    >
      <span className="icon-well danger">
        <Icon name="alert" />
      </span>
      <h2 id={title}>{confirmation.title}</h2>
      <p id={description}>{confirmation.description}</p>
      <div className="dialog-actions">
        <button ref={cancel} className="button secondary" type="button" onClick={onClose}>
          キャンセル
        </button>
        <button
          className="button destructive"
          type="button"
          onClick={() => {
            onClose();
            confirmation.onConfirm();
          }}
        >
          {confirmation.actionLabel}
        </button>
      </div>
    </dialog>
  );
}
