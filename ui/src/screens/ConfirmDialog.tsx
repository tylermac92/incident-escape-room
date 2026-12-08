// A modal confirmation on the native <dialog>: focus moves in, Tab stays inside, Escape cancels.
import { useEffect, useRef, type ReactNode } from "react";

export function ConfirmDialog({ title, confirmLabel, cancelLabel, onConfirm, onCancel, children }: {
  title: string; confirmLabel: string; cancelLabel: string; onConfirm: () => void; onCancel: () => void; children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog ref={ref} className="confirm" aria-labelledby="confirm-title" onCancel={(e) => { e.preventDefault(); onCancel(); }}>
      <h2 id="confirm-title">{title}</h2>
      {children}
      <div className="confirm-buttons">
        <button type="button" onClick={onCancel}>{cancelLabel}</button>
        <button type="button" className="primary" onClick={onConfirm}>{confirmLabel}</button>
      </div>
    </dialog>
  );
}
