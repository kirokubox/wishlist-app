import { ReactNode, useEffect, useRef } from "react";
import { IconButton } from "./ui";

// ---------- モーダル ----------

export function Modal({ title, onClose, onDirtyClose, dirty = false, children, actions }: { title: string; onClose: () => void; onDirtyClose?: () => void; dirty?: boolean; children: ReactNode; actions?: ReactNode }) {
  // 文字を打ったかは ref で持つ（state にすると、最初の1文字の input の途中で描き直しが起き、打った文字が消えていた）
  const typed = useRef(false);
  useEffect(() => {
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, []);
  const requestClose = () => dirty && typed.current ? onDirtyClose?.() : onClose();
  return (
    <div className="modal-backdrop" onClick={requestClose}>
      <div className="modal-panel" role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()} onInputCapture={(e) => {
        const target = e.target;
        if (target instanceof HTMLTextAreaElement || (target instanceof HTMLInputElement && ["text", "number", "search"].includes(target.type))) typed.current = true;
      }}>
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
