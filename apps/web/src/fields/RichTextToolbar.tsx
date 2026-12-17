import React from 'react';
import { useEditorState, type ChainedCommands, type Editor } from '@tiptap/react';
import { CORES, TAMANHOS, type Alignment } from './textoFormatado';

/**
 * Um botão de alternância da barra: nome acessível (em português), o rótulo
 * visível, se está ativo na seleção e o comando que aplica.
 */
export type ToolbarToggle = {
  name: string;
  icon: React.ReactNode;
  isActive: (editor: Editor) => boolean;
  apply: (chain: ChainedCommands) => ChainedCommands;
};

/**
 * Um seletor da barra (lista de opções): nome acessível (em português), as
 * opções, o valor da seleção e o comando que aplica a opção escolhida.
 */
export type ToolbarSelect = {
  name: string;
  options: readonly { value: string; label: string }[];
  value: (editor: Editor) => string;
  apply: (chain: ChainedCommands, value: string) => ChainedCommands;
};

/**
 * Uma ação da barra (botão sem estado ligado/desligado, ex.: inserir tabela):
 * nome acessível (em português), o rótulo visível, se está disponível na
 * seleção (senão fica desabilitada) e o comando que executa.
 */
export type ToolbarAction = {
  name: string;
  icon: React.ReactNode;
  isEnabled: (editor: Editor) => boolean;
  run: (chain: ChainedCommands) => ChainedCommands;
};

/** Item da barra: botão de alternância, seletor ou ação. */
export type ToolbarItem = ToolbarToggle | ToolbarSelect | ToolbarAction;

const isSelect = (item: ToolbarItem): item is ToolbarSelect => 'options' in item;
const isAction = (item: ToolbarItem): item is ToolbarAction => 'run' in item;

/**
 * Estado do item na seleção: ligado/desligado (botão), a opção atual (seletor)
 * ou disponível/indisponível (ação).
 */
const stateOf = (item: ToolbarItem, editor: Editor): boolean | string => {
  if (isSelect(item)) return item.value(editor);
  if (isAction(item)) return item.isEnabled(editor);
  return item.isActive(editor);
};

/** Marcas inline do texto formatado (allowlist em `textoFormatado.ts`). */
const MARKS: ToolbarToggle[] = [
  { name: 'Negrito', icon: <b>N</b>, isActive: (e) => e.isActive('bold'), apply: (c) => c.toggleBold() },
  { name: 'Itálico', icon: <i>I</i>, isActive: (e) => e.isActive('italic'), apply: (c) => c.toggleItalic() },
  { name: 'Sublinhado', icon: <u>S</u>, isActive: (e) => e.isActive('underline'), apply: (c) => c.toggleUnderline() },
  { name: 'Tachado', icon: <s>T</s>, isActive: (e) => e.isActive('strike'), apply: (c) => c.toggleStrike() },
  {
    name: 'Realçar',
    icon: <mark>R</mark>,
    isActive: (e) => e.isActive('highlight'),
    apply: (c) => c.toggleHighlight(),
  },
];

const alignmentToggle = (alignment: Alignment, name: string, icon: string): ToolbarToggle => ({
  name,
  icon,
  isActive: (e) => e.isActive({ textAlign: alignment }),
  apply: (c) => c.setTextAlign(alignment),
});

/** Alinhamento do parágrafo; o padrão é justificado. */
const ALIGNMENT: ToolbarToggle[] = [
  alignmentToggle('left', 'Alinhar à esquerda', '⇤'),
  alignmentToggle('center', 'Centralizar', '↔'),
  alignmentToggle('right', 'Alinhar à direita', '⇥'),
  alignmentToggle('justify', 'Justificar', '☰'),
];

/** Grava (ou, com null, tira) um atributo da marca `textStyle` na seleção. */
const setTextStyle = (chain: ChainedCommands, attribute: 'fontSize' | 'color', value: string | null) =>
  value ? chain.setMark('textStyle', { [attribute]: value }) : chain.setMark('textStyle', { [attribute]: null }).removeEmptyTextStyle();

/** Tamanho e cor do texto (tokens e paleta em `textoFormatado.ts`). */
const SIZE_AND_COLOR: ToolbarSelect[] = [
  {
    name: 'Tamanho do texto',
    options: TAMANHOS.map((t) => ({ value: t.token, label: t.label })),
    value: (e) => (e.getAttributes('textStyle').fontSize as string | null) ?? 'normal',
    apply: (c, value) => setTextStyle(c, 'fontSize', value === 'normal' ? null : value),
  },
  {
    name: 'Cor do texto',
    options: CORES.map((c) => ({ value: c.hex ?? '', label: c.label })),
    value: (e) => (e.getAttributes('textStyle').color as string | null) ?? '',
    apply: (c, value) => setTextStyle(c, 'color', value || null),
  },
];

/** Listas com marcadores e numeradas; o nível muda com Tab/Shift+Tab no item. */
const LISTS: ToolbarToggle[] = [
  {
    name: 'Lista com marcadores',
    icon: '•≡',
    isActive: (e) => e.isActive('bulletList'),
    apply: (c) => c.toggleBulletList(),
  },
  {
    name: 'Lista numerada',
    icon: '1.≡',
    isActive: (e) => e.isActive('orderedList'),
    apply: (c) => c.toggleOrderedList(),
  },
];

