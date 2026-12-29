import React, { useEffect } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useOfficeLink } from '../../contexts/OfficeContext';
import { apiFetch, ApiError } from '../../lib/api';
import { formatDate, formatDateTime } from '../../lib/format';
import { DescriptionList, DetailView } from '../../ui/DescriptionList';
import { invalidatePublicacoes, publicacaoKey, type Publicacao } from './publicacaoData';
import { SituacaoBadge } from './SituacaoBadge';
import { TratamentoSection } from './TratamentoSection';

const LINK_CLASS = 'text-primary underline hover:no-underline';

const POLO_LABEL: Record<string, string> = { A: 'polo ativo', P: 'polo passivo' };

const destinatarioLabel = ({ nome, polo }: Publicacao['destinatarios'][number]) =>
  `${nome || '(sem nome)'}${polo ? ` (${POLO_LABEL[polo] ?? `polo ${polo}`})` : ''}`;

const advogadoLabel = ({ nome, numero, uf }: Publicacao['advogados'][number]) =>
  `${nome || '(sem nome)'}${numero ? ` (OAB${uf ? `/${uf}` : ''} ${numero})` : ''}`;

/** O link vem do DJEN: só `http` e `https` viram link na tela. */
const isWebLink = (link: string | null): link is string => /^https?:\/\//i.test(link ?? '');

const nomes = (itens: string[]) => itens.length > 0 && (
  <ul>{itens.map((item, i) => <li key={i}>{item}</li>)}</ul>
);

/** Página de uma Publicação. Buscá-la já a marca como lida para este usuário. */
export const PublicacaoDetalhe: React.FC<{ id: string }> = ({ id }) => {
  const officeLink = useOfficeLink();
  const qc = useQueryClient();
  const { data: publicacao, error } = useQuery({
    queryKey: publicacaoKey(id),
    queryFn: async () =>
      (await apiFetch<{ publicacao: Publicacao }>(`/publicacoes/${encodeURIComponent(id)}`)).publicacao,
  });
  useEffect(() => {
    if (publicacao) void invalidatePublicacoes(qc);
  }, [publicacao, qc]);

  const naoExiste = error instanceof ApiError && error.status === 404;
  // Falha ao atualizar o que já está na tela não a derruba: a nota digitada se perderia.
  const erro = naoExiste
    ? 'Publicação não encontrada.'
    : (error && !publicacao ? 'Erro ao carregar a publicação.' : null);

  return (
    <DetailView
      label="Detalhe da Publicação"
      title={publicacao?.tipo || 'Publicação'}
      isLoading={!publicacao}
      loadingText="Carregando publicação…"
      error={erro}
    >
      {publicacao && (
        <>
          <DescriptionList
            items={[
              {
                term: 'Processo',
                value: (
                  <Link to={officeLink(`/processos/${publicacao.processo_id}`)} className={LINK_CLASS}>
                    {publicacao.numero_processo || 'Processo sem número'}
                  </Link>
                ),
              },
              {
                term: 'Situação',
                value: <span className="flex flex-wrap gap-1"><SituacaoBadge publicacao={publicacao} /></span>,
              },
              ...(publicacao.cancelada_em ? [
                { term: 'Cancelada em', value: formatDateTime(publicacao.cancelada_em) },
                {
                  term: 'Motivo do cancelamento',
                  value: publicacao.motivo_cancelamento?.trim() || 'Não informado pelo DJEN',
                  fullWidth: true,
                },
              ] : []),
              { term: 'Data de disponibilização', value: formatDate(publicacao.data_disponibilizacao) },
              { term: 'Tribunal', value: publicacao.tribunal },
              { term: 'Órgão', value: publicacao.orgao },
              { term: 'Tipo de documento', value: publicacao.tipo_documento },
              { term: 'Classe', value: publicacao.classe },
              { term: 'Destinatários', value: nomes(publicacao.destinatarios.map(destinatarioLabel)), fullWidth: true },
              { term: 'Advogados', value: nomes(publicacao.advogados.map(advogadoLabel)), fullWidth: true },
            ]}
          />
          {isWebLink(publicacao.link) && (
            <p className="text-sm">
              <a href={publicacao.link} target="_blank" rel="noopener noreferrer" className={LINK_CLASS}>
                Ver no site do tribunal (abre em nova aba)
              </a>
            </p>
          )}
          <TratamentoSection publicacao={publicacao} />
          <section aria-labelledby="publicacao-teor" className="space-y-2 border-t border-border pt-4">
            <h2 id="publicacao-teor" className="text-lg font-semibold text-primary">Teor</h2>
            <div className="max-w-prose whitespace-pre-wrap break-words text-text">{publicacao.texto}</div>
          </section>
        </>
      )}
    </DetailView>
  );
};
