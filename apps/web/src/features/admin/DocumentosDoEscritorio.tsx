import React, { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { FormProvider, useFieldArray, useForm } from 'react-hook-form';
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import {
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { apiErrorMessage, apiFetch } from '../../lib/api';
import { Field, RichTextField, type TextoFormatado } from '../../fields';
import { Button, Tabs, useConfirm, useToast } from '../../ui';

/** Os três Documentos do Escritório (glossário §6.1), na ordem das abas. */
const DOCUMENTOS = [
  { slug: 'declaracao-hipossuficiencia', label: 'Declaração de Hipossuficiência' },
  { slug: 'procuracao', label: 'Procuração por Cliente' },
  { slug: 'contrato', label: 'Contrato por Cliente' },
] as const;
type Documento = (typeof DOCUMENTOS)[number]['slug'];

const temContratado = (documento: Documento) => documento === 'contrato';

/** Corpo de GET/PUT /escritorios/{id}/documentos/{documento}. */
interface DocumentoResponse {
  documento: Documento;
  secoes: { titulo: string | null; corpo: TextoFormatado | null }[];
  contratado?: TextoFormatado | null;
}

interface FormSecoes {
  secoes: { titulo: string; corpo: TextoFormatado | null }[];
  contratado: TextoFormatado | null;
}

const paraFormulario = (doc: DocumentoResponse | undefined): FormSecoes => ({
  secoes: (doc?.secoes ?? []).map((s) => ({ titulo: s.titulo ?? '', corpo: s.corpo ?? null })),
  contratado: doc?.contratado ?? null,
});

/** Título em branco vai como null; `contratado` só no Contrato. */
const paraPayload = (documento: Documento, data: FormSecoes) => ({
  secoes: data.secoes.map((s) => ({ titulo: s.titulo.trim() || null, corpo: s.corpo })),
  ...(temContratado(documento) ? { contratado: data.contratado } : {}),
});

/** Erro de validação de uma Seção (`loc: ['body', 'secoes', i, ...]`) → "Seção i+1". */
const secaoLabel = (loc: readonly unknown[]) =>
  loc[1] === 'secoes' && typeof loc[2] === 'number' ? `Seção ${loc[2] + 1}` : null;

const saveErrorMessage = (e: unknown) => apiErrorMessage(e, 'Erro ao salvar o documento.', secaoLabel);

const DESCARTAR = {
  title: 'Descartar alterações não salvas?',
  confirmLabel: 'Descartar',
  destructive: true,
} as const;

/**
 * Pergunta antes de descartar as alterações dos documentos (true: pode seguir).
 * Para a troca de aba e para os controles da própria página (Cancelar, Voltar).
 */
export const useDescartarDocumentos = (alterados: boolean) => {
  const confirm = useConfirm();
  return async () => !alterados || confirm(DESCARTAR);
};

/**
 * Documentos do Escritório: uma aba por documento, cada uma com a sua lista de
 * Seções e o seu Salvar. Sem `escritorioId` (criação) as abas ficam desabilitadas.
 */
export function DocumentosDoEscritorio({
  escritorioId,
  onAlteradosChange,
}: {
  escritorioId?: string;
  /** Avisa se a aba aberta tem alterações não salvas. */
  onAlteradosChange?: (alterados: boolean) => void;
}) {
  const [ativa, setAtiva] = useState<Documento>(DOCUMENTOS[0].slug);
  const [alterados, setAlterados] = useState(false);
  const podeDescartar = useDescartarDocumentos(alterados);

  useEffect(() => onAlteradosChange?.(alterados), [alterados, onAlteradosChange]);

  useEffect(() => {
    if (!alterados) return;
    const avisar = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', avisar);
    return () => window.removeEventListener('beforeunload', avisar);
  }, [alterados]);

  const trocarDeAba = async (proxima: string) => {
    if (!(await podeDescartar())) return;
    setAlterados(false);
    setAtiva(proxima as Documento);
  };

  return (
    <section aria-labelledby="documentos-do-escritorio" className="space-y-3">
      <h2 id="documentos-do-escritorio" className="text-lg font-semibold text-text">
        Documentos do Escritório
      </h2>
      {!escritorioId && (
        <p className="text-sm text-muted">Salve o Escritório para configurar os documentos</p>
      )}
      <Tabs
        label="Documentos do Escritório"
        value={ativa}
        onValueChange={trocarDeAba}
        tabs={DOCUMENTOS.map(({ slug, label }) => ({
          id: slug,
          label,
          disabled: !escritorioId,
          content: escritorioId ? (
            <DocumentoAba escritorioId={escritorioId} documento={slug} onAlteradosChange={setAlterados} />
          ) : undefined,
        }))}
      />
    </section>
  );
}

function DocumentoAba({
  escritorioId,
  documento,
  onAlteradosChange,
}: {
  escritorioId: string;
  documento: Documento;
  onAlteradosChange: (alterados: boolean) => void;
}) {
  const queryClient = useQueryClient();
  const confirm = useConfirm();
  const toast = useToast();
  const queryKey = ['escritorio-documento', escritorioId, documento];
  const url = `/escritorios/${encodeURIComponent(escritorioId)}/documentos/${documento}`;

  const { data, isLoading, error: erroAoCarregar } = useQuery<DocumentoResponse>({
    queryKey,
    queryFn: () => apiFetch(url),
  });

  const form = useForm<FormSecoes>({ defaultValues: paraFormulario(undefined) });
  const { control, handleSubmit, reset, formState } = form;
  const { fields, append, remove, move } = useFieldArray({ control, name: 'secoes' });
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  const sensores = useSensors(
    useSensor(PointerSensor),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const soltar = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return;
    move(
      fields.findIndex((f) => f.id === active.id),
      fields.findIndex((f) => f.id === over.id),
    );
  };

  // Preenche uma vez por resposta carregada; um refetch não apaga edições em andamento.
  const preenchidoCom = useRef<DocumentoResponse | null>(null);
  useEffect(() => {
    if (!data || preenchidoCom.current === data) return;
    preenchidoCom.current = data;
    reset(paraFormulario(data));
  }, [data, reset]);

  useEffect(() => onAlteradosChange(formState.isDirty), [formState.isDirty, onAlteradosChange]);

  const salvar = async (valores: FormSecoes) => {
    setSalvando(true);
    setErro(null);
    try {
      const salvo = await apiFetch<DocumentoResponse>(url, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(paraPayload(documento, valores)),
      });
      preenchidoCom.current = salvo;
      queryClient.setQueryData(queryKey, salvo);
      reset(paraFormulario(salvo));
      toast.success('Documento salvo.');
    } catch (e) {
      setErro(saveErrorMessage(e));
    } finally {
      setSalvando(false);
    }
  };

  const remover = async (indice: number) => {
    const ok = await confirm({
      title: `Remover a Seção ${indice + 1}?`,
      description: 'A Seção sai do documento quando você salvar.',
      confirmLabel: 'Remover',
      destructive: true,
    });
    if (ok) remove(indice);
  };

  if (isLoading) return <p className="text-sm text-muted">Carregando documento...</p>;
  if (erroAoCarregar) {
    return (
      <p role="alert" className="text-sm text-error">
        {apiErrorMessage(erroAoCarregar, 'Erro ao carregar o documento.')}
      </p>
    );
  }

  return (
    <FormProvider {...form}>
      <form noValidate onSubmit={handleSubmit(salvar)} className="space-y-4">
        {temContratado(documento) && (
          <RichTextField
            name="contratado"
            label="CONTRATADO"
            hint='Imprime em "1 - DAS PARTES", depois dos dados do cliente.'
          />
        )}

        {fields.length === 0 && <p className="text-sm text-muted">Nenhuma Seção neste documento.</p>}
        <DndContext sensors={sensores} collisionDetection={closestCenter} onDragEnd={soltar}>
          <SortableContext items={fields.map((f) => f.id)} strategy={verticalListSortingStrategy}>
            <ol className="space-y-4">
              {fields.map((item, indice) => (
                <SecaoItem key={item.id} id={item.id}>
                  {(alca) => (
                    <fieldset className="space-y-3 rounded-md border border-border bg-surface p-4">
                      <legend className="px-1 text-sm font-semibold text-text">Seção {indice + 1}</legend>
                      <Field
                        name={`secoes.${indice}.titulo`}
                        id={`${documento}-secao-${item.id}-titulo`}
                        label="Título"
                        maxLength={200}
                        hint="Opcional. Imprime em maiúsculas, numerado pela posição."
                      />
                      <RichTextField
                        name={`secoes.${indice}.corpo`}
                        id={`${documento}-secao-${item.id}-corpo`}
                        label="Corpo"
                      />
                      <div className="flex flex-wrap gap-2">
                        {alca}
                        <Button
                          type="button"
                          variant="subtle"
                          aria-label="Mover para cima"
                          disabled={indice === 0}
                          onClick={() => move(indice, indice - 1)}
                        >
                          ↑
                        </Button>
                        <Button
                          type="button"
                          variant="subtle"
                          aria-label="Mover para baixo"
                          disabled={indice === fields.length - 1}
                          onClick={() => move(indice, indice + 1)}
                        >
                          ↓
                        </Button>
                        <Button type="button" variant="danger" onClick={() => remover(indice)}>
                          Remover
                        </Button>
                      </div>
                    </fieldset>
                  )}
                </SecaoItem>
              ))}
            </ol>
          </SortableContext>
        </DndContext>

        <Button type="button" variant="ghost" onClick={() => append({ titulo: '', corpo: null })}>
          Adicionar seção
        </Button>

        {erro && (
          <p role="alert" className="text-sm text-error">
            {erro}
          </p>
        )}

        <div>
          <Button type="submit" disabled={salvando}>
            {salvando ? 'Salvando...' : 'Salvar documento'}
          </Button>
        </div>
      </form>
    </FormProvider>
  );
}

/**
 * Item arrastável da lista de Seções: o `<li>` se move e a alça (passada ao
 * conteúdo) inicia o arraste, pelo ponteiro ou pelo teclado (Espaço, setas, Espaço).
 */
function SecaoItem({ id, children }: { id: string; children: (alca: React.ReactNode) => React.ReactNode }) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } =
    useSortable({ id });
  const alca = (
    <Button
      ref={setActivatorNodeRef}
      type="button"
      variant="subtle"
      className="cursor-grab touch-none"
      {...attributes}
      {...listeners}
      aria-label="Arrastar para reordenar"
    >
      ⠿
    </Button>
  );
  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={isDragging ? 'relative z-10 opacity-80' : undefined}
    >
      {children(alca)}
    </li>
  );
}
