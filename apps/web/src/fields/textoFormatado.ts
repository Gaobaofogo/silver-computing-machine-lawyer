import type { Extensions, JSONContent } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Highlight from '@tiptap/extension-highlight';
import TextAlign from '@tiptap/extension-text-align';

/** Documento TipTap/ProseMirror em JSON: o valor do campo de texto formatado. */
export type TextoFormatado = JSONContent;

/**
 * Allowlist do texto formatado no editor (espelho de `services/texto_formatado.py`).
 * O schema do editor só tem o que está aqui, então colar de Word/Google Docs
 * descarta o resto. Hoje: parágrafos (justificados), quebras de linha e as
 * marcas negrito, itálico, sublinhado, tachado e realce (só amarelo, sem cor no
 * JSON). Cada nova formatação entra aqui (extensão) e na barra do campo
 * (`RichTextToolbar.tsx`).
 */
export const extensoesDoTextoFormatado = (): Extensions => [
  StarterKit.configure({
    blockquote: false,
    bulletList: false,
    code: false,
    codeBlock: false,
    heading: false,
    horizontalRule: false,
    link: false,
    listItem: false,
    listKeymap: false,
    orderedList: false,
    trailingNode: false,
  }),
  Highlight.configure({ multicolor: false }),
  TextAlign.configure({ types: ['paragraph'], alignments: ['justify'], defaultAlignment: 'justify' }),
];
