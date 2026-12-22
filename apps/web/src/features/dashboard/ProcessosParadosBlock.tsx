import React from 'react';
import { Link } from 'react-router-dom';
import { useOfficeLink } from '../../contexts/OfficeContext';
import { formatDate } from '../../lib/format';
import { Badge, Button } from '../../ui';
import { useAuth } from '../auth/useAuth';
import { processoStatusLabel, processoStatusTone } from '../processos/processoStatus';
import { RegistrarMovimentoModal } from '../processos/RegistrarMovimentoModal';
import { DashboardBlock } from './DashboardBlock';
import type { Painel, ProcessoParado } from './painel';

const Linha: React.FC<{ processo: ProcessoParado; onRegistrar: () => void }> = ({ processo, onRegistrar }) => {
  const officeLink = useOfficeLink();
  const { numero_processo: numero, ultima_movimentacao: ultima, dias_parado: dias } = processo;
  return (
    <li className="flex flex-wrap items-center justify-between gap-3 py-3">
      <div className="min-w-0 space-y-1">
        <div className="flex flex-wrap items-center gap-2">
          <Link
            to={officeLink(`/processos/${processo.processo_id}`)}
            className="font-medium text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded"
          >
            {numero?.trim() ? numero : 'Sem número'}
          </Link>
          <Badge tone={processoStatusTone(processo.status)}>{processoStatusLabel(processo.status)}</Badge>
        </div>
        <p className="text-sm text-text truncate">
          {processo.nome_cliente} × {processo.nome_reclamado}
        </p>
        <p className="text-sm text-muted">
          {ultima ? `Última movimentação: ${formatDate(ultima)}` : 'Nenhuma movimentação'}
          {' · '}
          há {dias} {dias === 1 ? 'dia' : 'dias'}
        </p>
      </div>
      <Button type="button" variant="secondary" onClick={onRegistrar}>
        Registrar movimentação
      </Button>
    </li>
  );
};

/** Precisa de atenção → Processos parados (ativos sem Movimentação há `dias` dias ou mais). */
export const ProcessosParadosBlock: React.FC<{ painel: Painel }> = ({ painel }) => {
  const { dias, total, processos } = painel.parados;
  const { user } = useAuth();
  // Mesma regra da página do Processo: só advogado ou admin arquiva.
  const podeArquivar = user?.role === 'advogado' || user?.role === 'admin';
  const [registrando, setRegistrando] = React.useState<ProcessoParado | null>(null);

  return (
    <DashboardBlock title="Processos parados">
      {total === 0 ? (
        <p className="text-sm text-muted">Nenhum processo parado há {dias} dias ou mais.</p>
      ) : (
        <>
          <p className="text-sm text-muted">
            <span className="text-3xl font-bold text-primary">{total}</span>{' '}
            {total === 1 ? 'processo parado' : 'processos parados'} há {dias} dias ou mais
          </p>
          <ul className="divide-y divide-border">
            {processos.map((p) => (
              <Linha key={p.processo_id} processo={p} onRegistrar={() => setRegistrando(p)} />
            ))}
          </ul>
        </>
      )}
      {registrando && (
        <RegistrarMovimentoModal
          processoId={registrando.processo_id}
          status={registrando.status}
          podeArquivar={podeArquivar}
          onClose={() => setRegistrando(null)}
        />
      )}
    </DashboardBlock>
  );
};
