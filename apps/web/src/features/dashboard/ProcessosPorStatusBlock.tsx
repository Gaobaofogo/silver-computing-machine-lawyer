import React from 'react';
import { Link } from 'react-router-dom';
import { useOfficeLink } from '../../contexts/OfficeContext';
import { Badge } from '../../ui';
import { StatusProcesso } from '../../types/api';
import { processoStatusLabel, processoStatusTone } from '../processos/processoStatus';
import { COUNT_LINK_CLASS, DashboardBlock } from './DashboardBlock';
import type { Painel } from './painel';
import { processosCount } from './texts';

/** Visão geral → uma contagem por StatusProcesso, com o badge da lista; cada uma abre a lista filtrada. */
export const ProcessosPorStatusBlock: React.FC<{ painel: Painel }> = ({ painel }) => {
  const officeLink = useOfficeLink();
  return (
    <DashboardBlock title="Processos por status">
      <ul className="grid grid-cols-2 gap-2">
        {Object.values(StatusProcesso).map((status) => {
          const label = processoStatusLabel(status);
          const total = painel.por_status[status] ?? 0;
          return (
            <li key={status}>
              <Link
                to={officeLink(`/processos?${new URLSearchParams({ status })}`)}
                className={`${COUNT_LINK_CLASS} flex items-center justify-between`}
                aria-label={`${label}: ${processosCount(total)}`}
              >
                <Badge tone={processoStatusTone(status)}>{label}</Badge>
                <span className="text-xl font-bold text-primary">{total}</span>
              </Link>
            </li>
          );
        })}
      </ul>
    </DashboardBlock>
  );
};
