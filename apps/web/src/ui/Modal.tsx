import React from 'react';
import * as Dialog from '@radix-ui/react-dialog';

export interface ModalProps {
  open: boolean;
  onClose: () => void;
  title: string;
  children?: React.ReactNode;
  /** Única linha de ações, fornecida pelo chamador. O Modal não acrescenta botões próprios. */
  footer?: React.ReactNode;
  /** Quando true, Escape, X e o fundo não fecham o modal (ex.: operação em andamento). */
  closeDisabled?: boolean;
}

/**
 * Diálogo modal sobre Radix Dialog: prende o foco, fecha com Escape e
 * gera id de título único por instância (ADR-0011, emenda).
 */
export const Modal: React.FC<ModalProps> = ({
  open,
  onClose,
  title,
  children,
  footer,
  closeDisabled = false,
}) => {
  const handleOpenChange = (next: boolean) => {
    if (!next && !closeDisabled) onClose();
  };

  return (
    <Dialog.Root open={open} onOpenChange={handleOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-overlay/50" />
        <Dialog.Content
          aria-describedby={undefined}
          onEscapeKeyDown={(e) => {
            // Escape fecha primeiro o popup aberto dentro do modal (ex.: lista do Combobox).
            const target = e.target as HTMLElement | null;
            if (target?.getAttribute?.('aria-expanded') === 'true') e.preventDefault();
          }}
          className="fixed left-1/2 top-1/2 z-50 max-h-[calc(100vh-2rem)] w-[calc(100vw-2rem)] max-w-2xl -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-xl border border-border bg-card p-6 shadow-xl"
        >
          <div className="mb-4 flex items-center justify-between">
            <Dialog.Title className="text-lg font-semibold text-primary">{title}</Dialog.Title>
            <Dialog.Close
              disabled={closeDisabled}
              aria-label="Fechar"
              className="text-muted transition-colors hover:text-text disabled:opacity-50"
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
                <line x1="18" y1="6" x2="6" y2="18" />
                <line x1="6" y1="6" x2="18" y2="18" />
              </svg>
            </Dialog.Close>
          </div>
          {children}
          {footer && <div className="mt-4 flex justify-end gap-2">{footer}</div>}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
};
