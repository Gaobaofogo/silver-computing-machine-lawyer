import React from 'react';
import { useEditorState, type ChainedCommands, type Editor } from '@tiptap/react';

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

/**
 * Grupos de botões da barra, na ordem em que aparecem (separados visualmente).
 * Novas formatações (alinhamento, tamanho, cor, listas, tabela, quebra de
 * página) entram como novos grupos aqui.
 */
const GRUPOS: BotaoDaBarra[][] = [MARCAS];

/** Barra de formatação do campo de texto formatado; os comandos agem sobre a seleção. */
export function RichTextToolbar({ editor, label }: { editor: Editor | null; label: string }) {
  const ativos = useEditorState({
    editor,
    selector: ({ editor: e }) => (e ? GRUPOS.map((grupo) => grupo.map((b) => b.ativo(e))) : null),
  });

  return (
    <div
      role="toolbar"
      aria-label={`Formatação de ${label}`}
      className="flex flex-wrap items-center gap-1 rounded-t-md border border-b-0 border-border bg-surface p-1"
    >
      {GRUPOS.map((grupo, g) => (
        <div key={g} role="group" className="flex items-center gap-1">
          {grupo.map((botao, b) => (
            <BotaoDeAlternancia
              key={botao.nome}
              botao={botao}
              ativo={ativos?.[g]?.[b] ?? false}
              onClick={() => editor && botao.aplicar(editor.chain().focus()).run()}
              disabled={!editor}
            />
          ))}
        </div>
      ))}
    </div>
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
