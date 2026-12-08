import React, { useEffect } from 'react';

export interface ModalProps {
  open: boolean;
  onClose: () => void;
  title?: string;
  children?: React.ReactNode;
  className?: string;
  /** Quando true, Cancelar, X e o fundo não fecham o modal (ex.: operação em andamento). */
  closeDisabled?: boolean;
}

export const Modal: React.FC<ModalProps> = ({
  open,
  onClose,
  title = '',
  children = '',
  className = '',
  closeDisabled = false,
}) => {
  const requestClose = () => {
    if (!closeDisabled) onClose();
  };

  useEffect(() => {
    if (!open || closeDisabled) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [open, closeDisabled, onClose]);

  useEffect(() => {
    if (open) {
      document.body.style.overflow = 'hidden';
    }
    return () => {
      document.body.style.overflow = '';
    };
  }, [open]);

  if (!open) return null;

  return (
    <div className={`fixed inset-0 z-50 flex items-center justify-center p-4 overflow-y-auto ${className}`} role="dialog" aria-modal="true" aria-labelledby={title ? 'modal-title' : undefined}>
      <div className="fixed inset-0 bg-black/50 z-40" onClick={requestClose} aria-hidden="true" />
      <div className="bg-[var(--color-systemFill)] rounded-xl border border-[var(--color-quaternaryLabel)] shadow-xl w-full max-w-2xl p-6 relative z-50">
        {title && (
          <div className="flex items-center justify-between mb-4">
            <h2 id="modal-title" className="text-lg font-semibold text-[var(--color-primary)]">{title}</h2>
            <button
              type="button"
              onClick={requestClose}
              disabled={closeDisabled}
              aria-label="Fechar"
              className="text-[var(--color-secondaryLabel)] hover:text-[var(--color-label)] transition-colors"
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <line x1="18" y1="6" x2="6" y2="18" />
                <line x1="6" y1="6" x2="18" y2="18" />
              </svg>
            </button>
          </div>
        )}
        {children}
        <div className="flex justify-end gap-2 mt-4">
          <button type="button" onClick={requestClose} disabled={closeDisabled} className="rounded-md px-3 py-1.5 text-sm font-medium border border-[var(--color-quaternaryLabel)] text-[var(--color-secondaryLabel)] hover:bg-[var(--color-secondaryLabel)]/5 transition-colors">
            Cancelar
          </button>
        </div>
      </div>
    </div>
  );
};