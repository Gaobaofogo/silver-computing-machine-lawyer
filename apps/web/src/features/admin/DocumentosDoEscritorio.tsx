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

const hasContratado = (documento: Documento) => documento === 'contrato';

/** Corpo de GET/PUT /escritorios/{id}/documentos/{documento}. */
interface DocumentoResponse {
  documento: Documento;
  secoes: { titulo: string | null; corpo: TextoFormatado | null }[];
  contratado?: TextoFormatado | null;
}

interface SecoesFormValues {
  secoes: { titulo: string; corpo: TextoFormatado | null }[];
  contratado: TextoFormatado | null;
}

const toFormValues = (doc: DocumentoResponse | undefined): SecoesFormValues => ({
  secoes: (doc?.secoes ?? []).map((s) => ({ titulo: s.titulo ?? '', corpo: s.corpo ?? null })),
  contratado: doc?.contratado ?? null,
});

/** Título em branco vai como null; `contratado` só no Contrato. */
const toPayload = (documento: Documento, data: SecoesFormValues) => ({
  secoes: data.secoes.map((s) => ({ titulo: s.titulo.trim() || null, corpo: s.corpo })),
  ...(hasContratado(documento) ? { contratado: data.contratado } : {}),
});

/** Erro de validação de uma Seção (`loc: ['body', 'secoes', i, ...]`) → "Seção i+1". */
const secaoLabel = (loc: readonly unknown[]) =>
  loc[1] === 'secoes' && typeof loc[2] === 'number' ? `Seção ${loc[2] + 1}` : null;

const saveErrorMessage = (e: unknown) => apiErrorMessage(e, 'Erro ao salvar o documento.', secaoLabel);

const DISCARD_DIALOG = {
  title: 'Descartar alterações não salvas?',
  confirmLabel: 'Descartar',
  destructive: true,
} as const;

/**
 * Pergunta antes de descartar as alterações dos documentos (true: pode seguir).
 * Para a troca de aba e para os controles da própria página (Cancelar, Voltar).
 */
export const useConfirmDiscardDocumentos = (dirty: boolean) => {
  const confirm = useConfirm();
  return async () => !dirty || confirm(DISCARD_DIALOG);
};

/**
 * Documentos do Escritório: uma aba por documento, cada uma com a sua lista de
 * Seções e o seu Salvar. Sem `escritorioId` (criação) as abas ficam desabilitadas.
 */
export function DocumentosDoEscritorio({
  escritorioId,
  onDirtyChange,
}: {
  escritorioId?: string;
  /** Avisa se a aba aberta tem alterações não salvas. */
  onDirtyChange?: (dirty: boolean) => void;
}) {
  const [activeTab, setActiveTab] = useState<Documento>(DOCUMENTOS[0].slug);
  const [dirty, setDirty] = useState(false);
  const confirmDiscard = useConfirmDiscardDocumentos(dirty);

  useEffect(() => onDirtyChange?.(dirty), [dirty, onDirtyChange]);

  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const changeTab = async (next: string) => {
    if (!(await confirmDiscard())) return;
    setDirty(false);
    setActiveTab(next as Documento);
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
        value={activeTab}
        onValueChange={changeTab}
        tabs={DOCUMENTOS.map(({ slug, label }) => ({
          id: slug,
          label,
          disabled: !escritorioId,
          content: escritorioId ? (
            <DocumentoTab escritorioId={escritorioId} documento={slug} onDirtyChange={setDirty} />
          ) : undefined,
        }))}
      />
    </section>
  );
}

