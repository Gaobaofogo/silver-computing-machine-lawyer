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

/**
 * Uma ação da barra (botão sem estado ligado/desligado, ex.: inserir tabela):
 * nome acessível (em português), o rótulo visível, se está disponível na
 * seleção (senão fica desabilitada) e o comando que executa.
 */
export type AcaoDaBarra = {
  nome: string;
  rotulo: React.ReactNode;
  disponivel: (editor: Editor) => boolean;
  executar: (chain: ChainedCommands) => ChainedCommands;
};

/** Item da barra: botão de alternância, seletor ou ação. */
export type ItemDaBarra = BotaoDaBarra | SeletorDaBarra | AcaoDaBarra;

const ehSeletor = (item: ItemDaBarra): item is SeletorDaBarra => 'opcoes' in item;
const ehAcao = (item: ItemDaBarra): item is AcaoDaBarra => 'executar' in item;

/**
 * Estado do item na seleção: ligado/desligado (botão), a opção atual (seletor)
 * ou disponível/indisponível (ação).
 */
const estadoDo = (item: ItemDaBarra, editor: Editor): boolean | string => {
  if (ehSeletor(item)) return item.valor(editor);
  if (ehAcao(item)) return item.disponivel(editor);
  return item.ativo(editor);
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

const naTabela = (e: Editor) => e.isActive('table');
/** Cursor no topo do documento: fora de lista e de tabela (onde cabem tabela e quebra de página). */
const noTopo = (e: Editor) => !naTabela(e) && !e.isActive('bulletList') && !e.isActive('orderedList');
const acaoDeTabela = (nome: string, rotulo: string, executar: AcaoDaBarra['executar']): AcaoDaBarra => ({
  nome,
  rotulo,
  disponivel: naTabela,
  executar,
});

/**
 * Tabelas simples: inserir (fora de lista e de tabela; 2×2, sem cabeçalho) e,
 * com o cursor numa célula, linhas, colunas e excluir. Sem mesclar células.
 */
const TABELA: AcaoDaBarra[] = [
  {
    nome: 'Inserir tabela',
    rotulo: '⊞',
    disponivel: noTopo,
    executar: (c) => c.insertTable({ rows: 2, cols: 2, withHeaderRow: false }),
  },
  acaoDeTabela('Adicionar linha abaixo', '+≡', (c) => c.addRowAfter()),
  acaoDeTabela('Remover linha', '−≡', (c) => c.deleteRow()),
  acaoDeTabela('Adicionar coluna à direita', '+⫴', (c) => c.addColumnAfter()),
  acaoDeTabela('Remover coluna', '−⫴', (c) => c.deleteColumn()),
  acaoDeTabela('Excluir tabela', '⊠', (c) => c.deleteTable()),
];

/** Quebra de página manual: só no topo do documento (fora de lista e de tabela). */
const QUEBRA: AcaoDaBarra[] = [
  {
    nome: 'Quebra de página',
    rotulo: '⤓',
    disponivel: noTopo,
    executar: (c) => c.insertContent({ type: 'pageBreak' }),
  },
];

/**
 * Grupos de itens da barra, na ordem em que aparecem (separados visualmente).
 * Novas formatações entram como novos grupos aqui: botões
 * (`BotaoDaBarra`), seletores (`SeletorDaBarra`) ou ações (`AcaoDaBarra`).
 */
const GRUPOS: ItemDaBarra[][] = [MARCAS, ALINHAMENTO, TAMANHO_E_COR, LISTAS, TABELA, QUEBRA];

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
            if (ehAcao(item)) {
              return (
                <BotaoDeAcao
                  key={item.nome}
                  acao={item}
                  onClick={() => editor && item.executar(editor.chain().focus()).run()}
                  disabled={!editor || estado !== true}
                />
              );
            }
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

const classeDoBotao =
  'min-w-8 rounded px-2 py-1 text-sm text-text transition-colors hover:bg-primary/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary disabled:opacity-50';

function BotaoDeAcao({ acao, onClick, disabled }: { acao: AcaoDaBarra; onClick: () => void; disabled: boolean }) {
  return (
    <button
      type="button"
      aria-label={acao.nome}
      title={acao.nome}
      disabled={disabled}
      // Não tira o foco (e a seleção) do editor.
      onMouseDown={(event) => event.preventDefault()}
      onClick={onClick}
      className={classeDoBotao}
    >
      {acao.rotulo}
    </button>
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
      className={`${classeDoBotao} ${ativo ? 'bg-primary/15' : ''}`}
    >
      {botao.rotulo}
    </button>
  );
}
