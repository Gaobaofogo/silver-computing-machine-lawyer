import React from 'react';
import { Link } from 'react-router-dom';
import { useOfficeLink } from '../../contexts/OfficeContext';
import { COUNT_LINK_CLASS, DashboardBlock } from './DashboardBlock';
import type { Painel } from './painel';

/** Precisa de atenção → Processos sem número CNJ (todos os status). */
export const SemNumeroCnjBlock: React.FC<{ painel: Painel }> = ({ painel }) => {
  const officeLink = useOfficeLink();
  const total = painel.sem_numero;
  return (
    <DashboardBlock title="Processos sem número CNJ">
      {total === 0 ? (
        <p className="text-sm text-muted">Todos os processos têm número CNJ.</p>
      ) : (
        <Link
          to={officeLink('/processos?sem_numero=true')}
          className={COUNT_LINK_CLASS}
          aria-label={`${total} ${total === 1 ? 'processo' : 'processos'} sem número CNJ`}
        >
          <span className="text-3xl font-bold text-primary">{total}</span>{' '}
          <span className="text-sm text-muted">{total === 1 ? 'processo' : 'processos'} sem número CNJ</span>
        </Link>
      )}
    </DashboardBlock>
  );
};
