/**
 * Toast — avisos não bloqueantes no canto da tela, sobre Radix Toast.
 *
 * `<ToastProvider>` é montado uma vez na raiz do app; telas chamam
 * `useToast().success(msg)` / `useToast().error(msg)` após mutações.
 * Erros de validação de campo continuam inline no formulário.
 */
import React, { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react';
import * as RadixToast from '@radix-ui/react-toast';

export type ToastTone = 'success' | 'error';

export interface ToastApi {
  success: (message: string) => void;
  error: (message: string) => void;
}

interface ToastItem {
  id: number;
  tone: ToastTone;
  message: string;
}

const ToastContext = createContext<ToastApi | null>(null);

const TONE_CLASSES: Record<ToastTone, string> = {
  success: 'text-success border-success/30',
  error: 'text-error border-error/30',
};

export interface ToastProviderProps {
  children: React.ReactNode;
  /** Tempo em ms até o aviso sumir sozinho. Padrão: 5000. */
  duration?: number;
}

export const ToastProvider: React.FC<ToastProviderProps> = ({ children, duration = 5000 }) => {
  const [items, setItems] = useState<ToastItem[]>([]);
  const nextId = useRef(0);

  const push = useCallback((tone: ToastTone, message: string) => {
    const id = nextId.current++;
    setItems((prev) => [...prev, { id, tone, message }]);
  }, []);

  const close = useCallback((id: number) => {
    setItems((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const api = useMemo<ToastApi>(
    () => ({
      success: (message) => push('success', message),
      error: (message) => push('error', message),
    }),
    [push],
  );

  return (
    <ToastContext.Provider value={api}>
      <RadixToast.Provider duration={duration} label="Notificação" swipeDirection="right">
        {children}
        {items.map((t) => (
          <RadixToast.Root
            key={t.id}
            open
            onOpenChange={(open) => { if (!open) close(t.id); }}
            type={t.tone === 'error' ? 'foreground' : 'background'}
            data-tone={t.tone}
            className={`flex items-start gap-3 rounded-lg border bg-card p-3 text-sm shadow-lg ${TONE_CLASSES[t.tone]}`}
          >
            <RadixToast.Description className="flex-1">{t.message}</RadixToast.Description>
            <RadixToast.Close aria-label="Fechar" className="rounded px-1 text-muted hover:text-text">
              ×
            </RadixToast.Close>
          </RadixToast.Root>
        ))}
        <RadixToast.Viewport
          label="Notificações ({hotkey})"
          className="fixed bottom-0 right-0 z-50 m-0 flex w-full max-w-sm list-none flex-col gap-2 p-4 outline-none"
        />
      </RadixToast.Provider>
    </ToastContext.Provider>
  );
};

/** Avisos de sucesso/erro. Exige `<ToastProvider>` acima na árvore. */
export const useToast = (): ToastApi => {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast deve ser usado dentro de <ToastProvider>.');
  return ctx;
};
