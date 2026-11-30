import React, { useState } from 'react';

export interface TabsProps {
  tabs: Array<{
    id: string;
    label: string;
    content: React.ReactNode;
  }>;
  className?: string;
}

export const Tabs: React.FC<TabsProps> = ({
  tabs = [],
  className = '',
}) => {
  const [active, setActive] = useState(tabs[0]?.id);

  return (
    <div className={className}>
      <div className="flex border-b border-border" role="tablist">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            role="tab"
            aria-selected={active === tab.id}
            onClick={() => setActive(tab.id)}
            className={`px-3 py-2 text-sm font-medium border-b-2 border-transparent hover:text-primary ${
              active === tab.id ? 'text-primary border-primary' : 'text-muted'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>
      <div className="mt-4" role="tabpanel">
        {tabs.find((t) => t.id === active)?.content}
      </div>
    </div>
  );
};