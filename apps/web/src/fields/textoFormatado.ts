import { Extension, Node, type Extensions, type JSONContent } from '@tiptap/react';
import type { Node as EditorNode } from '@tiptap/pm/model';
import { Plugin } from '@tiptap/pm/state';
import StarterKit from '@tiptap/starter-kit';
import Highlight from '@tiptap/extension-highlight';
import TextAlign from '@tiptap/extension-text-align';
import { TextStyle } from '@tiptap/extension-text-style';
import { Table, TableCell, TableRow } from '@tiptap/extension-table';

/** Documento TipTap/ProseMirror em JSON: o valor do campo de texto formatado. */
export type TextoFormatado = JSONContent;

/** Alinhamentos do parágrafo; sem escolha, justificado. */
export const ALIGNMENTS = ['left', 'center', 'right', 'justify'] as const;
export type Alignment = (typeof ALIGNMENTS)[number];

/**
 * Tamanhos do texto: o token fica no atributo `fontSize` da marca `textStyle`
 * (espelho de `TAMANHOS` em `services/texto_formatado.py`; os pontos são do
 * backend: pequeno 8, normal = corpo do documento, grande 12, título 14).
 * "Normal" não grava atributo. `className` é o tamanho relativo no editor.
 */
export const TAMANHOS = [
  { token: 'pequeno', label: 'Pequeno', className: 'text-doc-pequeno' },
  { token: 'normal', label: 'Normal', className: '' },
  { token: 'grande', label: 'Grande', className: 'text-doc-grande' },
  { token: 'titulo', label: 'Título', className: 'text-doc-titulo' },
] as const;
export type TextSize = (typeof TAMANHOS)[number]['token'];

/**
 * Paleta de cores do texto: o hex fica no atributo `color` da marca `textStyle`
 * (espelho de `CORES` em `services/texto_formatado.py`). "Padrão" não grava cor:
 * o PDF usa a cor do corpo de cada documento. `className` é a cor no editor
 * (variáveis `--color-doc-*` do tema).
 */
export const CORES = [
  { hex: null, label: 'Padrão', className: '' },
  { hex: '#000000', label: 'Preto', className: 'text-doc-preto' },
  { hex: '#8b0000', label: 'Vermelho escuro', className: 'text-doc-vermelho-escuro' },
  { hex: '#00008b', label: 'Azul escuro', className: 'text-doc-azul-escuro' },
  { hex: '#006400', label: 'Verde escuro', className: 'text-doc-verde-escuro' },
] as const;
export type TextColor = NonNullable<(typeof CORES)[number]['hex']>;

const sizeOfToken = (token: unknown) => TAMANHOS.find((t) => t.token === token && t.token !== 'normal');
const colorOfHex = (hex: unknown) => CORES.find((c) => c.hex !== null && c.hex === hex);

/**
 * Marca `textStyle` só com tamanho e cor da allowlist. No editor ela vira um
 * `<span data-tamanho data-cor class>` (classes do tema, sem estilo inline); ao
 * colar, só esses spans voltam a ser a marca, então tamanhos e cores de fora
 * (Word, Google Docs) são descartados.
 */
const AllowedTextStyle = TextStyle.extend({
  parseHTML() {
    return [
      {
        tag: 'span',
        consuming: false,
        getAttrs: (el) =>
          sizeOfToken(el.getAttribute('data-tamanho')) || colorOfHex(el.getAttribute('data-cor')) ? null : false,
      },
    ];
  },
  addAttributes() {
    return {
      fontSize: {
        default: null,
        parseHTML: (el) => sizeOfToken(el.getAttribute('data-tamanho'))?.token ?? null,
        renderHTML: ({ fontSize }) => {
          const option = sizeOfToken(fontSize);
          return option ? { 'data-tamanho': option.token, class: option.className } : {};
        },
      },
      color: {
        default: null,
        parseHTML: (el) => colorOfHex(el.getAttribute('data-cor'))?.hex ?? null,
        renderHTML: ({ color }) => {
          const option = colorOfHex(color);
          return option ? { 'data-cor': option.hex, class: option.className } : {};
        },
      },
    };
  },
});

/** Listas aninham no máximo 3 níveis (espelho de `MAX_LIST_DEPTH` no backend). */
export const MAX_LIST_DEPTH = 3;
const LIST_TYPES = new Set(['bulletList', 'orderedList']);

/** Maior nível de lista dentro de `node` (0: nenhuma lista). */
const listDepth = (node: EditorNode, depth = 0): number => {
  const here = LIST_TYPES.has(node.type.name) ? depth + 1 : depth;
  let deepest = here;
  node.forEach((child) => {
    deepest = Math.max(deepest, listDepth(child, here));
  });
  return deepest;
};

