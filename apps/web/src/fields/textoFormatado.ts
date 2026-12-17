import { Extension, Node, type Extensions, type JSONContent } from '@tiptap/react';
import type { Node as NoDoEditor } from '@tiptap/pm/model';
import { Plugin } from '@tiptap/pm/state';
import StarterKit from '@tiptap/starter-kit';
import Highlight from '@tiptap/extension-highlight';
import TextAlign from '@tiptap/extension-text-align';
import { TextStyle } from '@tiptap/extension-text-style';
import { Table, TableCell, TableRow } from '@tiptap/extension-table';

/** Documento TipTap/ProseMirror em JSON: o valor do campo de texto formatado. */
export type TextoFormatado = JSONContent;

/** Alinhamentos do parágrafo; sem escolha, justificado. */
export const ALINHAMENTOS = ['left', 'center', 'right', 'justify'] as const;
export type Alinhamento = (typeof ALINHAMENTOS)[number];

/**
 * Tamanhos do texto: o token fica no atributo `fontSize` da marca `textStyle`
 * (espelho de `TAMANHOS` em `services/texto_formatado.py`; os pontos são do
 * backend: pequeno 8, normal = corpo do documento, grande 12, título 14).
 * "Normal" não grava atributo. `classe` é o tamanho relativo no editor.
 */
export const TAMANHOS = [
  { token: 'pequeno', nome: 'Pequeno', classe: 'text-doc-pequeno' },
  { token: 'normal', nome: 'Normal', classe: '' },
  { token: 'grande', nome: 'Grande', classe: 'text-doc-grande' },
  { token: 'titulo', nome: 'Título', classe: 'text-doc-titulo' },
] as const;
export type TamanhoDoTexto = (typeof TAMANHOS)[number]['token'];

/**
 * Paleta de cores do texto: o hex fica no atributo `color` da marca `textStyle`
 * (espelho de `CORES` em `services/texto_formatado.py`). "Padrão" não grava cor:
 * o PDF usa a cor do corpo de cada documento. `classe` é a cor no editor
 * (variáveis `--color-doc-*` do tema).
 */
export const CORES = [
  { hex: null, nome: 'Padrão', classe: '' },
  { hex: '#000000', nome: 'Preto', classe: 'text-doc-preto' },
  { hex: '#8b0000', nome: 'Vermelho escuro', classe: 'text-doc-vermelho-escuro' },
  { hex: '#00008b', nome: 'Azul escuro', classe: 'text-doc-azul-escuro' },
  { hex: '#006400', nome: 'Verde escuro', classe: 'text-doc-verde-escuro' },
] as const;
export type CorDoTexto = NonNullable<(typeof CORES)[number]['hex']>;

const tamanhoDoToken = (token: unknown) => TAMANHOS.find((t) => t.token === token && t.token !== 'normal');
const corDoHex = (hex: unknown) => CORES.find((c) => c.hex !== null && c.hex === hex);

/**
 * Marca `textStyle` só com tamanho e cor da allowlist. No editor ela vira um
 * `<span data-tamanho data-cor class>` (classes do tema, sem estilo inline); ao
 * colar, só esses spans voltam a ser a marca, então tamanhos e cores de fora
 * (Word, Google Docs) são descartados.
 */
const EstiloDoTexto = TextStyle.extend({
  parseHTML() {
    return [
      {
        tag: 'span',
        consuming: false,
        getAttrs: (el) =>
          tamanhoDoToken(el.getAttribute('data-tamanho')) || corDoHex(el.getAttribute('data-cor')) ? null : false,
      },
    ];
  },
  addAttributes() {
    return {
      fontSize: {
        default: null,
        parseHTML: (el) => tamanhoDoToken(el.getAttribute('data-tamanho'))?.token ?? null,
        renderHTML: ({ fontSize }) => {
          const tamanho = tamanhoDoToken(fontSize);
          return tamanho ? { 'data-tamanho': tamanho.token, class: tamanho.classe } : {};
        },
      },
      color: {
        default: null,
        parseHTML: (el) => corDoHex(el.getAttribute('data-cor'))?.hex ?? null,
        renderHTML: ({ color }) => {
          const cor = corDoHex(color);
          return cor ? { 'data-cor': cor.hex, class: cor.classe } : {};
        },
      },
    };
  },
});

