import React from 'react';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import { vi, beforeEach } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { AdminAuditoria } from './AdminAuditoria';

const okJson = (o: unknown, status = 200) =>
  new Response(JSON.stringify(o), { status, headers: { 'Content-Type': 'application/json' } });

const LOGS = [
  { ts: '2026-11-18T10:00:00Z', ip: '10.0.0.1', user_id: 'u1', role: 'admin', escritorio_id: 'e1', op: 'GET', path: '/clientes', status_code: 200 },
  { ts: '2026-11-18T10:05:00Z', ip: '10.0.0.2', user_id: 'u2', role: 'advogado', escritorio_id: 'e1', op: 'POST', path: '/processos', status_code: 201 },
];

const renderIt = () => render(
  <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
    <AdminAuditoria />
  </QueryClientProvider>
);

describe('AdminAuditoria', () => {
  beforeEach(() => {
    global.fetch = vi.fn(() => Promise.resolve(okJson({ status: 'ok', logs: LOGS }))) as any;
  });

  test('renderiza logs e filtra por path/op', async () => {
    renderIt();
    await waitFor(() => expect(screen.getByText('/clientes')).toBeInTheDocument());
    expect(screen.getByText('/processos')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/buscar/i), { target: { value: 'processos' } });
    expect(screen.queryByText('/clientes')).not.toBeInTheDocument();
    expect(screen.getByText('/processos')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/buscar/i), { target: { value: 'GET' } });
    expect(screen.getByText('/clientes')).toBeInTheDocument();
    expect(screen.queryByText('/processos')).not.toBeInTheDocument();
  });
});