const inTable = (e: Editor) => e.isActive('table');
/** Cursor no topo do documento: fora de lista e de tabela (onde cabem tabela e quebra de página). */
const atTopLevel = (e: Editor) => !inTable(e) && !e.isActive('bulletList') && !e.isActive('orderedList');
const tableAction = (name: string, icon: string, run: ToolbarAction['run']): ToolbarAction => ({
  name,
  icon,
  isEnabled: inTable,
  run,
});

/**
 * Tabelas simples: inserir (fora de lista e de tabela; 2×2, sem cabeçalho) e,
 * com o cursor numa célula, linhas, colunas e excluir. Sem mesclar células.
 */
const TABLE: ToolbarAction[] = [
  {
    name: 'Inserir tabela',
    icon: '⊞',
    isEnabled: atTopLevel,
    run: (c) => c.insertTable({ rows: 2, cols: 2, withHeaderRow: false }),
  },
  tableAction('Adicionar linha abaixo', '+≡', (c) => c.addRowAfter()),
  tableAction('Remover linha', '−≡', (c) => c.deleteRow()),
  tableAction('Adicionar coluna à direita', '+⫴', (c) => c.addColumnAfter()),
  tableAction('Remover coluna', '−⫴', (c) => c.deleteColumn()),
  tableAction('Excluir tabela', '⊠', (c) => c.deleteTable()),
];

/** Quebra de página manual: só no topo do documento (fora de lista e de tabela). */
const PAGE_BREAK: ToolbarAction[] = [
  {
    name: 'Quebra de página',
    icon: '⤓',
    isEnabled: atTopLevel,
    run: (c) => c.insertContent({ type: 'pageBreak' }),
  },
];

/**
 * Grupos de itens da barra, na ordem em que aparecem (separados visualmente).
 * Novas formatações entram como novos grupos aqui: botões
 * (`ToolbarToggle`), seletores (`ToolbarSelect`) ou ações (`ToolbarAction`).
 */
const GROUPS: ToolbarItem[][] = [MARKS, ALIGNMENT, SIZE_AND_COLOR, LISTS, TABLE, PAGE_BREAK];

/** Barra de formatação do campo de texto formatado; os comandos agem sobre a seleção. */
export function RichTextToolbar({ editor, label }: { editor: Editor | null; label: string }) {
  const states = useEditorState({
    editor,
    selector: ({ editor: e }) => (e ? GROUPS.map((group) => group.map((item) => stateOf(item, e))) : null),
  });

  return (
    <div
      role="toolbar"
      aria-label={`Formatação de ${label}`}
      className="flex flex-wrap items-center gap-1 rounded-t-md border border-b-0 border-border bg-surface p-1"
    >
      {GROUPS.map((group, g) => (
        <div key={g} role="group" className="flex items-center gap-1">
          {group.map((item, i) => {
            const state = states?.[g]?.[i];
            if (isAction(item)) {
              return (
                <ActionButton
                  key={item.name}
                  action={item}
                  onClick={() => editor && item.run(editor.chain().focus()).run()}
                  disabled={!editor || state !== true}
                />
              );
            }
            return isSelect(item) ? (
              <SelectControl
                key={item.name}
                select={item}
                value={typeof state === 'string' ? state : ''}
                onChange={(value) => editor && item.apply(editor.chain().focus(), value).run()}
                disabled={!editor}
              />
            ) : (
              <ToggleButton
                key={item.name}
                toggle={item}
                isActive={state === true}
                onClick={() => editor && item.apply(editor.chain().focus()).run()}
                disabled={!editor}
              />
            );
          })}
        </div>
      ))}
    </div>
  );
}

function SelectControl({ select, value, onChange, disabled }: {
  select: ToolbarSelect;
  value: string;
  onChange: (value: string) => void;
  disabled: boolean;
}) {
  return (
    <select
      aria-label={select.name}
      title={select.name}
      value={value}
      disabled={disabled}
      onChange={(event) => onChange(event.target.value)}
      className="rounded border border-border bg-background px-1 py-1 text-sm text-text focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-50"
    >
      {select.options.map((option) => (
        <option key={option.value} value={option.value}>
          {option.label}
        </option>
      ))}
    </select>
  );
}

const buttonClass =
  'min-w-8 rounded px-2 py-1 text-sm text-text transition-colors hover:bg-primary/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-50';

function ActionButton({ action, onClick, disabled }: { action: ToolbarAction; onClick: () => void; disabled: boolean }) {
  return (
    <button
      type="button"
      aria-label={action.name}
      title={action.name}
      disabled={disabled}
      // Não tira o foco (e a seleção) do editor.
      onMouseDown={(event) => event.preventDefault()}
      onClick={onClick}
      className={buttonClass}
    >
      {action.icon}
    </button>
  );
}

function ToggleButton({ toggle, isActive, onClick, disabled }: {
  toggle: ToolbarToggle;
  isActive: boolean;
  onClick: () => void;
  disabled: boolean;
}) {
  return (
    <button
      type="button"
      aria-label={toggle.name}
      title={toggle.name}
      aria-pressed={isActive}
      disabled={disabled}
      // Não tira o foco (e a seleção) do editor.
      onMouseDown={(event) => event.preventDefault()}
      onClick={onClick}
      className={`${buttonClass} ${isActive ? 'bg-primary/15' : ''}`}
    >
      {toggle.icon}
    </button>
  );
}
