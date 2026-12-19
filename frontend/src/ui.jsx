import { useEffect, useRef } from 'react';
import { Check, X } from 'lucide-react';

export function Brand() {
  return <div className="brand"><span className="brand-mark"><Check size={23} strokeWidth={2.8} /></span>Todo App</div>;
}

export function Avatar({ name }) {
  const initials = name.split(/\s+/).slice(0, 2).map((word) => Array.from(word)[0]).join('').toUpperCase();
  return <span className="avatar" aria-hidden="true">{initials}</span>;
}

export function ErrorMessage({ children }) {
  return children && <p className="error-message" role="alert">{children}</p>;
}

export function Dialog({ title, description, onClose, children }) {
  const ref = useRef(null);
  useEffect(() => {
    const dialog = ref.current;
    dialog.showModal();
    return () => dialog.close();
  }, []);

  return <dialog ref={ref} className="dialog" aria-labelledby="dialog-title" onCancel={(event) => {
    event.preventDefault();
    onClose();
  }}>
    <div className="dialog-head">
      <div><h2 id="dialog-title">{title}</h2>{description && <p>{description}</p>}</div>
      <button type="button" className="icon-button" onClick={onClose} aria-label="Close dialog"><X size={20} /></button>
    </div>
    {children}
  </dialog>;
}