/** Listas aninham no máximo 3 níveis (espelho de `MAX_NIVEIS_DE_LISTA` no backend). */
export const MAX_NIVEIS_DE_LISTA = 3;
const TIPOS_DE_LISTA = new Set(['bulletList', 'orderedList']);

/** Maior nível de lista dentro de `no` (0: nenhuma lista). */
const niveisDeLista = (no: NoDoEditor, nivel = 0): number => {
  const aqui = TIPOS_DE_LISTA.has(no.type.name) ? nivel + 1 : nivel;
  let maior = aqui;
  no.forEach((filho) => {
    maior = Math.max(maior, niveisDeLista(filho, aqui));
  });
  return maior;
};

/**
 * Recusa toda mudança que deixaria uma lista com mais de `MAX_NIVEIS_DE_LISTA`
 * níveis (Tab num item do 3º nível, colar listas mais fundas): o documento fica
 * como estava.
 */
const LimiteDeNiveisDeLista = Extension.create({
  name: 'limiteDeNiveisDeLista',
  addProseMirrorPlugins() {
    return [
      new Plugin({
        filterTransaction: (tr) => !tr.docChanged || niveisDeLista(tr.doc) <= MAX_NIVEIS_DE_LISTA,
      }),
    ];
  },
});

/**
 * Tabelas simples (espelho do backend): célula só com parágrafos, sem mesclagem
 * (colspan = rowspan = 1) e sem cabeçalho. Ao colar, `<th>` vira célula comum e
 * colspan/rowspan são ignorados (o editor completa as linhas que ficarem curtas).
 */
const umaColuna = { default: 1, parseHTML: () => 1, renderHTML: () => ({}) };

const CelulaDaTabela = TableCell.extend({
  content: 'paragraph+',
  parseHTML() {
    return [{ tag: 'td' }, { tag: 'th' }];
  },
  addAttributes() {
    // Só os atributos da allowlist (sem `align`): colwidth fica null (o PDF divide igualmente).
    return { colspan: umaColuna, rowspan: umaColuna, colwidth: { default: null, parseHTML: () => null, renderHTML: () => ({}) } };
  },
});

const LinhaDaTabela = TableRow.extend({ content: 'tableCell+' });

/**
 * Quebra de página manual (nó `pageBreak`, espelho do backend): sem atributos
 * nem conteúdo. No PDF fecha a página e segue na de continuação; no editor é um
 * marcador visível "Quebra de página".
 */
const QuebraDePagina = Node.create({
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
const NOS_SO_NO_TOPO = new Set(['table', 'pageBreak']);

const noForaDoTopo = (doc: NoDoEditor): boolean => {
  let fora = false;
  doc.descendants((no, _pos, pai) => {
    if (NOS_SO_NO_TOPO.has(no.type.name) && pai !== doc) fora = true;
    return !fora;
  });
  return fora;
};

/** Recusa toda mudança que poria uma tabela ou quebra de página fora do topo (inserir numa lista, colar). */
const SoNoTopo = Extension.create({
  name: 'soNoTopo',
  addProseMirrorPlugins() {
    return [new Plugin({ filterTransaction: (tr) => !tr.docChanged || !noForaDoTopo(tr.doc) })];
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
export const extensoesDoTextoFormatado = (): Extensions => [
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
  TextAlign.configure({ types: ['paragraph'], alignments: [...ALINHAMENTOS], defaultAlignment: 'justify' }),
  EstiloDoTexto,
  LimiteDeNiveisDeLista,
  Table.configure({ resizable: false, allowTableNodeSelection: false }),
  LinhaDaTabela,
  CelulaDaTabela,
  QuebraDePagina,
  SoNoTopo,
];
