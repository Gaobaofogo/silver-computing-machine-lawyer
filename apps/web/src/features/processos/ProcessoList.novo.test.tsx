import React from 'react';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Routes, Route, useLocation } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { vi, beforeEach, afterEach } from 'vitest';
import { ProcessoList } from './ProcessoList';
import { ToastProvider } from '../../ui/Toast';
import { useAuth as _useAuth } from '../auth/useAuth';

vi.mock('../auth/useAuth', () => ({ useAuth: vi.fn() }));
const mockUseAuth = vi.mocked(_useAuth);

const okJson = (o: unknown, status = 200) =>
  new Response(JSON.stringify(o), { status, headers: { 'Content-Type': 'application/json' } });

const PROCESSO_EXISTENTE = {
  processo_id: 'p1', id_cliente: 'c1', id_reclamado: 'r1', numero_processo: '0001234-64.2026.8.06.0001',
  data_autua: '2026-01-10', valor_causa: null, id_area: 'Trabalhista', id_rito: 'Ordinario', status: 'Cadastrado',
};
const PROCESSO_NOVO = {
  processo_id: 'p-new', id_cliente: 'c2', id_reclamado: 'r2', numero_processo: '1234567-93.2026.1.23.4567',
  data_autua: null, valor_causa: null, id_area: 'Civel', id_rito: 'Sumario', status: 'Cadastrado',
};

const CLIENTES = [
  { cliente_id: 'c1', nome_completo: 'Maria da Silva', cpf: '52998224725', status: 'Ativo' },
  { cliente_id: 'c2', nome_completo: 'João Pereira', cpf: '***.***.***-08', status: 'Ativo' },
];
const RECLAMADOS = [
  { reclamado_id: 'r1', tipo: 'pf', nome: 'Carlos Souza', cpf: '***.***.***-35', cnpj: null, razao: null },
  { reclamado_id: 'r2', tipo: 'pj', nome: null, cpf: null, cnpj: '**.***.***/****-81', razao: 'Empresa Alfa Ltda' },
  { reclamado_id: 'r3', tipo: 'pf', nome: null, cpf: '***.***.***-47', cnpj: null, razao: null },
];

type PostHandler = (body: Record<string, unknown>) => Promise<Response>;
let postHandler: PostHandler;
let processos: unknown[];

const fetchedUrls = (): string[] => (global.fetch as any).mock.calls.map((c: any[]) => String(c[0]));
const postCalls = () => (global.fetch as any).mock.calls.filter((c: any[]) => c[1]?.method === 'POST');
const postedBody = () => {
  const calls = postCalls();
  expect(calls).toHaveLength(1);
  return JSON.parse(calls[0][1].body);
};

const LocationProbe = () => {
  const loc = useLocation();
  return <div data-testid="location">{loc.pathname + loc.search}</div>;
};

// Toasts ficam na tela durante o teste; só o teste de auto-dismiss usa duração curta.
// (Uma duração curta aqui fazia 'sucesso fecha o modal…' falhar de vez em quando:
// o toast sumia antes da asserção, enquanto a lista ainda recarregava.)
const renderList = (role = 'advogado', entry = '/processos', toastDuration = 60_000) => {
  mockUseAuth.mockReturnValue({
    user: { user_id: 'u1', nome: 'Test', role },
    loading: false,
  } as any);
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <ToastProvider duration={toastDuration}>
      <MemoryRouter initialEntries={[entry]}>
        <Routes>
          <Route path="/processos" element={<><ProcessoList /><LocationProbe /></>} />
          <Route path="/processos/:id" element={<div>detalhe-page</div>} />
        </Routes>
      </MemoryRouter>
      </ToastProvider>
    </QueryClientProvider>
  );
};

const notifications = () => screen.getByRole('region', { name: /Notificações/ });

const openModal = async () => {
  fireEvent.click(await screen.findByRole('button', { name: 'Novo Processo' }));
  return screen.findByRole('dialog', { name: 'Novo Processo' });
};

