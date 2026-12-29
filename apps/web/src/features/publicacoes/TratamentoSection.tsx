import React, { useRef } from 'react';
import { Link } from 'react-router-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { FormProvider, useForm } from 'react-hook-form';
import { useOfficeLink } from '../../contexts/OfficeContext';
import { TextareaField } from '../../fields';
import { apiErrorMessage, apiFetch, ApiError } from '../../lib/api';
import { formatDateTime } from '../../lib/format';
import { Button } from '../../ui/Button';
import { useToast } from '../../ui/Toast';
import { useConfirm } from '../../ui/useConfirm';
import { invalidatePublicacoes, publicacaoKey, type Publicacao } from './publicacaoData';

const NOTA_MAX = 2000;

type Acao = { tipo: 'tratar'; nota: string } | { tipo: 'reabrir' };

const erroDaAcao = (err: unknown, tipo: Acao['tipo']) => {
  if (err instanceof ApiError && err.status === 409) {
    return 'Esta publicação já foi marcada como tratada por outra pessoa.';
  }
  return apiErrorMessage(err, tipo === 'tratar'
    ? 'Erro ao marcar a publicação como tratada.'
    : 'Erro ao desfazer a tratada.');
};

const TratarForm: React.FC<{ enviando: boolean; onTratar: (nota: string) => void }> = ({ enviando, onTratar }) => {
  const form = useForm({ defaultValues: { nota: '' } });
  return (
    <FormProvider {...form}>
      <form noValidate onSubmit={form.handleSubmit(({ nota }) => onTratar(nota))} className="max-w-prose space-y-2">
        <TextareaField name="nota" label="Nota (opcional)" rows={2} maxLength={NOTA_MAX} />
        <Button type="submit" disabled={enviando}>Marcar como tratada</Button>
      </form>
    </FormProvider>
  );
};

/** Marcar a Publicação como tratada, ver quem marcou, desfazer e seguir para a próxima pendente. */
export const TratamentoSection: React.FC<{ publicacao: Publicacao }> = ({ publicacao }) => {
  const officeLink = useOfficeLink();
  const toast = useToast();
  const confirm = useConfirm();
  const qc = useQueryClient();
  const secao = useRef<HTMLElement>(null);
  const chave = publicacaoKey(publicacao.publicacao_id);

  const { mutate, isPending } = useMutation({
    mutationFn: ({ tipo, ...body }: Acao) =>
      apiFetch<{ publicacao: Publicacao }>(`/publicacoes/${encodeURIComponent(publicacao.publicacao_id)}/${tipo}`, {
        method: 'POST',
        ...(tipo === 'tratar' && {
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        }),
      }),
    onSuccess: async (resp) => {
      // Uma leitura em andamento traria de volta o estado anterior.
      await qc.cancelQueries({ queryKey: chave });
      qc.setQueryData(chave, resp.publicacao);
      // O botão clicado deixa de existir: sem isto o foco voltaria ao começo da página.
      secao.current?.focus();
      void invalidatePublicacoes(qc);
    },
    onError: (err, { tipo }) => {
      toast.error(erroDaAcao(err, tipo));
      // Um colega mudou ou excluiu antes: mostra o estado atual.
      if (err instanceof ApiError && (err.status === 409 || err.status === 404)) {
        void qc.invalidateQueries({ queryKey: chave });
      }
    },
  });

  const desfazer = async () => {
    // Só a nota se perde de vez: sem ela, basta marcar de novo.
    const ok = !publicacao.nota || await confirm({
      title: 'Desfazer tratada?',
      description: 'A publicação volta a ficar pendente para todo o Escritório, e a nota será apagada.',
      confirmLabel: 'Desfazer e apagar a nota',
      destructive: true,
    });
    if (ok) mutate({ tipo: 'reabrir' });
  };

  return (
    <section
      ref={secao}
      tabIndex={-1}
      aria-labelledby="publicacao-tratamento"
      className="space-y-2 border-t border-border pt-4 focus:outline-none"
    >
      <h2 id="publicacao-tratamento" className="text-lg font-semibold text-primary">Tratamento</h2>
      {publicacao.tratada_em ? (
        <>
          <p className="text-sm text-text">
            {`Tratada${publicacao.tratada_por ? ` por ${publicacao.tratada_por}` : ''} em ${formatDateTime(publicacao.tratada_em)}.`}
          </p>
          {publicacao.nota && (
            <p className="max-w-prose whitespace-pre-wrap break-words text-sm text-text">{publicacao.nota}</p>
          )}
          <Button variant="subtle" disabled={isPending} onClick={() => void desfazer()}>
            Desfazer tratada
          </Button>
        </>
      ) : (
        <TratarForm enviando={isPending} onTratar={(nota) => mutate({ tipo: 'tratar', nota })} />
      )}
      <p className="text-sm">
        {publicacao.proxima_pendente_id ? (
          <Link
            to={officeLink(`/publicacoes/${publicacao.proxima_pendente_id}`)}
            className="text-primary underline hover:no-underline"
          >
            Próxima pendente
          </Link>
        ) : (
          <span className="text-muted">Não há outra pendente depois desta na lista.</span>
        )}
      </p>
    </section>
  );
};
