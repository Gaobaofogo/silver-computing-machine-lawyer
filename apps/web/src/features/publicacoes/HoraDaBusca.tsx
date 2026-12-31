import React, { useEffect, useRef, useState } from 'react';
import { FormProvider, useForm } from 'react-hook-form';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Field } from '../../fields';
import { apiErrorMessage, apiFetch } from '../../lib/api';
import { formatMomento } from '../../lib/format';
import { Button } from '../../ui/Button';
import { Modal } from '../../ui/Modal';
import { useToast } from '../../ui/Toast';
import { buscaStatusKey, type BuscaStatus } from './buscaStatus';

/** O que dizer depois de salvar. Uma busca em curso é a que a mudança pediu ou outra que já rodava; com uma extra à frente, só outra. */
const horaAlterada = ({ hora_busca, proxima_busca_em: proxima, busca_extra_em: extra, busca_em_curso: emCurso }: BuscaStatus) => {
  if (!proxima) return 'Hora alterada.';
  if (extra) return `Hora alterada. Haverá uma busca extra ${formatMomento(extra)}; depois, todo dia às ${hora_busca}.`;
  return emCurso
    ? `Hora alterada. Buscando agora; a próxima será ${formatMomento(proxima)}.`
    : `Hora alterada. Próxima busca: ${formatMomento(proxima)}.`;
};

/** A hora da busca diária de quem consulta e o diálogo que a muda. `extra`: a próxima é a busca extra. */
export const HoraDaBusca: React.FC<{ hora: string; proxima: string | null; extra: boolean }> = ({ hora, proxima, extra }) => {
  const [aberto, setAberto] = useState(false);
  const botao = useRef<HTMLButtonElement>(null);
  const estavaAberto = useRef(false);
  useEffect(() => {
    // O Modal não tem gatilho próprio: sem isto o foco ficaria no começo da página.
    if (estavaAberto.current && !aberto) botao.current?.focus();
    estavaAberto.current = aberto;
  }, [aberto]);

  return (
    <div className="flex flex-wrap items-center gap-2 text-sm text-muted">
      <p>Busca diária às {hora}.{proxima && ` Próxima: ${formatMomento(proxima)}${extra ? ' (busca extra)' : ''}.`}</p>
      <Button ref={botao} type="button" variant="subtle" onClick={() => setAberto(true)}>Alterar hora</Button>
      {aberto && <HoraDaBuscaModal hora={hora} onClose={() => setAberto(false)} />}
    </div>
  );
};

interface FormValues { hora: string }

const FORM_ID = 'hora-da-busca-form';

const AJUDA = (
  <div className="space-y-2">
    <p>
      Entre 03:00 e 23:59, no horário de Brasília. Vale para todas as suas OABs, em todos os seus
      escritórios. A busca começa nesta hora; os resultados podem levar alguns minutos.
    </p>
    <p>
      Se a busca de hoje já foi feita, a nova hora vale a partir de amanhã. Se ainda não foi e a hora já
      passou, a busca começa agora. Se o intervalo entre as buscas passar de 24 horas, fazemos uma busca
      extra antes da nova hora.
    </p>
  </div>
);

const HoraDaBuscaModal: React.FC<{ hora: string; onClose: () => void }> = ({ hora, onClose }) => {
  const queryClient = useQueryClient();
  const toast = useToast();
  const form = useForm<FormValues>({ defaultValues: { hora } });

  const { mutate, isPending } = useMutation({
    mutationFn: (values: FormValues) => apiFetch<{ busca: BuscaStatus }>('/publicacoes/busca/hora', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(values),
    }),
    onSuccess: async ({ busca }) => {
      // Uma consulta em curso traria o status de antes da mudança.
      await queryClient.cancelQueries({ queryKey: buscaStatusKey });
      queryClient.setQueryData(buscaStatusKey, busca);
      toast.success(horaAlterada(busca));
      onClose();
    },
    onError: (err) => form.setError(
      'hora', { message: apiErrorMessage(err, 'Erro ao alterar a hora da busca.') }, { shouldFocus: true }),
  });

  return (
    <Modal
      open
      onClose={onClose}
      closeDisabled={isPending}
      title="Hora da busca"
      footer={
        <>
          <Button type="button" variant="secondary" disabled={isPending} onClick={onClose}>Cancelar</Button>
          <Button type="submit" form={FORM_ID} variant="primary" disabled={isPending} aria-busy={isPending}>
            {isPending ? 'Salvando…' : 'Salvar'}
          </Button>
        </>
      }
    >
      <FormProvider {...form}>
        <form id={FORM_ID} aria-label="Hora da busca" noValidate
              onSubmit={form.handleSubmit((values) => { if (!isPending) mutate(values); })}>
          <Field name="hora" id="hora-da-busca" type="time" label="Hora" required autoFocus hint={AJUDA} />
        </form>
      </FormProvider>
    </Modal>
  );
};
