import React from 'react';

export type BadgeTone = 'success' | 'warning' | 'danger' | 'info' | 'neutral';

const TONE_CLASSES: Record<BadgeTone, string> = {
  success: 'bg-success/10 text-success border-success/30',
  warning: 'bg-warning/10 text-warning border-warning/30',
  danger: 'bg-error/10 text-error border-error/30',
  info: 'bg-info/10 text-info border-info/30',
  neutral: 'bg-surface text-muted border-border',
};

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  tone?: BadgeTone;
  children: React.ReactNode;
}

/**
 * Badge — rótulo curto e colorido por tom. Não conhece domínio: cada domínio
 * mapeia o próprio status para um tom (ex.: `clienteStatusTone`).
 */
export const Badge: React.FC<BadgeProps> = ({ tone = 'neutral', children, className = '', ...rest }) => (
  <span
    {...rest}
    data-tone={tone}
    className={`inline-flex items-center px-2 py-0.5 rounded-full border text-xs font-semibold ${TONE_CLASSES[tone]} ${className}`.trim()}
  >
    {children}
  </span>
);
