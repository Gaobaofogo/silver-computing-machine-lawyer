import React from 'react';
import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import { buttonClassName } from './Button';

export interface ActionMenuItem {
  key: string;
  label: string;
  onSelect: () => void;
  disabled?: boolean;
}

export interface ActionMenuProps {
  /** Texto visível do gatilho, seguido de "▾". */
  label: string;
  /**
   * Nome acessível quando precisa dizer mais que o texto visível (ex.: "Gerar Documento para Maria"
   * nas linhas de lista). Deve conter `label` (WCAG 2.5.3, rótulo no nome).
   */
  ariaLabel?: string;
  /** Ícone decorativo antes do texto; o indicador de "trabalhando" toma o lugar dele quando `busy`. */
  icon?: React.ReactNode;
  /** Título do grupo no topo do menu; não é item nem recebe foco. */
  heading?: string;
  items: ActionMenuItem[];
  /** Mostra o indicador de "trabalhando" e `aria-busy`; o gatilho continua focável. */
  busy?: boolean;
}

/** O conteúdo do menu (sem o gatilho), como os hooks de domínio o entregam a cada linha ou página. */
export type ActionMenuContent = Pick<ActionMenuProps, 'label' | 'icon' | 'heading' | 'items' | 'busy'>;

// Igual ao `Button variant="outline"`, com ícone, texto e "▾" lado a lado; não quebra linha na tabela.
const TRIGGER_CLASS = buttonClassName('outline', 'inline-flex min-h-8 items-center justify-center gap-2 whitespace-nowrap');

const Spinner: React.FC = () => (
  <span
    data-testid="action-menu-spinner"
    aria-hidden="true"
    className="h-4 w-4 animate-spin rounded-full border-2 border-muted border-t-primary"
  />
);

// O menu vive dentro de linhas clicáveis (DataTable): nada que aconteça nele chega à linha.
// O conteúdo vai para um portal, mas os eventos React sobem pela árvore de componentes.
const stop = (e: React.SyntheticEvent) => e.stopPropagation();

/**
 * Menu de ações (padrão WAI-ARIA menu button) sobre Radix Dropdown Menu:
 * Enter/Espaço/↓ abrem, setas navegam, Escape fecha e devolve o foco ao gatilho.
 */
export const ActionMenu: React.FC<ActionMenuProps> = ({ label, ariaLabel, icon, heading, items, busy = false }) => (
  <span className="inline-flex" onClick={stop} onKeyDown={stop}>
    <DropdownMenu.Root modal={false}>
      <DropdownMenu.Trigger
        type="button"
        aria-label={ariaLabel}
        aria-busy={busy}
        className={TRIGGER_CLASS}
      >
        {busy ? <Spinner /> : icon}
        {label}
        <span aria-hidden="true">▾</span>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align="end"
          sideOffset={4}
          collisionPadding={8}
          className="z-50 min-w-[12rem] rounded-md border border-border bg-card p-1 text-sm text-text shadow-lg"
        >
          {heading && (
            <DropdownMenu.Label className="px-2 py-1.5 text-xs font-semibold text-muted">{heading}</DropdownMenu.Label>
          )}
          {items.map((item) => (
            <DropdownMenu.Item
              key={item.key}
              disabled={item.disabled}
              onSelect={item.onSelect}
              className="flex min-h-8 cursor-pointer select-none items-center rounded px-2 py-1.5 outline-none data-[highlighted]:bg-primary/10 data-[disabled]:cursor-not-allowed data-[disabled]:opacity-50"
            >
              {item.label}
            </DropdownMenu.Item>
          ))}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  </span>
);