const pick = async (label: RegExp, optionText: RegExp) => {
  const dialog = screen.getByRole('dialog');
  const input = within(dialog).getByRole('combobox', { name: label });
  fireEvent.focus(input);
  fireEvent.click(await within(dialog).findByRole('option', { name: optionText }));
};

const fillRequired = async () => {
  await pick(/^Cliente/, /João Pereira/);
  await pick(/^Reclamado/, /Empresa Alfa/);
  const dialog = screen.getByRole('dialog');
  fireEvent.change(within(dialog).getByLabelText(/^Área/), { target: { value: 'Civel' } });
  fireEvent.change(within(dialog).getByLabelText(/^Rito/), { target: { value: 'Sumario' } });
};

const inList = (dialog: HTMLElement, name: string) => within(within(dialog).getByRole('listbox', { name }));

const submit = () =>
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: /^Salvar|Salvando/ }));

describe('ProcessoList — Novo Processo', () => {
  beforeEach(() => {
    processos = [PROCESSO_EXISTENTE];
    postHandler = () => {
      processos = [PROCESSO_EXISTENTE, PROCESSO_NOVO];
      return Promise.resolve(okJson({ status: 'criado', processo: PROCESSO_NOVO }, 201));
    };
    global.fetch = vi.fn((input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (init?.method === 'POST' && url === '/processos') return postHandler(JSON.parse(String(init.body)));
      if (url.startsWith('/processos')) return Promise.resolve(okJson({ status: 'listado', processos }));
      if (url.startsWith('/clientes')) return Promise.resolve(okJson({ status: 'listado', clientes: CLIENTES }));
      if (url.startsWith('/reclamados')) return Promise.resolve(okJson({ status: 'listado', reclamados: RECLAMADOS }));
      return Promise.resolve(okJson({ detail: 'not found' }, 404));
    }) as any;
  });
  afterEach(() => {
    vi.clearAllMocks();
  });

  test('botão abre o modal e os seletores carregam Clientes ativos e Reclamados', async () => {
    renderList();
    const dialog = await openModal();
    fireEvent.focus(within(dialog).getByRole('combobox', { name: /^Cliente/ }));
    expect(await within(dialog).findByRole('option', { name: /Maria da Silva/ })).toBeInTheDocument();
    expect(within(dialog).getByRole('option', { name: /João Pereira/ })).toBeInTheDocument();
    fireEvent.focus(within(dialog).getByRole('combobox', { name: /^Reclamado/ }));
    expect(await within(dialog).findByRole('option', { name: /Carlos Souza/ })).toBeInTheDocument();
    expect(within(dialog).getByRole('option', { name: /Empresa Alfa Ltda/ })).toBeInTheDocument();
    expect(fetchedUrls()).toContain('/clientes?status=Ativo');
    expect(fetchedUrls()).toContain('/reclamados');
  });

  test('digitar filtra as opções e os rótulos mostram documentos mascarados', async () => {
    renderList();
    const dialog = await openModal();
    const cliente = within(dialog).getByRole('combobox', { name: /^Cliente/ });
    fireEvent.focus(cliente);
    await within(dialog).findByRole('option', { name: /Maria da Silva/ });
    fireEvent.change(cliente, { target: { value: 'joao' } });
    expect(inList(dialog, 'Cliente').getAllByRole('option')).toHaveLength(1);
    expect(inList(dialog, 'Cliente').getByRole('option').textContent).toBe('João Pereira — ***.***.***-08');
    fireEvent.change(cliente, { target: { value: 'maria' } });
    // CPF cru vindo da API também é mascarado na tela.
    expect(inList(dialog, 'Cliente').getByRole('option').textContent).toBe('Maria da Silva — ***.***.***-25');
    fireEvent.change(cliente, { target: { value: 'zzz' } });
    expect(inList(dialog, 'Cliente').queryByRole('option')).not.toBeInTheDocument();
    expect(within(dialog).getByText('Nenhum resultado')).toBeInTheDocument();

    const reclamado = within(dialog).getByRole('combobox', { name: /^Reclamado/ });
    fireEvent.focus(reclamado);
    fireEvent.change(reclamado, { target: { value: 'alfa' } });
    expect(inList(dialog, 'Reclamado').getByRole('option').textContent).toBe('Empresa Alfa Ltda — **.***.***/****-81');
    fireEvent.change(reclamado, { target: { value: 'carlos' } });
    expect(inList(dialog, 'Reclamado').getByRole('option').textContent).toBe('Carlos Souza — ***.***.***-35');
    expect(document.body.textContent).not.toContain('52998224725');
  });

  test('Área e Rito mostram rótulos legíveis', async () => {
    renderList();
    const dialog = await openModal();
    const area = within(dialog).getByLabelText(/^Área/);
    expect(within(area).getByRole('option', { name: 'Cível' })).toHaveValue('Civel');
    expect(within(area).getByRole('option', { name: 'Previdenciário' })).toHaveValue('Previdenciario');
    const rito = within(dialog).getByLabelText(/^Rito/);
    expect(within(rito).getByRole('option', { name: 'Ordinário' })).toHaveValue('Ordinario');
    expect(within(rito).getByRole('option', { name: 'Sumário' })).toHaveValue('Sumario');
  });

  test('submit válido envia ids e enums, omite opcionais vazios e não envia status', async () => {
    renderList();
    await openModal();
    await fillRequired();
    submit();
    await waitFor(() => expect(postCalls()).toHaveLength(1));
    expect(postedBody()).toEqual({ id_cliente: 'c2', id_reclamado: 'r2', id_area: 'Civel', id_rito: 'Sumario' });
  });

  test('submit com opcionais preenchidos envia CNJ, data, valor da causa (advogado) e observação', async () => {
    renderList('advogado');
    const dialog = await openModal();
    await fillRequired();
    fireEvent.change(within(dialog).getByLabelText(/^Número do processo/), { target: { value: '1234567-93.2026.1.23.4567' } });
    fireEvent.change(within(dialog).getByLabelText(/^Data de autuação/), { target: { value: '2026-02-01' } });
    const valor = within(dialog).getByLabelText(/^Valor da causa/);
    fireEvent.change(valor, { target: { value: '1500050' } });
    expect(valor).toHaveValue('R$ 15.000,50');
    fireEvent.change(within(dialog).getByLabelText(/^Observação/), { target: { value: 'Caso urgente' } });
    submit();
    await waitFor(() => expect(postCalls()).toHaveLength(1));
    expect(postedBody()).toEqual({
      id_cliente: 'c2', id_reclamado: 'r2', id_area: 'Civel', id_rito: 'Sumario',
      numero_processo: '1234567-93.2026.1.23.4567', data_autua: '2026-02-01',
      valor_causa: '15000.50', observacao: 'Caso urgente',
    });
  });

  test('campos obrigatórios vazios bloqueiam o envio', async () => {
    renderList();
    const dialog = await openModal();
    submit();
    expect(await within(dialog).findByText('Cliente: campo obrigatório.')).toBeInTheDocument();
    expect(within(dialog).getByText('Reclamado: campo obrigatório.')).toBeInTheDocument();
    expect(within(dialog).getByText('Área: campo obrigatório.')).toBeInTheDocument();
    expect(within(dialog).getByText('Rito: campo obrigatório.')).toBeInTheDocument();
    expect(postCalls()).toHaveLength(0);
  });

  test('número fora do padrão CNJ bloqueia o envio', async () => {
    renderList();
    const dialog = await openModal();
    await fillRequired();
    fireEvent.change(within(dialog).getByLabelText(/^Número do processo/), { target: { value: '123' } });
    submit();
    expect(await within(dialog).findByText(/padrão CNJ/)).toBeInTheDocument();
    expect(postCalls()).toHaveLength(0);
  });

  test('número CNJ com dígito verificador errado bloqueia o envio', async () => {
    renderList();
    const dialog = await openModal();
    await fillRequired();
    fireEvent.change(within(dialog).getByLabelText(/^Número do processo/), { target: { value: '1234567-89.2026.1.23.4567' } });
    submit();
    expect(await within(dialog).findByText(/dígito verificador não confere/)).toBeInTheDocument();
    expect(postCalls()).toHaveLength(0);
  });

  test('observação com 1 ou mais de 2000 caracteres bloqueia o envio', async () => {
    renderList();
    const dialog = await openModal();
    await fillRequired();
    const obs = within(dialog).getByLabelText(/^Observação/);
    fireEvent.change(obs, { target: { value: 'a' } });
    submit();
    expect(await within(dialog).findByText(/ao menos 2 caracteres/)).toBeInTheDocument();
    fireEvent.change(obs, { target: { value: 'a'.repeat(2001) } });
    submit();
    expect(await within(dialog).findByText(/no máximo 2000 caracteres/)).toBeInTheDocument();
    expect(postCalls()).toHaveLength(0);
    expect(within(dialog).getByText('2001/2000')).toBeInTheDocument();
  });

  test('contador da observação conta o texto aparado que é enviado', async () => {
    renderList();
    const dialog = await openModal();
    await fillRequired();
    fireEvent.change(within(dialog).getByLabelText(/^Observação/), { target: { value: '   a   ' } });
    expect(within(dialog).getByText('1/2000')).toBeInTheDocument();
    submit();
    expect(await within(dialog).findByText(/ao menos 2 caracteres/)).toBeInTheDocument();
    expect(postCalls()).toHaveLength(0);
  });

  test('valor da causa com máscara monetária envia decimal simples', async () => {
    renderList('advogado');
    const dialog = await openModal();
    await fillRequired();
    const valor = within(dialog).getByLabelText(/^Valor da causa/);
    fireEvent.change(valor, { target: { value: 'R$ 10.000,00' } });
    expect(valor).toHaveValue('R$ 10.000,00');
    submit();
    await waitFor(() => expect(postCalls()).toHaveLength(1));
    expect(postedBody().valor_causa).toBe('10000.00');
  });

  test('Reclamado sem nome nem razão aparece como "(sem nome)"', async () => {
    renderList();
    const dialog = await openModal();
    fireEvent.focus(within(dialog).getByRole('combobox', { name: /^Reclamado/ }));
    expect(await within(dialog).findByRole('option', { name: '(sem nome) — ***.***.***-47' })).toBeInTheDocument();
  });

  test('seta para baixo com a lista fechada abre na primeira opção', async () => {
    renderList();
    const dialog = await openModal();
    const cliente = within(dialog).getByRole('combobox', { name: /^Cliente/ });
    fireEvent.focus(cliente);
    await within(dialog).findByRole('option', { name: /Maria da Silva/ });
    fireEvent.keyDown(cliente, { key: 'Escape' });
    expect(within(dialog).queryByRole('listbox')).not.toBeInTheDocument();
    fireEvent.keyDown(cliente, { key: 'ArrowDown' });
    fireEvent.keyDown(cliente, { key: 'Enter' });
    expect(cliente).toHaveValue('Maria da Silva — ***.***.***-25');
  });

  test('assistente não vê nem envia valor da causa', async () => {
    renderList('assistente');
    const dialog = await openModal();
    expect(within(dialog).queryByLabelText(/^Valor da causa/)).not.toBeInTheDocument();
    await fillRequired();
    submit();
    await waitFor(() => expect(postCalls()).toHaveLength(1));
    expect(postedBody()).not.toHaveProperty('valor_causa');
  });

  test('sucesso fecha o modal, recarrega a lista e mostra o toast', async () => {
    renderList();
    await openModal();
    await fillRequired();
    submit();
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(await screen.findByText('1234567-93.2026.1.23.4567')).toBeInTheDocument();
    expect(within(notifications()).getByText('Processo cadastrado com sucesso.')).toBeInTheDocument();
    expect(screen.getByTestId('location')).toHaveTextContent(/^\/processos$/);
  });

  test('o toast de sucesso some sozinho', async () => {
    renderList('advogado', '/processos', 50);
    await openModal();
    await fillRequired();
    submit();
    await within(notifications()).findByText('Processo cadastrado com sucesso.');
    await waitFor(() => expect(within(notifications()).queryByText('Processo cadastrado com sucesso.')).not.toBeInTheDocument());
  });

  test('reabrir o modal após salvar começa com o formulário limpo', async () => {
    renderList();
    await openModal();
    await fillRequired();
    submit();
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    const dialog = await openModal();
    expect(within(dialog).getByRole('combobox', { name: /^Cliente/ })).toHaveValue('');
    expect(within(dialog).getByLabelText(/^Área/)).toHaveValue('');
  });

  test('erro da API aparece no modal e mantém os valores digitados', async () => {
    postHandler = () => Promise.resolve(okJson({ detail: 'cliente não encontrado no escritório' }, 422));
    renderList();
    const dialog = await openModal();
    await fillRequired();
    fireEvent.change(within(dialog).getByLabelText(/^Observação/), { target: { value: 'Caso urgente' } });
    submit();
    expect(await within(dialog).findByText('cliente não encontrado no escritório')).toHaveAttribute('role', 'alert');
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(within(dialog).getByRole('combobox', { name: /^Cliente/ })).toHaveValue('João Pereira — ***.***.***-08');
    expect(within(dialog).getByLabelText(/^Área/)).toHaveValue('Civel');
    expect(within(dialog).getByLabelText(/^Observação/)).toHaveValue('Caso urgente');
  });

  test('enquanto salva, o botão fica desabilitado e o modal não fecha', async () => {
    let resolvePost!: (r: Response) => void;
    postHandler = () => new Promise<Response>((r) => { resolvePost = r; });
    renderList();
    const dialog = await openModal();
    await fillRequired();
    submit();
    const busy = await within(dialog).findByRole('button', { name: 'Salvando…' });
    expect(busy).toBeDisabled();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancelar' }));
    fireEvent.click(within(dialog).getByRole('button', { name: 'Fechar' }));
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    resolvePost(okJson({ status: 'criado', processo: PROCESSO_NOVO }, 201));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  test('o modal tem uma única linha de ações: Cancelar e Salvar', async () => {
    renderList();
    const dialog = await openModal();
    const cancelar = within(dialog).getAllByRole('button', { name: 'Cancelar' });
    expect(cancelar).toHaveLength(1);
    expect(cancelar[0].parentElement).toBe(within(dialog).getByRole('button', { name: 'Salvar' }).parentElement);
  });

  test('Cancelar e Escape fecham sem enviar nada', async () => {
    renderList();
    let dialog = await openModal();
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancelar' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    dialog = await openModal();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(postCalls()).toHaveLength(0);
  });

  test('Limpar filtros mantém o modal aberto e novo=1 na URL', async () => {
    renderList('advogado', '/processos?novo=1&area=Civel&page=2');
    expect(await screen.findByRole('dialog', { name: 'Novo Processo' })).toBeInTheDocument();

    // O modal deixa o resto da página fora da árvore de acessibilidade.
    fireEvent.click(screen.getByRole('button', { name: 'Limpar filtros', hidden: true }));

    await waitFor(() => expect(screen.getByTestId('location')).toHaveTextContent(/^\/processos\?novo=1$/));
    expect(screen.getByRole('dialog', { name: 'Novo Processo' })).toBeInTheDocument();
  });

  test('/processos?novo=1 abre o modal e fechar limpa o parâmetro', async () => {
    renderList('advogado', '/processos?novo=1');
    const dialog = await screen.findByRole('dialog', { name: 'Novo Processo' });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Cancelar' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByTestId('location')).toHaveTextContent(/^\/processos$/);
  });
});
