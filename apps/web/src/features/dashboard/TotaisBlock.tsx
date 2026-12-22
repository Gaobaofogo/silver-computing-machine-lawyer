import React from 'react';
import { Link } from 'react-router-dom';
import { useOfficeLink } from '../../contexts/OfficeContext';
import { Card } from '../../ui';
import { COUNT_LINK_CLASS } from './DashboardBlock';
import type { Painel } from './painel';

const TOTAIS: { key: keyof Painel['totais']; label: string; to: string }[] = [
  { key: 'processos', label: 'Processos', to: '/processos' },
  { key: 'clientes', label: 'Clientes', to: '/clientes' },
  { key: 'reclamados', label: 'Reclamados', to: '/reclamados' },
  { key: 'movimentos', label: 'Movimentações', to: '/movimentacoes' },
];

/** Visão geral → os quatro totais, numa linha compacta; cada um abre a sua lista. */
export const TotaisBlock: React.FC<{ painel: Painel }> = ({ painel }) => {
  const officeLink = useOfficeLink();
  return (
    <ul className="grid grid-cols-2 lg:grid-cols-4 gap-4">
      {TOTAIS.map(({ key, label, to }) => (
        <li key={key}>
          <Card>
            <Link
              to={officeLink(to)}
              className={`${COUNT_LINK_CLASS} flex items-baseline justify-between`}
              aria-label={`${label}: ${painel.totais[key]}`}
            >
              <span className="text-sm text-muted">{label}</span>
              <span className="text-2xl font-bold text-primary">{painel.totais[key]}</span>
            </Link>
          </Card>
        </li>
      ))}
    </ul>
  );
};
