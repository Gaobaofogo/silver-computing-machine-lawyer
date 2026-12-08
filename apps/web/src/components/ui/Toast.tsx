import React from 'react';

export interface ToastProps {
  message: string;
  /** Chamado pelo botão "Fechar". */
  onClose?: () => void;
}

export const Toast: React.FC<ToastProps> = ({ message, onClose }) => (
  <div className="fixed top-0 left-0 right-0 bottom-0 z-50 flex items-center justify-center p-4 pointer-events-none" role="status" aria-live="polite">
    <div className="bg-[var(--color-systemFill)] rounded-xl border border-[var(--color-quaternaryLabel)] shadow-xl w-full max-w-sm text-center p-4 pointer-events-auto">
      <p className="text-sm text-[var(--color-secondaryLabel)] mb-3">{message}</p>
      <button type="button" onClick={onClose} className="rounded-md px-3 py-1.5 text-sm font-medium border border-[var(--color-quaternaryLabel)] text-[var(--color-secondaryLabel)] hover:bg-[var(--color-secondaryLabel)]/5 transition-colors">
        Fechar
      </button>
    </div>
  </div>
);