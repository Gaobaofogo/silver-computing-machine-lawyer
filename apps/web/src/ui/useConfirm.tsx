import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import * as AlertDialog from '@radix-ui/react-alert-dialog';

export interface ConfirmOptions {
  title: string;
  description?: React.ReactNode;
  /** Rótulo da ação de confirmação. Padrão: "Confirmar". */
  confirmLabel?: string;
  /** Rótulo da ação de cancelamento. Padrão: "Cancelar". */
  cancelLabel?: string;
  /** Pinta a confirmação como ação destrutiva (exclusão, remoção). */
  destructive?: boolean;
}

export type ConfirmFn = (options: ConfirmOptions) => Promise<boolean>;

const ConfirmContext = createContext<ConfirmFn | null>(null);

/**
 * Pede confirmação ao usuário e resolve true (confirmou) ou false
 * (cancelou, Escape, o provider saiu da tela). Exige <ConfirmProvider> acima na árvore.
 */
export const useConfirm = (): ConfirmFn => {
  const confirm = useContext(ConfirmContext);
  if (!confirm) throw new Error('useConfirm precisa estar dentro de <ConfirmProvider>.');
  return confirm;
};

const buttonBase = 'rounded-md px-3 py-1.5 text-sm font-medium transition-colors';

/**
 * Monta o único AlertDialog de confirmação da aplicação (ADR-0011, emenda). Um pedido
 * não sobrevive ao provider: quem o desmonta cancela a confirmação aberta.
 */
export const ConfirmProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [options, setOptions] = useState<ConfirmOptions | null>(null);
  const resolveRef = useRef<((value: boolean) => void) | null>(null);

  const settle = useCallback((value: boolean) => {
    resolveRef.current?.(value);
    resolveRef.current = null;
    setOptions(null);
  }, []);

  useEffect(() => () => resolveRef.current?.(false), []);

  const confirm = useCallback<ConfirmFn>((next) => {
    // Um novo pedido substitui um pendente, que conta como cancelado.
    resolveRef.current?.(false);
    setOptions(next);
    return new Promise<boolean>((resolve) => {
      resolveRef.current = resolve;
    });
  }, []);

  return (
    <ConfirmContext.Provider value={confirm}>
      {children}
      <AlertDialog.Root open={options !== null} onOpenChange={(open) => { if (!open) settle(false); }}>
        <AlertDialog.Portal>
          <AlertDialog.Overlay className="fixed inset-0 z-40 bg-overlay/50" />
          <AlertDialog.Content
            {...(options?.description ? {} : { 'aria-describedby': undefined })}
            className="fixed left-1/2 top-1/2 z-50 w-[calc(100vw-2rem)] max-w-md -translate-x-1/2 -translate-y-1/2 rounded-xl border border-border bg-card p-6 shadow-xl"
          >
            <AlertDialog.Title className="text-lg font-semibold text-text">{options?.title}</AlertDialog.Title>
            {options?.description && (
              <AlertDialog.Description className="mt-2 text-sm text-muted">{options.description}</AlertDialog.Description>
            )}
            <div className="mt-6 flex justify-end gap-2">
              <AlertDialog.Cancel className={`${buttonBase} border border-border text-text hover:bg-surface`}>
                {options?.cancelLabel ?? 'Cancelar'}
              </AlertDialog.Cancel>
              <AlertDialog.Action
                onClick={() => settle(true)}
                className={`${buttonBase} text-on-primary ${options?.destructive ? 'bg-error hover:bg-error/90' : 'bg-primary hover:bg-primary/90'}`}
              >
                {options?.confirmLabel ?? 'Confirmar'}
              </AlertDialog.Action>
            </div>
          </AlertDialog.Content>
        </AlertDialog.Portal>
      </AlertDialog.Root>
    </ConfirmContext.Provider>
  );
};
