/**
 * Contagem de Publicações pendentes na sidebar e no Dashboard (spec publicacoes-djen).
 * Usa o App inteiro, com os providers reais; só o fetch é falso. O servidor guarda o
 * que foi lido e tratado em cada Escritório: Alfa começa com 2 pendentes e Beta com 5.
 */
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, useNavigate, type NavigateFunction } from 'react-router-dom';
import React from 'react';
import App from './App';
import { queryClient } from './lib/queryClient';
import { buscaStatus, json, publicacao } from './features/publicacoes/publicacoesTestUtils';

type Estado = { pendentes: number; naoLidas: number; tratada: boolean };
let escritorios: Record<string, Estado>;
/** Escritório de cada contagem pedida pela sidebar. */
let contagens: string[];
/** Segura a contagem deste Escritório até ser resolvida. */
let demora: Record<string, Promise<void>>;

const painel = ({ pendentes, naoLidas }: Estado) => ({
  status: 'ok',
  totais: { processos: 1, clientes: 1, reclamados: 1, movimentos: 0 },
  publicacoes: { pendentes, nao_lidas: naoLidas },
  por_status: {}, sem_numero: 0, parados: { dias: 30, total: 0, processos: [] },
  ultimas_movimentacoes: [], por_area: [], novos_por_mes: [],
});

beforeEach(() => {
  escritorios = {
    'esc-a': { pendentes: 2, naoLidas: 2, tratada: false },
    'esc-b': { pendentes: 5, naoLidas: 5, tratada: false },
  };
  contagens = [];
  demora = {};
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
    const { pathname: path, searchParams } = new URL(String(input), 'http://x');
    if (path === '/me') return json({ sub: 'ana', nome: 'Ana', role: 'advogado' });
    if (path === '/vinculos/me') {
      return json({ status: 'listado', vinculos: ['esc-a', 'esc-b'].map((id, i) => (
        { vinculo_id: `v${i}`, user_id: 'ana', escritorio_id: id, role: 'advogado', created_at: `202${i}-01-01` })) });
    }
    if (path.startsWith('/escritorios/')) {
      const id = path.split('/')[2];
      return json({ status: 'ok', escritorio: { escritorio_id: id, nome_fantasia: id, razao_social: id, cnpj: '' } });
    }
    const id = searchParams.get('escritorio_id') ?? '';
    const estado = escritorios[id];
    const atual = () => publicacao({ tratada_em: estado.tratada ? '2026-12-28T12:30:00+00:00' : null });
    switch (path) {
      case '/painel': return json(painel(estado));
      case '/publicacoes/busca': return json({ status: 'ok', busca: buscaStatus() });
      case '/publicacoes':
        if (searchParams.get('limit') === '0') { contagens.push(id); await demora[id]; }
        return json({ status: 'listado', publicacoes: [], total: estado.pendentes });
      case '/publicacoes/pub1':
        estado.naoLidas = Math.min(estado.naoLidas, 1);
        return json({ status: 'consultado', publicacao: atual() });
      case '/publicacoes/pub1/tratar':
        Object.assign(estado, { tratada: true, pendentes: estado.pendentes - 1 });
        return json({ status: 'tratada', publicacao: atual() });
      case '/publicacoes/pub1/reabrir':
        Object.assign(estado, { tratada: false, pendentes: estado.pendentes + 1 });
        return json({ status: 'reaberta', publicacao: atual() });
      default: return json({ detail: 'não encontrado' }, 404);
    }
  }));
});
afterEach(() => { vi.unstubAllGlobals(); queryClient.clear(); });

let navegar: NavigateFunction;
const Sonda: React.FC = () => { navegar = useNavigate(); return null; };
const abrir = (url: string) => render(<MemoryRouter initialEntries={[url]}><App /><Sonda /></MemoryRouter>);
const naSidebar = (n: number) =>
  screen.findByRole('link', { name: `Publicações ${n} ${n === 1 ? 'pendente' : 'pendentes'}` });
const trocarPara = (id: string) =>
  fireEvent.change(screen.getByRole('combobox', { name: 'Selecionar escritório' }), { target: { value: id } });

test('abrir uma Publicação atualiza a sidebar e o Dashboard já carregado', async () => {
  abrir('/dashboard');
  await naSidebar(2);
  expect(await screen.findByRole('link', { name: '2 não lidas por você' })).toBeInTheDocument();
  escritorios['esc-a'].pendentes = 3; // chegou mais uma

  act(() => navegar('/publicacoes/pub1'));
  expect(await naSidebar(3)).toBeInTheDocument();

  act(() => navegar('/dashboard'));
  expect(await screen.findByRole('link', { name: '1 não lida por você' })).toBeInTheDocument();
  expect(screen.getByRole('link', { name: '3 publicações pendentes' })).toBeInTheDocument();
});

test('tratar e reabrir atualizam a sidebar', async () => {
  abrir('/publicacoes/pub1');
  await naSidebar(2);

  fireEvent.click(await screen.findByRole('button', { name: 'Marcar como tratada' }));
  expect(await naSidebar(1)).toBeInTheDocument();

  fireEvent.click(await screen.findByRole('button', { name: 'Desfazer tratada' }));
  expect(await naSidebar(2)).toBeInTheDocument();
});

test('trocar de Escritório pede a contagem do novo uma vez e nunca mostra a do anterior', async () => {
  abrir('/clientes');
  await naSidebar(2);
  let liberar = () => {};
  demora['esc-b'] = new Promise((resolve) => { liberar = resolve; });
  contagens = [];
  trocarPara('esc-b');

  await waitFor(() => expect(contagens).toEqual(['esc-b']));
  expect(screen.getByRole('link', { name: 'Publicações' })).toHaveTextContent(/^Publicações$/);
  await act(async () => liberar());
  expect(await naSidebar(5)).toBeInTheDocument();
  expect(contagens).toEqual(['esc-b']);
});
