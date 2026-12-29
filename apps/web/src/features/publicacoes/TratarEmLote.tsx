import React, { useRef } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { apiErrorMessage, apiFetch, ApiError } from '../../lib/api';
import { Button } from '../../ui/Button';
import { useToast } from '../../ui/Toast';
import { useConfirm } from '../../ui/useConfirm';
import { invalidatePublicacoes, invalidatePublicacoesAbertas } from './publicacaoData';
import type { ListaDePublicacoes, Selecao } from './useSelecao';

type Lote = { ids: string[] } | { filtros: Record<string, string>; total: number };

const publicacoes = (n: number) => (n === 1 ? '1 publicação' : `${n} publicações`);

const resultado = (alteradas: number) => {
  if (alteradas === 0) return 'Nenhuma publicação mudou: já estavam tratadas.';
  return `${publicacoes(alteradas)} ${alteradas === 1 ? 'marcada como tratada' : 'marcadas como tratadas'}.`;
};

const erroDoLote = (err: unknown) => {
  if (err instanceof ApiError && err.status === 409) return 'A lista mudou; confira e tente de novo.';
  if (err instanceof ApiError && err.status === 404) {
    return 'Uma das publicações não existe mais, e nenhuma foi alterada. Confira a lista e tente de novo.';
  }
  return apiErrorMessage(err, 'Erro ao marcar as publicações como tratadas.');
};

/** O que está marcado na lista e a ação de tratar tudo de uma vez, sempre com confirmação. */
export const TratarEmLote: React.FC<{ list: ListaDePublicacoes; selecao: Selecao }> = ({ list, selecao }) => {
  const confirm = useConfirm();
  const toast = useToast();
  const qc = useQueryClient();
  const barra = useRef<HTMLDivElement>(null);
  const { rows, total, filters } = list;
  const { marcadas, todas } = selecao;

  const atualizar = () => {
    selecao.limpar();
    // O botão clicado deixa de existir: sem isto o foco voltaria ao começo da página.
    barra.current?.focus();
    void invalidatePublicacoes(qc);
    void invalidatePublicacoesAbertas(qc);
  };

  const { mutate, isPending } = useMutation({
    mutationFn: (lote: Lote) => apiFetch<{ alteradas: number }>('/publicacoes/tratar-em-lote', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(lote),
    }),
    onSuccess: ({ alteradas }) => {
      toast.success(resultado(alteradas));
      atualizar();
    },
    onError: (err) => {
      toast.error(erroDoLote(err));
      if (err instanceof ApiError && (err.status === 409 || err.status === 404)) atualizar();
    },
  });

  const pendentes = rows.filter((p) => marcadas.has(p.publicacao_id) && !p.tratada_em);
  const quantas = todas ? total : pendentes.length;
  // Entre todas as filtradas pode haver tratadas em outras páginas, que não mudam.
  const soPendentes = !filters.situacao || filters.situacao === 'pendentes' || filters.nao_lidas === 'true';
  const exato = !todas || soPendentes;
  const jaTratadas = !exato || (!todas && pendentes.length < marcadas.size);

  const tratar = async () => {
    // Montado antes de perguntar: vai o que a pessoa confirmou, mesmo que a lista mude.
    const lote: Lote = todas
      ? { filtros: Object.fromEntries(Object.entries(filters).filter(([, valor]) => valor)), total }
      : { ids: pendentes.map((p) => p.publicacao_id) };
    const ok = await confirm({
      title: `Marcar ${exato ? '' : 'até '}${publicacoes(quantas)} como ${quantas === 1 ? 'tratada' : 'tratadas'}?`,
      description: `Vale para todo o Escritório.${jaTratadas ? ' As que já estão tratadas não mudam.' : ''}`,
      confirmLabel: 'Marcar como tratadas',
    });
    if (ok) mutate(lote);
  };

  const paginaInteira = rows.length > 0 && marcadas.size === rows.length;
  const selecionadas = todas ? total : marcadas.size;
  return (
    <div ref={barra} tabIndex={-1} role="group" aria-label="Ações em lote"
         className="flex min-h-8 flex-wrap items-center gap-3 text-sm focus:outline-none">
      <span aria-live="polite" className="text-muted">
        {selecionadas === 0
          ? 'Marque publicações para tratá-las de uma vez.'
          : `${publicacoes(selecionadas)} ${selecionadas === 1 ? 'selecionada' : 'selecionadas'}`}
      </span>
      {selecionadas > 0 && (
        <>
          {paginaInteira && !todas && total > rows.length && (
            <Button type="button" variant="outline" disabled={isPending} onClick={selecao.marcarTodas}>
              {`Selecionar todas as ${total} filtradas`}
            </Button>
          )}
          <Button type="button" disabled={isPending || list.isStale || quantas === 0} onClick={() => void tratar()}>
            Marcar como tratadas
          </Button>
          <Button type="button" variant="subtle" disabled={isPending} onClick={selecao.limpar}>
            Limpar seleção
          </Button>
        </>
      )}
    </div>
  );
};
