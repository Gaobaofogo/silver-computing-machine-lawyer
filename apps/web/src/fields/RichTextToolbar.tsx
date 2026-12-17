import React from 'react';
import { useEditorState, type ChainedCommands, type Editor } from '@tiptap/react';
import { CORES, TAMANHOS, type Alinhamento } from './textoFormatado';

/**
 * Um botão de alternância da barra: nome acessível (em português), o rótulo
 * visível, se está ativo na seleção e o comando que aplica.
 */
export type BotaoDaBarra = {
  nome: string;
  rotulo: React.ReactNode;
  ativo: (editor: Editor) => boolean;
  aplicar: (chain: ChainedCommands) => ChainedCommands;
};

/**
 * Um seletor da barra (lista de opções): nome acessível (em português), as
 * opções, o valor da seleção e o comando que aplica a opção escolhida.
 */
export type SeletorDaBarra = {
  nome: string;
  opcoes: readonly { valor: string; nome: string }[];
  valor: (editor: Editor) => string;
  aplicar: (chain: ChainedCommands, valor: string) => ChainedCommands;
};

/** Item da barra: botão de alternância ou seletor. */
export type ItemDaBarra = BotaoDaBarra | SeletorDaBarra;

const ehSeletor = (item: ItemDaBarra): item is SeletorDaBarra => 'opcoes' in item;

/** Estado do item na seleção: ligado/desligado (botão) ou a opção atual (seletor). */
const estadoDo = (item: ItemDaBarra, editor: Editor): boolean | string =>
  ehSeletor(item) ? item.valor(editor) : item.ativo(editor);

/** Marcas inline do texto formatado (allowlist em `textoFormatado.ts`). */
const MARCAS: BotaoDaBarra[] = [
  { nome: 'Negrito', rotulo: <b>N</b>, ativo: (e) => e.isActive('bold'), aplicar: (c) => c.toggleBold() },
  { nome: 'Itálico', rotulo: <i>I</i>, ativo: (e) => e.isActive('italic'), aplicar: (c) => c.toggleItalic() },
  { nome: 'Sublinhado', rotulo: <u>S</u>, ativo: (e) => e.isActive('underline'), aplicar: (c) => c.toggleUnderline() },
  { nome: 'Tachado', rotulo: <s>T</s>, ativo: (e) => e.isActive('strike'), aplicar: (c) => c.toggleStrike() },
  {
    nome: 'Realçar',
    rotulo: <mark>R</mark>,
    ativo: (e) => e.isActive('highlight'),
    aplicar: (c) => c.toggleHighlight(),
  },
];

const botaoDeAlinhamento = (alinhamento: Alinhamento, nome: string, rotulo: string): BotaoDaBarra => ({
  nome,
  rotulo,
  ativo: (e) => e.isActive({ textAlign: alinhamento }),
  aplicar: (c) => c.setTextAlign(alinhamento),
});

/** Alinhamento do parágrafo; o padrão é justificado. */
const ALINHAMENTO: BotaoDaBarra[] = [
  botaoDeAlinhamento('left', 'Alinhar à esquerda', '⇤'),
  botaoDeAlinhamento('center', 'Centralizar', '↔'),
  botaoDeAlinhamento('right', 'Alinhar à direita', '⇥'),
  botaoDeAlinhamento('justify', 'Justificar', '☰'),
];

/** Grava (ou, com null, tira) um atributo da marca `textStyle` na seleção. */
const estiloDoTexto = (chain: ChainedCommands, atributo: 'fontSize' | 'color', valor: string | null) =>
  valor ? chain.setMark('textStyle', { [atributo]: valor }) : chain.setMark('textStyle', { [atributo]: null }).removeEmptyTextStyle();

