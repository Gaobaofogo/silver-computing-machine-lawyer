import React, { useState } from 'react';

export interface TabsProps {
  tabs: Array<{
    id: string;
    label: string;
    content?: React.ReactNode;
  }>;
  className?: string;
}

export interface TabsExtendedProps {
  panels?: Array<{
    id: string;
    label: string;
    content: React.ReactNode;
  }>;
}

export const Tabs = React.forwardRef<HTMLDivElement, TabsProps & TabsExtendedProps>(({ tabs = [], className = '', panels }, ref) => {
  const [active, setActive] = useState(tabs[0]?.id);

  return (
    <div ref={ref} className={className}>
      <div className="flex gap-2 border-b border-[var(--color-quaternaryLabel)]" role="tablist">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            role="tab"
            aria-selected={active === tab.id}
            onClick={() => setActive(tab.id)}
            className={`px-3 py-2 text-sm font-medium border-b-2 border-transparent transition-colors ${
              active === tab.id ? 'text-[var(--color-primary)] border-[var(--color-primary)]' : 'text-[var(--color-secondaryLabel)] hover:text-[var(--color-primary)]'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>
      {panels?.map((panel) => (
        <div key={panel.id} role="tabpanel" aria-selected={active === panel.id} className="mt-4">
          {panel.content}
        </div>
      ))}
    </div>
  );
});

Tabs.displayName = 'Tabs';