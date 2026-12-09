import React from 'react';

export interface EmptyStateProps {
  title: string;
  description?: string;
  actionLabel?: string;
  onAction?: () => void;
}

export const EmptyState: React.FC<EmptyStateProps> = ({
  title,
  description = '',
  actionLabel = '',
  onAction,
}) => (
  <div className="flex flex-col items-center justify-center p-8 text-center">
    <div className="text-4xl mb-4" aria-hidden="true">📭</div>
    <h3 className="text-lg font-semibold text-primary mb-2">{title}</h3>
    {description && <p className="text-muted mb-4 max-w-sm">{description}</p>}
    {actionLabel && onAction && (
      <button
        onClick={onAction}
        className="rounded-md px-3 py-1.5 text-sm font-medium bg-primary text-on-primary hover:bg-primary/90 transition-colors"
      >
        {actionLabel}
      </button>
    )}
  </div>
);