/** Tamanho e cor do texto (tokens e paleta em `textoFormatado.ts`). */
const TAMANHO_E_COR: SeletorDaBarra[] = [
  {
    nome: 'Tamanho do texto',
    opcoes: TAMANHOS.map((t) => ({ valor: t.token, nome: t.nome })),
    valor: (e) => (e.getAttributes('textStyle').fontSize as string | null) ?? 'normal',
    aplicar: (c, valor) => estiloDoTexto(c, 'fontSize', valor === 'normal' ? null : valor),
  },
  {
    nome: 'Cor do texto',
    opcoes: CORES.map((c) => ({ valor: c.hex ?? '', nome: c.nome })),
    valor: (e) => (e.getAttributes('textStyle').color as string | null) ?? '',
    aplicar: (c, valor) => estiloDoTexto(c, 'color', valor || null),
  },
];

/** Listas com marcadores e numeradas; o nível muda com Tab/Shift+Tab no item. */
const LISTAS: BotaoDaBarra[] = [
  {
    nome: 'Lista com marcadores',
    rotulo: '•≡',
    ativo: (e) => e.isActive('bulletList'),
    aplicar: (c) => c.toggleBulletList(),
  },
  {
    nome: 'Lista numerada',
    rotulo: '1.≡',
    ativo: (e) => e.isActive('orderedList'),
    aplicar: (c) => c.toggleOrderedList(),
  },
];

/**
 * Grupos de itens da barra, na ordem em que aparecem (separados visualmente).
 * Novas formatações (tabela, quebra de página) entram como novos grupos
 * aqui: botões (`BotaoDaBarra`) ou seletores (`SeletorDaBarra`).
 */
const GRUPOS: ItemDaBarra[][] = [MARCAS, ALINHAMENTO, TAMANHO_E_COR, LISTAS];

/** Barra de formatação do campo de texto formatado; os comandos agem sobre a seleção. */
export function RichTextToolbar({ editor, label }: { editor: Editor | null; label: string }) {
  const ativos = useEditorState({
    editor,
    selector: ({ editor: e }) => (e ? GRUPOS.map((grupo) => grupo.map((item) => estadoDo(item, e))) : null),
  });

  return (
    <div
      role="toolbar"
      aria-label={`Formatação de ${label}`}
      className="flex flex-wrap items-center gap-1 rounded-t-md border border-b-0 border-border bg-surface p-1"
    >
      {GRUPOS.map((grupo, g) => (
        <div key={g} role="group" className="flex items-center gap-1">
          {grupo.map((item, i) => {
            const estado = ativos?.[g]?.[i];
            return ehSeletor(item) ? (
              <Seletor
                key={item.nome}
                seletor={item}
                valor={typeof estado === 'string' ? estado : ''}
                onChange={(valor) => editor && item.aplicar(editor.chain().focus(), valor).run()}
                disabled={!editor}
              />
            ) : (
              <BotaoDeAlternancia
                key={item.nome}
                botao={item}
                ativo={estado === true}
                onClick={() => editor && item.aplicar(editor.chain().focus()).run()}
                disabled={!editor}
              />
            );
          })}
        </div>
      ))}
    </div>
  );
}

function Seletor({ seletor, valor, onChange, disabled }: {
  seletor: SeletorDaBarra;
  valor: string;
  onChange: (valor: string) => void;
  disabled: boolean;
}) {
  return (
    <select
      aria-label={seletor.nome}
      title={seletor.nome}
      value={valor}
      disabled={disabled}
      onChange={(event) => onChange(event.target.value)}
      className="rounded border border-border bg-background px-1 py-1 text-sm text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-50"
    >
      {seletor.opcoes.map((opcao) => (
        <option key={opcao.valor} value={opcao.valor}>
          {opcao.nome}
        </option>
      ))}
    </select>
  );
}

function BotaoDeAlternancia({ botao, ativo, onClick, disabled }: {
  botao: BotaoDaBarra;
  ativo: boolean;
  onClick: () => void;
  disabled: boolean;
}) {
  return (
    <button
      type="button"
      aria-label={botao.nome}
      title={botao.nome}
      aria-pressed={ativo}
      disabled={disabled}
      // Não tira o foco (e a seleção) do editor.
      onMouseDown={(event) => event.preventDefault()}
      onClick={onClick}
      className={`min-w-8 rounded px-2 py-1 text-sm text-text transition-colors hover:bg-primary/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-50 ${
        ativo ? 'bg-primary/15' : ''
      }`}
    >
      {botao.rotulo}
    </button>
  );
}
