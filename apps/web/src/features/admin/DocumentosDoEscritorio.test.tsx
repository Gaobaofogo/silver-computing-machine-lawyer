import React from 'react';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { vi } from 'vitest';
import { AdminEscritorioForm } from './AdminEscritorioForm';
import { ToastProvider } from '../../ui/Toast';
import { ConfirmProvider } from '../../ui/useConfirm';
import { richTextEditorOf } from '../../fields';

const okJson = (o: unknown, status = 200) =>
  new Response(JSON.stringify(o), { status, headers: { 'Content-Type': 'application/json' } });

const ESCRITORIO = {
  escritorio_id: 'esc-1',
  razao_social: 'Silva & Associados Ltda',
  nome_fantasia: 'Silva Advocacia',
  cnpj: '11222333000181',
  endereco: 'Rua das Flores, 100',
  telefone: null,
  email: null,
  responsavel_id: 'u-1',
  logo_url: null,
  updated_at: null,
};
const USERS = { users: [{ user_id: 'u-1', login: 'ana', nome: 'Ana Silva', role: 'admin', ativo: true }] };

const corpo = (...linhas: string[]) => ({
  type: 'doc',
  content: linhas.map((texto) => ({ type: 'paragraph', attrs: { textAlign: 'justify' }, content: [{ type: 'text', text: texto }] })),
});

type Documento = { documento: string; secoes: { titulo: string | null; corpo: unknown }[]; contratado?: unknown };

const DOCUMENTOS: Record<string, Documento> = {
  'declaracao-hipossuficiencia': {
    documento: 'declaracao-hipossuficiencia',
    secoes: [{ titulo: null, corpo: corpo('Declaro que não posso pagar.') }],
  },
  procuracao: {
    documento: 'procuracao',
    secoes: [{ titulo: 'OUTORGADO', corpo: corpo('Dr. Fulano, OAB/RN 123.') }],
  },
  contrato: {
    documento: 'contrato',
    secoes: [
      { titulo: 'ATIVIDADE', corpo: corpo('O advogado atuará.') },
      { titulo: 'HONORÁRIOS', corpo: corpo('Trinta por cento.') },
      { titulo: 'FORO', corpo: corpo('Comarca de Natal.') },
    ],
    contratado: corpo('Silva Advocacia, CNPJ 11.222.333/0001-81.'),
  },
};

type FetchCall = [string, RequestInit?];

/** Backend falso: GET devolve o documento; PUT devolve o corpo enviado (ou `falhaNoPut`). */
const backend = (falhaNoPut?: { status: number; detail: unknown }) =>
  vi.fn(async (url: string, init?: RequestInit) => {
    if (url === '/users') return okJson(USERS);
    const doc = /^\/escritorios\/esc-1\/documentos\/(.+)$/.exec(url)?.[1];
    if (doc) {
      if (init?.method === 'PUT') {
        if (falhaNoPut) return okJson({ detail: falhaNoPut.detail }, falhaNoPut.status);
        return okJson({ documento: doc, ...JSON.parse(String(init.body)) });
      }
      return okJson(DOCUMENTOS[doc]);
    }
    if (url === '/escritorios/esc-1') return okJson({ status: 'consultado', escritorio: ESCRITORIO });
    return okJson({}, 404);
  });

const putsDe = (fetchMock: ReturnType<typeof backend>, documento: string) =>
  (fetchMock.mock.calls as unknown as FetchCall[])
    .filter(([url, init]) => url === `/escritorios/esc-1/documentos/${documento}` && init?.method === 'PUT')
    .map(([, init]) => JSON.parse(String(init!.body)));

const renderPagina = (rota: string) =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <ToastProvider>
        <ConfirmProvider>
          <MemoryRouter initialEntries={[rota]}>
            <Routes>
              <Route path="/admin/escritorios/new" element={<AdminEscritorioForm />} />
              <Route path="/admin/escritorios/:id/edit" element={<AdminEscritorioForm />} />
              <Route path="/admin/escritorios" element={<h1>Lista de Escritórios</h1>} />
            </Routes>
          </MemoryRouter>
        </ConfirmProvider>
      </ToastProvider>
    </QueryClientProvider>,
  );

