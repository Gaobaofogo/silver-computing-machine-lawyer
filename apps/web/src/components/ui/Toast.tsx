import React from 'react';

export interface ToastProps {
  message: string;
}

export const Toast: React.FC<ToastProps> = ({ message }) => (
  <div className="fixed top-0 left-0 right-0 bottom-0 z-50 flex items-center justify-center p-4" role="status" aria-live="polite">
    <div className="bg-white rounded-lg shadow-md w-full max-w-sm text-center p-3 border border-border dark:border-muted">
      <p className="text-xs text-muted mb-1">{message}</p>
      <button onClick={() => {}} className="rounded-md px-3 py-1.5 text-sm font-medium border border-text text-text hover:bg-text/10">
        Fechar
      </button>
    </div>
  </div>
);