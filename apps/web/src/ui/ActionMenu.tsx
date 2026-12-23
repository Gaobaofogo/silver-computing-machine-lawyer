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
  /** Nome acessível do gatilho; no gatilho `button` também é o texto visível. */
  label: string;
  /** `icon`: botão "⋮" só com nome acessível (linhas de lista); `button`: botão com texto e "▾". */
  trigger: 'icon' | 'button';
  /** Título do grupo no topo do menu; não é item nem recebe foco. */
  heading?: string;
  items: ActionMenuItem[];
  /** Mostra o indicador de "trabalhando" e `aria-busy`; o gatilho continua focável. */
  busy?: boolean;
}

/** O conteúdo do menu (sem o gatilho), como os hooks de domínio o entregam a cada linha ou página. */
export type ActionMenuContent = Pick<ActionMenuProps, 'heading' | 'items' | 'busy'>;

const TRIGGER_BASE =
  'inline-flex items-center justify-center gap-2 rounded-md text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary';

const TRIGGER_CLASS: Record<ActionMenuProps['trigger'], string> = {
  // 32×32 px: acima do alvo mínimo de 24×24 (WCAG 2.2 AA).
  icon: `${TRIGGER_BASE} h-8 w-8 text-text hover:bg-primary/5 data-[state=open]:bg-primary/5`,
  // Igual ao `Button variant="outline"`, com o "▾" ao lado do texto.
  button: buttonClassName('outline', 'inline-flex min-h-8 items-center justify-center gap-2'),
};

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
export const ActionMenu: React.FC<ActionMenuProps> = ({ label, trigger, heading, items, busy = false }) => (
  <span className="inline-flex" onClick={stop} onKeyDown={stop}>
    <DropdownMenu.Root modal={false}>
      <DropdownMenu.Trigger
        type="button"
        aria-label={trigger === 'icon' ? label : undefined}
        aria-busy={busy}
        className={TRIGGER_CLASS[trigger]}
      >
        {busy && <Spinner />}
        {trigger === 'icon' ? (
          !busy && <span aria-hidden="true" className="text-lg leading-none">⋮</span>
        ) : (
          <>
            {label}
            <span aria-hidden="true">▾</span>
          </>
        )}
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
