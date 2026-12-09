import React from 'react';
import { Card } from './Card';

export interface DescriptionItem {
  term: React.ReactNode;
  /** Items whose value is null, undefined, false or '' are omitted. */
  value: React.ReactNode;
  /** Spans both columns on wide screens. */
  fullWidth?: boolean;
  /** data-testid placed on the <dd>. */
  testId?: string;
}

export interface DescriptionListProps {
  items: DescriptionItem[];
  className?: string;
}

const hasValue = (v: React.ReactNode) => v !== null && v !== undefined && v !== false && v !== '';

/** Term/value pairs in a responsive two-column grid. */
export const DescriptionList: React.FC<DescriptionListProps> = ({ items, className = '' }) => (
  <dl className={`grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm ${className}`}>
    {items.filter((item) => hasValue(item.value)).map((item, i) => (
      <div key={i} className={item.fullWidth ? 'sm:col-span-2' : undefined}>
        <dt className="text-muted font-medium">{item.term}</dt>
        <dd className="text-text" data-testid={item.testId}>{item.value}</dd>
      </div>
    ))}
  </dl>
);

export interface DetailViewProps {
  /** Accessible name of the page region. */
  label: string;
  title: React.ReactNode;
  isLoading?: boolean;
  loadingText?: string;
  /** Error message; when set it is shown as an alert instead of the content. */
  error?: string | null;
  children?: React.ReactNode;
}

/** Shared shell for detail pages: loading, error and titled card. */
export const DetailView: React.FC<DetailViewProps> = ({
  label, title, isLoading = false, loadingText = 'Carregando…', error, children,
}) => {
  if (error) return <p role="alert" className="p-6 text-error">{error}</p>;
  if (isLoading) return <p className="p-6 text-muted">{loadingText}</p>;
  return (
    <section className="p-6 space-y-4" aria-label={label}>
      <Card className="p-4">
        <div className="space-y-3">
          <h1 className="text-2xl font-semibold text-primary">{title}</h1>
          {children}
        </div>
      </Card>
    </section>
  );
};
