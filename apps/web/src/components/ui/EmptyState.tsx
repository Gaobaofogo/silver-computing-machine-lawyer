import React from 'react';
import { Button } from './Button';

export interface EmptyStateProps {
  title: string;
  description?: string;
  /** Rótulo da ação; o botão só aparece quando `onAction` também é passado. */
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
    <h3 className="text-lg font-semibold text-primary mb-2">{title}</h3>
    {description && <p className="text-muted mb-4 max-w-sm">{description}</p>}
    {actionLabel && onAction && (
      <Button type="button" variant="primary" onClick={onAction}>
        {actionLabel}
      </Button>
    )}
  </div>
);
