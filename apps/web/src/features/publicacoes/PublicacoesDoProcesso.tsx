import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { PAGE_SIZE } from '../../hooks/useEntityList';
import { apiFetch, listLoadError } from '../../lib/api';
import { DataTable } from '../../ui/DataTable';
import { EmptyState } from '../../ui/EmptyState';
import { publicacaoColumnsDoProcesso } from './publicacaoColumns';
import { isNaoLida, type BuscaHistorico, type PublicacaoItem } from './publicacaoData';

const AVISO: Partial<Record<NonNullable<BuscaHistorico>, string>> = {
  aguardando: 'O sistema ainda não terminou de buscar as publicações anteriores deste processo. '
    + 'Volte daqui a alguns minutos.',
  falhou: 'Não foi possível buscar as publicações anteriores deste processo. '
    + 'O sistema tentará de novo a cada 30 minutos.',
};

export interface PublicacoesDoProcessoProps {
  processoId: string;
  temNumero: boolean;
  /** Estado da busca pelo número: enquanto não termina, a lista pode estar incompleta. */
  buscaHistorico: BuscaHistorico;
}

/** Tudo que saiu no DJEN sobre um Processo, em qualquer situação. */
export const PublicacoesDoProcesso: React.FC<PublicacoesDoProcessoProps> = ({
  processoId, temNumero, buscaHistorico,
}) => {
  const navigate = useNavigate();
  const [page, setPage] = useState(1);
  const { data, isLoading, error } = useQuery({
    // O prefixo é o das listas de Publicações, atualizadas juntas. Com o estado na
    // chave, a lista se renova quando a busca termina.
    queryKey: ['entity-list', '/publicacoes', { processo_id: processoId, situacao: 'todas' }, page, buscaHistorico],
    queryFn: () => {
      const params = new URLSearchParams({
        processo_id: processoId, situacao: 'todas',
        limit: String(PAGE_SIZE), offset: String((page - 1) * PAGE_SIZE),
      });
      return apiFetch<{ publicacoes: PublicacaoItem[]; total: number }>(`/publicacoes?${params}`);
    },
    placeholderData: keepPreviousData,
  });
  const total = data?.total ?? 0;
  const aviso = buscaHistorico ? AVISO[buscaHistorico] : undefined;

  return (
    <div className="space-y-3">
      {aviso && (
        <p role="status" className={`text-sm ${buscaHistorico === 'falhou' ? 'text-error' : 'text-muted'}`}>{aviso}</p>
      )}
      <DataTable
        ariaLabel="Publicações do processo"
        columns={publicacaoColumnsDoProcesso}
        rows={data?.publicacoes ?? []}
        rowKey={(p) => p.publicacao_id}
        onRowClick={(p) => navigate(`/publicacoes/${p.publicacao_id}`)}
        isEmphasized={isNaoLida}
        isLoading={isLoading}
        error={error ? listLoadError(error, 'publicações') : null}
        emptyState={(
          <EmptyState
            title={aviso ? 'Nenhuma publicação até agora.' : 'Nenhuma publicação deste processo.'}
            description={temNumero ? '' : 'Preencha o número do processo para que o sistema busque as publicações dele.'}
          />
        )}
        pagination={{ page, pageCount: Math.max(1, Math.ceil(total / PAGE_SIZE)), total, onPageChange: setPage }}
      />
    </div>
  );
};
