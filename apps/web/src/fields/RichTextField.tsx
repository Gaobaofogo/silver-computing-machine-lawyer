import React, { useEffect } from 'react';
import { EditorContent, useEditor, type Editor } from '@tiptap/react';
import { useController, useFormContext } from 'react-hook-form';
import { controlClass, FieldShell, type BaseFieldProps } from './FieldShell';
import { RichTextToolbar } from './RichTextToolbar';
import { extensoesDoTextoFormatado, type TextoFormatado } from './textoFormatado';

export type { TextoFormatado } from './textoFormatado';

export type RichTextFieldProps = Omit<BaseFieldProps, 'required' | 'rules'> & {
  id?: string;
};

/** Nós que são conteúdo mesmo sem texto (espelho de `_VISIBLE_NODES` no backend). */
const NOS_VISIVEIS = new Set(['table', 'pageBreak']);

const semConteudo = (editor: Editor) => {
  if (!editor.isEmpty) return false;
  let visivel = false;
  editor.state.doc.descendants((no) => {
    if (NOS_VISIVEIS.has(no.type.name)) visivel = true;
    return !visivel;
  });
  return !visivel;
};

/** Valor do campo: o documento do editor, ou null quando não há conteúdo (texto, tabela, quebra de página). */
const valorDo = (editor: Editor): TextoFormatado | null => (semConteudo(editor) ? null : editor.getJSON());

const mesmoConteudo = (editor: Editor, valor: TextoFormatado | null | undefined) =>
  JSON.stringify(valorDo(editor)) === JSON.stringify(valor ?? null);

/**
 * Editor TipTap do elemento do campo (o `contenteditable` com o nome do campo).
 * Os testes o usam para digitar e aplicar comandos que o jsdom não dispara.
 */
export const richTextEditorOf = (element: HTMLElement): Editor => {
  const editor = (element as HTMLElement & { editor?: Editor }).editor;
  if (!editor) throw new Error('O elemento não é o editor de um RichTextField.');
  return editor;
};

/**
 * Campo de texto formatado (ADR-0014) ligado ao formulário do contexto: o valor é
 * o JSON TipTap do corpo, ou null sem texto. Só produz o que a allowlist de
 * `textoFormatado.ts` permite, inclusive ao colar.
 */
export function RichTextField({ name, label, id, hint }: RichTextFieldProps) {
  const { control } = useFormContext();
  const { field } = useController({ name, control });
  const { value, onChange, onBlur } = field;

  const editor = useEditor({
    extensions: extensoesDoTextoFormatado(),
    content: (value as TextoFormatado | null) ?? '',
    onUpdate: ({ editor: e }) => onChange(valorDo(e)),
    onBlur: () => onBlur(),
  });

  // Valor trocado de fora (reset do formulário): leva-o ao editor sem emitir update.
  useEffect(() => {
    if (!editor || editor.isDestroyed || mesmoConteudo(editor, value)) return;
    editor.commands.setContent((value as TextoFormatado | null) ?? '', { emitUpdate: false });
  }, [editor, value]);

  return (
    <FieldShell name={name} label={label} id={id} hint={hint}>
      {(controlProps) => (
        <EditorField editor={editor} label={label} {...controlProps} />
      )}
    </FieldShell>
  );
}

function EditorField({
  editor,
  label,
  id,
  ...aria
}: {
  editor: Editor | null;
  label: string;
  id: string;
  'aria-invalid': boolean;
  'aria-required': boolean | undefined;
  'aria-describedby': string | undefined;
}) {
  const describedBy = aria['aria-describedby'];
  const invalid = aria['aria-invalid'];

  useEffect(() => {
    if (!editor || editor.isDestroyed) return;
    editor.setOptions({
      editorProps: {
        attributes: {
          id,
          role: 'textbox',
          'aria-multiline': 'true',
          'aria-label': label,
          'aria-invalid': String(invalid),
          ...(describedBy ? { 'aria-describedby': describedBy } : {}),
          class: `${controlClass} min-h-24 whitespace-pre-wrap [&_p]:text-justify [&_ul]:list-disc [&_ol]:list-decimal [&_ul]:pl-6 [&_ol]:pl-6 [&_table]:w-full [&_table]:table-fixed [&_table]:border-collapse [&_td]:border [&_td]:border-border [&_td]:px-1 [&_td]:align-top`,
        },
      },
    });
  }, [editor, id, label, invalid, describedBy]);

  return (
    <div>
      <RichTextToolbar editor={editor} label={label} />
      <EditorContent editor={editor} />
    </div>
  );
}
