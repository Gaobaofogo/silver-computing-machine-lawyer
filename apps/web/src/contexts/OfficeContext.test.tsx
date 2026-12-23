/**
 * OfficeContext pelo que ele expõe, com a sessão e a API reais (só o fetch é falso).
 * O comportamento nas telas está em App.escritorioAtivo.test.tsx; aqui ficam os casos
 * que nenhuma tela dispara hoje: sair da conta, Vínculo removido e falha ao recarregar.
 */
import React from 'react';
import { act, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { OfficeProvider, useCurrentOffice } from './OfficeContext';
import { AuthProvider, useAuth } from '../features/auth/useAuth';
import { ToastProvider } from '../ui/Toast';
import { apiFetch } from '../lib/api';
import { queryClient } from '../lib/queryClient';

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

const OFFICE_1 = { vinculo_id: 'v1', user_id: 'u', escritorio_id: 'office-1', role: 'advogado', created_at: '2024-01-01' };
const OFFICE_2 = { vinculo_id: 'v2', user_id: 'u', escritorio_id: 'office-2', role: 'assistente', created_at: '2024-01-02' };

let sessao: boolean;
let vinculos: () => Response;
let urls: string[];

beforeEach(() => {
  sessao = true;
  urls = [];
  vinculos = () => json(200, { status: 'listado', vinculos: [OFFICE_1, OFFICE_2] });
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL) => {
    const url = String(input);
    urls.push(url);
    const path = url.split('?')[0];
    if (path === '/auth/login') { sessao = true; return json(200, {}); }
    if (path === '/auth/logout') { sessao = false; return json(200, {}); }
    if (!sessao) return json(401, { detail: 'nao autenticado' });
    if (path === '/me') return json(200, { sub: 'u', nome: 'Ana', role: 'advogado' });
    if (path === '/vinculos/me') return vinculos();
    if (path.startsWith('/escritorios/')) {
      const id = path.split('/')[2];
      return json(200, { status: 'ok', escritorio: { escritorio_id: id, nome_fantasia: `Nome ${id}` } });
    }
    return json(200, {});
  }));
});
afterEach(() => { vi.unstubAllGlobals(); queryClient.clear(); });

let office: ReturnType<typeof useCurrentOffice>;
let auth: ReturnType<typeof useAuth>;
let endereco: string;
const Consumer: React.FC = () => {
  office = useCurrentOffice();
  auth = useAuth();
  const { pathname, search } = useLocation();
  endereco = pathname + search;
  return <p>{office.loading ? 'carregando' : office.currentOffice?.nome_fantasia ?? 'nenhum'}</p>;
};

const abrir = (url: string) => render(
  <MemoryRouter initialEntries={[url]}>
    <ToastProvider><AuthProvider><OfficeProvider><Consumer /></OfficeProvider></AuthProvider></ToastProvider>
  </MemoryRouter>,
);

describe('OfficeContext', () => {
  test('o Escritório ativo vem do endereço, com o Vínculo dele', async () => {
    abrir('/processos?escritorio_id=office-2');
    expect(await screen.findByText('Nome office-2')).toBeInTheDocument();
    expect(office.currentVinculo?.role).toBe('assistente');
    expect(office.offices.map((o) => o.escritorio_id)).toEqual(['office-1', 'office-2']);
  });

  test('setCurrentOffice troca o endereço e o Escritório, sem chamar a API', async () => {
    abrir('/processos?area=Civel');
    expect(await screen.findByText('Nome office-1')).toBeInTheDocument();
    urls = [];
    act(() => office.setCurrentOffice('office-2'));

    expect(screen.getByText('Nome office-2')).toBeInTheDocument();
    expect(endereco).toBe('/processos?escritorio_id=office-2');
    expect(urls).toEqual([]);
  });

  test('sair da conta esquece o Escritório: o próximo login começa no Vínculo mais antigo', async () => {
    abrir('/processos?escritorio_id=office-2');
    await screen.findByText('Nome office-2');
    queryClient.setQueryData(['clientes'], 'dados do office-2');
    await act(() => auth.logout());
    expect(endereco).toBe('/login');
    expect(office.currentVinculo).toBeNull();
    expect(office.offices).toEqual([]);
    expect(queryClient.getQueryData(['clientes'])).toBeUndefined();

    await act(async () => { await auth.login('ana', 'pw'); });
    expect(await screen.findByText('Nome office-1')).toBeInTheDocument();
    expect(endereco).toBe('/dashboard?escritorio_id=office-1');
  });

  test('perder o Vínculo do Escritório ativo leva ao mais antigo que restou, sem o aviso de link', async () => {
    abrir('/processos?escritorio_id=office-2');
    await screen.findByText('Nome office-2');
    vinculos = () => json(200, { status: 'listado', vinculos: [OFFICE_1] });
    await act(() => office.refresh());

    expect(screen.getByText('Nome office-1')).toBeInTheDocument();
    expect(endereco).toBe('/processos?escritorio_id=office-1');
    expect(screen.queryByText(/não tem vínculo/)).not.toBeInTheDocument();
  });

  test('falha ao recarregar os Vínculos mantém o Escritório e informa o erro', async () => {
    abrir('/processos?escritorio_id=office-2');
    await screen.findByText('Nome office-2');
    vinculos = () => json(500, null);
    await act(() => office.refresh());

    expect(screen.getByText('Nome office-2')).toBeInTheDocument();
    expect(office.error).toBeTruthy();
    expect(endereco).toBe('/processos?escritorio_id=office-2');
  });

  test('sem Vínculo não há Escritório ativo, e nenhuma requisição leva o do endereço', async () => {
    vinculos = () => json(200, { status: 'listado', vinculos: [] });
    abrir('/processos?escritorio_id=office-2');
    expect(await screen.findByText('nenhum')).toBeInTheDocument();
    await waitFor(() => expect(office.currentVinculo).toBeNull());
    await apiFetch('/clientes');
    expect(urls[urls.length - 1]).toBe('/clientes');
  });
});
