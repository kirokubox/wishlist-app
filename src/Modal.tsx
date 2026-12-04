import { ReactNode, useEffect } from "react";
import { IconButton } from "./ui";

// ---------- モーダル ----------

export function Modal({ title, onClose, onDirtyClose, dirty = false, children, actions }: { title: string; onClose: () => void; onDirtyClose?: () => void; dirty?: boolean; children: ReactNode; actions?: ReactNode }) {
  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, []);
  const requestClose = () => dirty ? onDirtyClose?.() : onClose();
  return (
    <div className="modal-backdrop" onClick={requestClose}>
      <div className="modal-panel" role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()}>
        <div className="sheet-handle" aria-hidden="true" />
        <div className="modal-head">
          <h2>{title}</h2>
          {actions && <div className="modal-actions">{actions}</div>}
          <IconButton icon="x" label="閉じる" onClick={requestClose} />
        </div>
        <div className="modal-body">{children}</div>
      </div>
    </div>
  );
}
