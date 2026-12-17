import React, { useState } from 'react';
import * as RadixTabs from '@radix-ui/react-tabs';

export interface TabItem {
  id: string;
  label: string;
  content?: React.ReactNode;
  /** Aba visível mas não selecionável. */
  disabled?: boolean;
}

export interface TabsProps {
  /** Nome acessível da lista de abas. */
  label?: string;
  tabs: TabItem[];
  /** Aba ativa (modo controlado). */
  value?: string;
  /** Aba ativa inicial (modo não controlado); padrão: a primeira. */
  defaultValue?: string;
  onValueChange?: (id: string) => void;
  className?: string;
}

/**
 * Abas acessíveis (Radix Tabs): só o painel ativo é renderizado; setas,
 * Home e End movem entre as abas.
 */
export const Tabs = React.forwardRef<HTMLDivElement, TabsProps>(
  ({ label, tabs, value, defaultValue, onValueChange, className = '' }, ref) => {
    const [internal, setInternal] = useState(defaultValue ?? tabs[0]?.id);
    const active = value ?? internal;

    const select = (id: string) => {
      if (id === active) return;
      if (value === undefined) setInternal(id);
      onValueChange?.(id);
    };

    return (
      <RadixTabs.Root ref={ref} className={className} value={active} onValueChange={select}>
        <RadixTabs.List aria-label={label} className="flex gap-2 border-b border-border">
          {tabs.map((tab) => (
            <RadixTabs.Trigger
              key={tab.id}
              value={tab.id}
              disabled={tab.disabled}
              // Radix ativa no mousedown; o click garante o mesmo efeito para
              // quem dispara só click (ex.: fireEvent.click nos testes).
              onClick={() => { if (!tab.disabled) select(tab.id); }}
              className="-mb-px disabled:cursor-not-allowed disabled:opacity-50 border-b-2 border-transparent px-3 py-2 text-sm font-medium text-muted transition-colors hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary data-[state=active]:border-primary data-[state=active]:text-primary"
            >
              {tab.label}
            </RadixTabs.Trigger>
          ))}
        </RadixTabs.List>
        {tabs.filter((tab) => !tab.disabled).map((tab) => (
          <RadixTabs.Content
            key={tab.id}
            value={tab.id}
            className="mt-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
          >
            {tab.content}
          </RadixTabs.Content>
        ))}
      </RadixTabs.Root>
    );
  },
);

Tabs.displayName = 'Tabs';
