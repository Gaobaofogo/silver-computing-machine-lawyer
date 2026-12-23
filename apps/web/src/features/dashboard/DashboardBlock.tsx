import React from 'react';
import { Card } from '../../ui';

/** Moldura de um bloco do Dashboard: um cartão com título. */
export const DashboardBlock: React.FC<{ title?: string; children: React.ReactNode }> = ({ title, children }) => (
  <Card className="p-4">
    {title && <h3 className="text-base font-semibold text-primary mb-3">{title}</h3>}
    {children}
  </Card>
);

/** Classes de um número que leva à lista por trás dele. */
export const COUNT_LINK_CLASS =
  'block rounded-md p-2 hover:bg-primary/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary';