function DocumentoTab({
  escritorioId,
  documento,
  onDirtyChange,
}: {
  escritorioId: string;
  documento: Documento;
  onDirtyChange: (dirty: boolean) => void;
}) {
  const queryClient = useQueryClient();
  const confirm = useConfirm();
  const toast = useToast();
  const queryKey = ['escritorio-documento', escritorioId, documento];
  const url = `/escritorios/${encodeURIComponent(escritorioId)}/documentos/${documento}`;

  const { data, isLoading, error: loadError } = useQuery<DocumentoResponse>({
    queryKey,
    queryFn: () => apiFetch(url),
  });

  const form = useForm<SecoesFormValues>({ defaultValues: toFormValues(undefined) });
  const { control, handleSubmit, reset, formState } = form;
  const { fields, append, remove, move } = useFieldArray({ control, name: 'secoes' });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const sensors = useSensors(
    useSensor(PointerSensor),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const handleDragEnd = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return;
    move(
      fields.findIndex((f) => f.id === active.id),
      fields.findIndex((f) => f.id === over.id),
    );
  };

  // Preenche uma vez por resposta carregada; um refetch não apaga edições em andamento.
  const filledFrom = useRef<DocumentoResponse | null>(null);
  useEffect(() => {
    if (!data || filledFrom.current === data) return;
    filledFrom.current = data;
    reset(toFormValues(data));
  }, [data, reset]);

  useEffect(() => onDirtyChange(formState.isDirty), [formState.isDirty, onDirtyChange]);

  const save = async (values: SecoesFormValues) => {
    setSaving(true);
    setError(null);
    try {
      const saved = await apiFetch<DocumentoResponse>(url, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(toPayload(documento, values)),
      });
      filledFrom.current = saved;
      queryClient.setQueryData(queryKey, saved);
      reset(toFormValues(saved));
      toast.success('Documento salvo.');
    } catch (e) {
      setError(saveErrorMessage(e));
    } finally {
      setSaving(false);
    }
  };

  const removeSecao = async (index: number) => {
    const confirmed = await confirm({
      title: `Remover a Seção ${index + 1}?`,
      description: 'A Seção sai do documento quando você salvar.',
      confirmLabel: 'Remover',
      destructive: true,
    });
    if (confirmed) remove(index);
  };

  if (isLoading) return <p className="text-sm text-muted">Carregando documento...</p>;
  if (loadError) {
    return (
      <p role="alert" className="text-sm text-error">
        {apiErrorMessage(loadError, 'Erro ao carregar o documento.')}
      </p>
    );
  }

  return (
    <FormProvider {...form}>
      <form noValidate onSubmit={handleSubmit(save)} className="space-y-4">
        {hasContratado(documento) && (
          <RichTextField
            name="contratado"
            label="CONTRATADO"
            hint='Imprime em "1 - DAS PARTES", depois dos dados do cliente.'
          />
        )}

        {fields.length === 0 && <p className="text-sm text-muted">Nenhuma Seção neste documento.</p>}
        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
          <SortableContext items={fields.map((f) => f.id)} strategy={verticalListSortingStrategy}>
            <ol className="space-y-4">
              {fields.map((item, index) => (
                <SecaoItem key={item.id} id={item.id}>
                  {(handle) => (
                    <fieldset className="space-y-3 rounded-md border border-border bg-surface p-4">
                      <legend className="px-1 text-sm font-semibold text-text">Seção {index + 1}</legend>
                      <Field
                        name={`secoes.${index}.titulo`}
                        id={`${documento}-secao-${item.id}-titulo`}
                        label="Título"
                        maxLength={200}
                        hint="Opcional. Imprime em maiúsculas, numerado pela posição."
                      />
                      <RichTextField
                        name={`secoes.${index}.corpo`}
                        id={`${documento}-secao-${item.id}-corpo`}
                        label="Corpo"
                      />
                      <div className="flex flex-wrap gap-2">
                        {handle}
                        <Button
                          type="button"
                          variant="subtle"
                          aria-label="Mover para cima"
                          disabled={index === 0}
                          onClick={() => move(index, index - 1)}
                        >
                          ↑
                        </Button>
                        <Button
                          type="button"
                          variant="subtle"
                          aria-label="Mover para baixo"
                          disabled={index === fields.length - 1}
                          onClick={() => move(index, index + 1)}
                        >
                          ↓
                        </Button>
                        <Button type="button" variant="danger" onClick={() => removeSecao(index)}>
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

        {error && (
          <p role="alert" className="text-sm text-error">
            {error}
          </p>
        )}

        <div>
          <Button type="submit" disabled={saving}>
            {saving ? 'Salvando...' : 'Salvar documento'}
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
function SecaoItem({ id, children }: { id: string; children: (handle: React.ReactNode) => React.ReactNode }) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } =
    useSortable({ id });
  const handle = (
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
      {children(handle)}
    </li>
  );
}