/**
 * Recusa toda mudança que deixaria uma lista com mais de `MAX_LIST_DEPTH`
 * níveis (Tab num item do 3º nível, colar listas mais fundas): o documento fica
 * como estava.
 */
const ListDepthLimit = Extension.create({
  name: 'listDepthLimit',
  addProseMirrorPlugins() {
    return [
      new Plugin({
        filterTransaction: (tr) => !tr.docChanged || listDepth(tr.doc) <= MAX_LIST_DEPTH,
      }),
    ];
  },
});

/**
 * Tabelas simples (espelho do backend): célula só com parágrafos, sem mesclagem
 * (colspan = rowspan = 1) e sem cabeçalho. Ao colar, `<th>` vira célula comum e
 * colspan/rowspan são ignorados (o editor completa as linhas que ficarem curtas).
 */
const singleSpan = { default: 1, parseHTML: () => 1, renderHTML: () => ({}) };

const SimpleTableCell = TableCell.extend({
  content: 'paragraph+',
  parseHTML() {
    return [{ tag: 'td' }, { tag: 'th' }];
  },
  addAttributes() {
    // Só os atributos da allowlist (sem `align`): colwidth fica null (o PDF divide igualmente).
    return { colspan: singleSpan, rowspan: singleSpan, colwidth: { default: null, parseHTML: () => null, renderHTML: () => ({}) } };
  },
});

const SimpleTableRow = TableRow.extend({ content: 'tableCell+' });

/**
 * Quebra de página manual (nó `pageBreak`, espelho do backend): sem atributos
 * nem conteúdo. No PDF fecha a página e segue na de continuação; no editor é um
 * marcador visível "Quebra de página".
 */
const PageBreak = Node.create({
  name: 'pageBreak',
  group: 'block',
  atom: true,
  selectable: true,
  parseHTML() {
    return [{ tag: 'div[data-quebra-de-pagina]' }];
  },
  renderHTML() {
    return [
      'div',
      {
        'data-quebra-de-pagina': '',
        class: 'my-2 select-none border-t border-dashed border-border pt-1 text-center text-xs text-muted',
      },
      'Quebra de página',
    ];
  },
});

/** Nós só permitidos no topo do documento: nunca dentro de lista nem de tabela. */
const TOP_LEVEL_ONLY_NODES = new Set(['table', 'pageBreak']);

const hasNestedTopLevelOnlyNode = (doc: EditorNode): boolean => {
  let nested = false;
  doc.descendants((node, _pos, parent) => {
    if (TOP_LEVEL_ONLY_NODES.has(node.type.name) && parent !== doc) nested = true;
    return !nested;
  });
  return nested;
};

/** Recusa toda mudança que poria uma tabela ou quebra de página fora do topo (inserir numa lista, colar). */
const TopLevelOnly = Extension.create({
  name: 'topLevelOnly',
  addProseMirrorPlugins() {
    return [new Plugin({ filterTransaction: (tr) => !tr.docChanged || !hasNestedTopLevelOnlyNode(tr.doc) })];
  },
});

/**
 * Allowlist do texto formatado no editor (espelho de `services/texto_formatado.py`).
 * O schema do editor só tem o que está aqui, então colar de Word/Google Docs
 * descarta o resto. Hoje: parágrafos (alinhados; padrão justificado), quebras de
 * linha, listas com marcadores e numeradas (até 3 níveis; Tab/Shift+Tab mudam o
 * nível), as marcas negrito, itálico, sublinhado, tachado e realce (só amarelo,
 * sem cor no JSON), a marca `textStyle` com tamanho e cor (tokens acima),
 * tabelas simples e a quebra de página (acima; ambas só no topo). Cada nova formatação entra aqui (extensão) e na barra
 * do campo (`RichTextToolbar.tsx`).
 */
export const textoFormatadoExtensions = (): Extensions => [
  StarterKit.configure({
    blockquote: false,
    code: false,
    codeBlock: false,
    heading: false,
    horizontalRule: false,
    link: false,
    trailingNode: false,
  }),
  Highlight.configure({ multicolor: false }),
  TextAlign.configure({ types: ['paragraph'], alignments: [...ALIGNMENTS], defaultAlignment: 'justify' }),
  AllowedTextStyle,
  ListDepthLimit,
  Table.configure({ resizable: false, allowTableNodeSelection: false }),
  SimpleTableRow,
  SimpleTableCell,
  PageBreak,
  TopLevelOnly,
];
