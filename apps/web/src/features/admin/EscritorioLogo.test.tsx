import React from 'react';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { vi } from 'vitest';
import { EscritorioLogoNaEdicao } from './EscritorioLogo';
import { Sidebar } from '../../layout/Sidebar';
import { OfficeProvider } from '../../contexts/OfficeContext';
import { useAuth } from '../auth/useAuth';
import { ToastProvider } from '../../ui/Toast';
import { ConfirmProvider } from '../../ui/useConfirm';

vi.mock('../auth/useAuth');

const okJson = (o: unknown, status = 200) =>
  new Response(JSON.stringify(o), { status, headers: { 'Content-Type': 'application/json' } });

const SEM_LOGO = { escritorio_id: 'esc-1', razao_social: 'X', nome_fantasia: 'Silva Advocacia', cnpj: '', logo_url: null, updated_at: '2026-12-14T10:00:00+00:00' };
const COM_LOGO = { ...SEM_LOGO, logo_url: '/escritorios/esc-1/logo', updated_at: '2026-12-14T11:00:00+00:00' };

type FetchCall = [string, RequestInit?];

/** Backend falso e mutável: o PUT/DELETE do logo troca o Escritório que o GET devolve. */
const fakeBackend = (inicial: object, logo: (init?: RequestInit) => { status: number; escritorio?: object; detail?: string }) => {
  let atual = inicial;
  return vi.fn(async (url: string, init?: RequestInit) => {
    if (url === '/vinculos/me') {
      return okJson({
        status: 'listado',
        vinculos: [{ vinculo_id: 'v1', user_id: 'u1', escritorio_id: 'esc-1', role: 'advogado', created_at: '2024-01-01' }],
      });
    }
    if (url === '/escritorios/esc-1/logo') {
      const r = logo(init);
      if (r.status >= 400) return okJson({ detail: r.detail }, r.status);
      atual = r.escritorio!;
      return okJson({ status: 'atualizado', escritorio: atual });
    }
    if (url === '/escritorios/esc-1') return okJson({ status: 'consultado', escritorio: atual });
    return okJson({}, 404);
  });
};

const getsDoEscritorio = (fetchMock: ReturnType<typeof fakeBackend>) =>
  (fetchMock.mock.calls as unknown as FetchCall[]).filter(
    ([url, init]) => url === '/escritorios/esc-1' && (init?.method ?? 'GET') === 'GET',
  ).length;

const renderComSidebar = (escritorio: { logo_url: string | null; updated_at: string }) =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <ToastProvider>
        <ConfirmProvider>
          <MemoryRouter>
            <OfficeProvider>
              <Sidebar>
                <EscritorioLogoNaEdicao escritorioId="esc-1" logoUrl={escritorio.logo_url} updatedAt={escritorio.updated_at} />
              </Sidebar>
            </OfficeProvider>
          </MemoryRouter>
        </ConfirmProvider>
      </ToastProvider>
    </QueryClientProvider>,
  );

const notifications = () => screen.getByRole('region', { name: /Notificações/ });

const enviar = async () => {
  const input = await screen.findByLabelText('Enviar logo');
  fireEvent.change(input, {
    target: { files: [new File([new Uint8Array([137, 80, 78, 71])], 'logo.png', { type: 'image/png' })] },
  });
};

describe('EscritorioLogo — sidebar acompanha sem recarregar', () => {
  beforeEach(() => {
    document.cookie = 'active_escritorio_id=; expires=Thu, 01 Jan 1970 00:00:00 GMT';
    vi.mocked(useAuth).mockReturnValue({
      user: { user_id: 'u1', nome: 'Ana', role: 'admin' }, isAuthenticated: true, loading: false,
      logoutError: null, login: vi.fn(), logout: vi.fn(),
    } as any);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('após enviar o logo, a sidebar recarrega o Escritório e mostra o logo novo', async () => {
    const fetchMock = fakeBackend(SEM_LOGO, () => ({ status: 200, escritorio: COM_LOGO }));
    vi.stubGlobal('fetch', fetchMock);
    renderComSidebar(SEM_LOGO);

    expect(await screen.findByRole('img', { name: 'Silva Advocacia sem logo' })).toBeInTheDocument();
    const antes = getsDoEscritorio(fetchMock);
    await enviar();

    const img = await screen.findByRole('img', { name: 'Logo de Silva Advocacia' });
    expect(img.getAttribute('src')).toBe(`/escritorios/esc-1/logo?v=${encodeURIComponent(COM_LOGO.updated_at)}`);
    expect(getsDoEscritorio(fetchMock)).toBeGreaterThan(antes);
  });

  it('após remover o logo, a sidebar volta à balança', async () => {
    const fetchMock = fakeBackend(COM_LOGO, () => ({ status: 200, escritorio: { ...SEM_LOGO, updated_at: '2026-12-14T12:00:00+00:00' } }));
    vi.stubGlobal('fetch', fetchMock);
    renderComSidebar(COM_LOGO);

    expect(await screen.findByRole('img', { name: 'Logo de Silva Advocacia' })).toBeInTheDocument();
    const antes = getsDoEscritorio(fetchMock);
    fireEvent.click(screen.getByRole('button', { name: 'Remover logo' }));
    const confirmacao = await screen.findByRole('alertdialog', { name: /remover logo/i });
    fireEvent.click(within(confirmacao).getByRole('button', { name: 'Remover' }));

    expect(await screen.findByRole('img', { name: 'Silva Advocacia sem logo' })).toBeInTheDocument();
    expect(screen.queryByRole('img', { name: 'Logo de Silva Advocacia' })).not.toBeInTheDocument();
    expect(getsDoEscritorio(fetchMock)).toBeGreaterThan(antes);
  });

  it('envio com erro mostra o aviso e não recarrega o Escritório', async () => {
    const fetchMock = fakeBackend(SEM_LOGO, () => ({ status: 413, detail: 'logo excede 2 MB' }));
    vi.stubGlobal('fetch', fetchMock);
    renderComSidebar(SEM_LOGO);

    await screen.findByRole('img', { name: 'Silva Advocacia sem logo' });
    const antes = getsDoEscritorio(fetchMock);
    await enviar();

    expect(await within(notifications()).findByText('logo excede 2 MB')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByLabelText('Enviar logo')).toBeEnabled());
    expect(getsDoEscritorio(fetchMock)).toBe(antes);
  });

  it('remoção com erro mostra o aviso e não recarrega o Escritório', async () => {
    const fetchMock = fakeBackend(COM_LOGO, () => ({ status: 500, detail: 'falha no storage' }));
    vi.stubGlobal('fetch', fetchMock);
    renderComSidebar(COM_LOGO);

    await screen.findByRole('img', { name: 'Logo de Silva Advocacia' });
    const antes = getsDoEscritorio(fetchMock);
    fireEvent.click(screen.getByRole('button', { name: 'Remover logo' }));
    const confirmacao = await screen.findByRole('alertdialog', { name: /remover logo/i });
    fireEvent.click(within(confirmacao).getByRole('button', { name: 'Remover' }));

    expect(await within(notifications()).findByText('falha no storage')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('button', { name: 'Remover logo' })).toBeEnabled());
    expect(getsDoEscritorio(fetchMock)).toBe(antes);
    expect(screen.getByRole('img', { name: 'Logo de Silva Advocacia' })).toBeInTheDocument();
  });
});
