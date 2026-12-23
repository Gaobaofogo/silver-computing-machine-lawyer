import React from 'react';
import { Link } from 'react-router-dom';
import { useOfficeLink } from '../../contexts/OfficeContext';
import { formatDate } from '../../lib/format';
import { processoStatusLabel } from '../processos/processoStatus';
import { DashboardBlock } from './DashboardBlock';
import type { MovimentacaoRecente, Painel } from './painel';
import { numeroOuSemNumero } from './texts';

const mudancaDeStatus = ({ status_anterior: anterior, status_novo: novo }: MovimentacaoRecente): string | null => {
  if (!novo) return null;
  return anterior ? `${processoStatusLabel(anterior)} → ${processoStatusLabel(novo)}` : processoStatusLabel(novo);
};

const Item: React.FC<{ movimentacao: MovimentacaoRecente }> = ({ movimentacao: m }) => {
  const officeLink = useOfficeLink();
  const mudanca = mudancaDeStatus(m);
  return (
    <li>
      <Link
        to={officeLink(`/processos/${m.processo_id}`)}
        className="block rounded-md px-2 py-3 hover:bg-primary/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
      >
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <span className="text-sm text-muted">{formatDate(m.data_movimento)}</span>
          <span className="font-medium text-text">{m.tipo}</span>
          <span className="text-sm text-primary">{numeroOuSemNumero(m.numero_processo)}</span>
        </div>
        {mudanca && <p className="text-sm text-muted">{mudanca}</p>}
      </Link>
    </li>
  );
};

/** Atividade recente → as últimas Movimentações do escritório; cada uma abre o seu Processo. */
export const UltimasMovimentacoesBlock: React.FC<{ painel: Painel }> = ({ painel }) => {
  const officeLink = useOfficeLink();
  const movimentacoes = painel.ultimas_movimentacoes;
  return (
    <DashboardBlock title="Últimas movimentações">
      {movimentacoes.length === 0 ? (
        <p className="text-sm text-muted">Nenhuma movimentação registrada.</p>
      ) : (
        <ul className="divide-y divide-border">
          {movimentacoes.map((m) => (
            <Item key={m.movimento_id} movimentacao={m} />
          ))}
        </ul>
      )}
      <div className="mt-3">
        <Link
          to={officeLink('/movimentacoes')}
          className="text-sm font-medium text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded"
        >
          Ver todas
        </Link>
      </div>
    </DashboardBlock>
  );
};