const documentos = () => screen.getByRole('region', { name: 'Documentos do Escritório' });
const aba = (nome: string) => within(documentos()).getByRole('tab', { name: nome });
const painel = () => within(documentos()).getByRole('tabpanel');
const secao = (n: number) => within(painel()).getByRole('group', { name: `Seção ${n}` });
const titulos = () =>
  within(painel()).queryAllByRole('textbox', { name: 'Título' }).map((t) => (t as HTMLInputElement).value);
const salvar = () => fireEvent.click(within(painel()).getByRole('button', { name: 'Salvar documento' }));
const dialogo = () => screen.getByRole('alertdialog');

const abrirEdicao = async (fetchMock = backend()) => {
  vi.stubGlobal('fetch', fetchMock);
  renderPagina('/admin/escritorios/esc-1/edit');
  await waitFor(() => expect(titulos()).toEqual(['']));
  return fetchMock;
};

describe('Documentos do Escritório — abas', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('na criação as abas ficam desabilitadas, com a dica de salvar antes', async () => {
    vi.stubGlobal('fetch', backend());
    renderPagina('/admin/escritorios/new');

    for (const nome of ['Declaração de Hipossuficiência', 'Procuração por Cliente', 'Contrato por Cliente']) {
      expect(aba(nome)).toBeDisabled();
    }
    expect(within(documentos()).getByText('Salve o Escritório para configurar os documentos')).toBeInTheDocument();
    expect(within(documentos()).queryByRole('tabpanel')).not.toBeInTheDocument();
  });

  it('cada aba carrega e mostra as suas Seções', async () => {
    await abrirEdicao();
    // Declaração: uma Seção sem título.
    expect(within(secao(1)).getByRole('textbox', { name: 'Corpo' })).toHaveTextContent('Declaro que não posso pagar.');

    fireEvent.click(aba('Procuração por Cliente'));
    await waitFor(() => expect(titulos()).toEqual(['OUTORGADO']));
    expect(within(secao(1)).getByRole('textbox', { name: 'Corpo' })).toHaveTextContent('Dr. Fulano, OAB/RN 123.');

    fireEvent.click(aba('Contrato por Cliente'));
    await waitFor(() => expect(titulos()).toEqual(['ATIVIDADE', 'HONORÁRIOS', 'FORO']));
    expect(within(painel()).getByRole('textbox', { name: 'CONTRATADO' })).toHaveTextContent('Silva Advocacia');
  });

  it('adicionar, remover (confirmado) e reordenar, depois Salvar envia as Seções na ordem', async () => {
    const fetchMock = await abrirEdicao();
    fireEvent.click(aba('Contrato por Cliente'));
    await waitFor(() => expect(titulos()).toEqual(['ATIVIDADE', 'HONORÁRIOS', 'FORO']));

    // Remover HONORÁRIOS: cancelar mantém, confirmar remove.
    fireEvent.click(within(secao(2)).getByRole('button', { name: 'Remover' }));
    fireEvent.click(within(dialogo()).getByRole('button', { name: 'Cancelar' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
    expect(titulos()).toEqual(['ATIVIDADE', 'HONORÁRIOS', 'FORO']);
    fireEvent.click(within(secao(2)).getByRole('button', { name: 'Remover' }));
    fireEvent.click(within(dialogo()).getByRole('button', { name: 'Remover' }));
    await waitFor(() => expect(titulos()).toEqual(['ATIVIDADE', 'FORO']));

    // FORO sobe para o topo.
    fireEvent.click(within(secao(2)).getByRole('button', { name: 'Mover para cima' }));
    expect(titulos()).toEqual(['FORO', 'ATIVIDADE']);
    expect(within(secao(1)).getByRole('button', { name: 'Mover para cima' })).toBeDisabled();
    expect(within(secao(2)).getByRole('button', { name: 'Mover para baixo' })).toBeDisabled();

    // Nova Seção no fim, com título e corpo; depois desce ATIVIDADE para o fim.
    fireEvent.click(within(painel()).getByRole('button', { name: 'Adicionar seção' }));
    fireEvent.change(within(secao(3)).getByRole('textbox', { name: 'Título' }), { target: { value: 'Confidencialidade' } });
    act(() => {
      richTextEditorOf(within(secao(3)).getByRole('textbox', { name: 'Corpo' })).commands.insertContent('Sigilo.');
    });
    fireEvent.click(within(secao(2)).getByRole('button', { name: 'Mover para baixo' }));
    expect(titulos()).toEqual(['FORO', 'Confidencialidade', 'ATIVIDADE']);

    salvar();

    await waitFor(() => expect(putsDe(fetchMock, 'contrato')).toHaveLength(1));
    expect(putsDe(fetchMock, 'contrato')[0]).toEqual({
      secoes: [
        { titulo: 'FORO', corpo: corpo('Comarca de Natal.') },
        { titulo: 'Confidencialidade', corpo: corpo('Sigilo.') },
        { titulo: 'ATIVIDADE', corpo: corpo('O advogado atuará.') },
      ],
      contratado: corpo('Silva Advocacia, CNPJ 11.222.333/0001-81.'),
    });
    expect(await screen.findByText('Documento salvo.')).toBeInTheDocument();
  });

  it('arrastar pela alça com o teclado reordena as Seções e Salvar envia a nova ordem', async () => {
    // O jsdom não faz layout: empilha cada item da lista em 100px para o sensor de teclado.
    const rectOriginal = Element.prototype.getBoundingClientRect;
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
      if (this.tagName !== 'LI') return rectOriginal.call(this);
      const top = Array.from(this.parentElement!.children).indexOf(this) * 100;
      return { x: 0, y: top, top, left: 0, width: 500, height: 80, right: 500, bottom: top + 80, toJSON: () => ({}) };
    });
    try {
      const fetchMock = await abrirEdicao();
      fireEvent.click(aba('Contrato por Cliente'));
      await waitFor(() => expect(titulos()).toEqual(['ATIVIDADE', 'HONORÁRIOS', 'FORO']));

      // ATIVIDADE desce duas posições: pega com Espaço, ↓ ↓, solta com Espaço.
      const alca = within(secao(1)).getByRole('button', { name: 'Arrastar para reordenar' });
      // O sensor de teclado só escuta as teclas seguintes depois de um tick.
      const tecla = async (code: string) => {
        fireEvent.keyDown(alca, { code });
        await act(() => new Promise((r) => setTimeout(r, 0)));
      };
      act(() => alca.focus());
      await tecla('Space');
      await tecla('ArrowDown');
      await tecla('ArrowDown');
      await tecla('Space');

      await waitFor(() => expect(titulos()).toEqual(['HONORÁRIOS', 'FORO', 'ATIVIDADE']));
      // A guarda de alterações não salvas enxerga o arraste.
      const sair = new Event('beforeunload', { cancelable: true });
      window.dispatchEvent(sair);
      expect(sair.defaultPrevented).toBe(true);

      salvar();
      await waitFor(() => expect(putsDe(fetchMock, 'contrato')).toHaveLength(1));
      expect(putsDe(fetchMock, 'contrato')[0].secoes.map((s: { titulo: string }) => s.titulo)).toEqual([
        'HONORÁRIOS',
        'FORO',
        'ATIVIDADE',
      ]);
    } finally {
      vi.restoreAllMocks();
    }
  });

  it('título em branco vai como null e só o Contrato envia contratado', async () => {
    const fetchMock = await abrirEdicao();
    fireEvent.change(within(secao(1)).getByRole('textbox', { name: 'Título' }), { target: { value: '   ' } });

    salvar();

    await waitFor(() => expect(putsDe(fetchMock, 'declaracao-hipossuficiencia')).toHaveLength(1));
    expect(putsDe(fetchMock, 'declaracao-hipossuficiencia')[0]).toEqual({
      secoes: [{ titulo: null, corpo: corpo('Declaro que não posso pagar.') }],
    });
  });

  it('Contrato envia o CONTRATADO editado', async () => {
    const fetchMock = await abrirEdicao();
    fireEvent.click(aba('Contrato por Cliente'));
    await waitFor(() => expect(titulos()).toHaveLength(3));

    act(() => {
      richTextEditorOf(within(painel()).getByRole('textbox', { name: 'CONTRATADO' })).commands.setContent(
        corpo('Novo contratado.'),
        { emitUpdate: true },
      );
    });
    salvar();

    await waitFor(() => expect(putsDe(fetchMock, 'contrato')).toHaveLength(1));
    expect(putsDe(fetchMock, 'contrato')[0].contratado).toEqual(corpo('Novo contratado.'));
  });

  it('trocar de aba com alterações pede confirmação; cancelar mantém as edições', async () => {
    await abrirEdicao();
    fireEvent.change(within(secao(1)).getByRole('textbox', { name: 'Título' }), { target: { value: 'DECLARAÇÃO' } });

    fireEvent.click(aba('Procuração por Cliente'));
    expect(within(dialogo()).getByText('Descartar alterações não salvas?')).toBeInTheDocument();
    fireEvent.click(within(dialogo()).getByRole('button', { name: 'Cancelar' }));

    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
    expect(aba('Declaração de Hipossuficiência')).toHaveAttribute('aria-selected', 'true');
    expect(titulos()).toEqual(['DECLARAÇÃO']);

    fireEvent.click(aba('Procuração por Cliente'));
    fireEvent.click(within(dialogo()).getByRole('button', { name: 'Descartar' }));
    await waitFor(() => expect(titulos()).toEqual(['OUTORGADO']));
  });

  it('trocar de aba sem alterações não pergunta', async () => {
    await abrirEdicao();
    fireEvent.click(aba('Procuração por Cliente'));
    await waitFor(() => expect(titulos()).toEqual(['OUTORGADO']));
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
  });

  it('aba com alterações registra o aviso de saída do navegador', async () => {
    await abrirEdicao();
    const antes = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(antes);
    expect(antes.defaultPrevented).toBe(false);

    fireEvent.change(within(secao(1)).getByRole('textbox', { name: 'Título' }), { target: { value: 'X' } });

    const depois = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(depois);
    expect(depois.defaultPrevented).toBe(true);
  });

  it('erro da API aparece na aba e as edições ficam', async () => {
    await abrirEdicao(
      backend({ status: 422, detail: [{ msg: 'no máximo 50 Seções por documento', loc: ['body', 'secoes'] }] }),
    );
    fireEvent.change(within(secao(1)).getByRole('textbox', { name: 'Título' }), { target: { value: 'NOVO' } });

    salvar();

    expect(await within(painel()).findByRole('alert')).toHaveTextContent('no máximo 50 Seções por documento');
    expect(titulos()).toEqual(['NOVO']);
  });

  it('erro de validação de uma Seção diz qual Seção falhou', async () => {
    await abrirEdicao(
      backend({
        status: 422,
        detail: [
          { msg: 'Seção sem título ou corpo', loc: ['body', 'secoes', 2] },
          { msg: 'texto formatado inválido: nó None não permitido', loc: ['body', 'secoes', 0, 'corpo'] },
        ],
      }),
    );
    fireEvent.change(within(secao(1)).getByRole('textbox', { name: 'Título' }), { target: { value: 'NOVO' } });

    salvar();

    expect(await within(painel()).findByRole('alert')).toHaveTextContent(
      'Seção 3: Seção sem título ou corpo; Seção 1: texto formatado inválido: nó None não permitido',
    );
  });

  it('Cancelar da página pede confirmação quando há alterações nos documentos', async () => {
    await abrirEdicao();
    fireEvent.change(within(secao(1)).getByRole('textbox', { name: 'Título' }), { target: { value: 'X' } });

    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    fireEvent.click(within(dialogo()).getByRole('button', { name: 'Cancelar' }));
    await waitFor(() => expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument());
    expect(titulos()).toEqual(['X']);

    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }));
    fireEvent.click(within(dialogo()).getByRole('button', { name: 'Descartar' }));
    expect(await screen.findByRole('heading', { name: 'Lista de Escritórios' })).toBeInTheDocument();
  });
});
