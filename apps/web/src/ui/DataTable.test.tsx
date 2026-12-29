import React from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, test, vi } from 'vitest';
import { DataTable, type DataTableColumn } from './DataTable';
import { EmptyState } from './EmptyState';

interface Row {
  id: string;
  nome: string;
  cidade: string;
}

const ROWS: Row[] = [
  { id: 'r1', nome: 'Ana Lima', cidade: 'Fortaleza' },
  { id: 'r2', nome: 'Bruno Reis', cidade: 'Natal' },
];

const COLUMNS: DataTableColumn<Row>[] = [
  { header: 'Nome', cell: (r) => r.nome },
  { header: 'Cidade', cell: (r) => r.cidade },
];

const renderTable = (props: Partial<React.ComponentProps<typeof DataTable<Row>>> = {}) =>
  render(
    <DataTable<Row>
      ariaLabel="Pessoas"
      columns={COLUMNS}
      rows={ROWS}
      rowKey={(r) => r.id}
      emptyState={<EmptyState title="Nenhuma pessoa encontrada." />}
      {...props}
    />,
  );

describe('DataTable', () => {
  test('renderiza cabeçalhos e uma linha por registro', () => {
    renderTable();
    const table = screen.getByRole('table', { name: 'Pessoas' });
    expect(within(table).getByRole('columnheader', { name: 'Nome' })).toBeInTheDocument();
    expect(within(table).getByRole('columnheader', { name: 'Cidade' })).toBeInTheDocument();
    const rows = within(table).getAllByRole('row').slice(1);
    expect(rows).toHaveLength(2);
    expect(within(rows[0]).getByText('Ana Lima')).toBeInTheDocument();
    expect(within(rows[1]).getByText('Natal')).toBeInTheDocument();
  });

  test('clique e Enter na linha chamam onRowClick com o registro', () => {
    const onRowClick = vi.fn();
    renderTable({ onRowClick });
    const linha = screen.getByText('Bruno Reis').closest('tr')!;
    fireEvent.click(linha);
    expect(onRowClick).toHaveBeenCalledWith(ROWS[1]);
    fireEvent.keyDown(linha, { key: 'Enter' });
    expect(onRowClick).toHaveBeenCalledTimes(2);
  });

  test('isEmphasized põe só aquelas linhas em negrito', () => {
    renderTable({ isEmphasized: (r) => r.id === 'r2' });
    expect(screen.getByText('Bruno Reis').closest('tr')).toHaveClass('font-semibold');
    expect(screen.getByText('Ana Lima').closest('tr')).not.toHaveClass('font-semibold');
  });

  test('enquanto carrega mostra skeleton e não mostra linhas nem vazio', () => {
    renderTable({ isLoading: true, rows: [] });
    expect(screen.getAllByTestId('skeleton').length).toBeGreaterThan(0);
    expect(screen.queryByText('Nenhuma pessoa encontrada.')).not.toBeInTheDocument();
  });

  test('sem registros mostra o estado vazio', () => {
    renderTable({ rows: [] });
    expect(screen.getByText('Nenhuma pessoa encontrada.')).toBeInTheDocument();
  });

  test('com erro mostra a mensagem em role=alert no lugar das linhas', () => {
    renderTable({ error: 'Falha ao carregar pessoas' });
    expect(screen.getByRole('alert')).toHaveTextContent('Falha ao carregar pessoas');
    expect(screen.queryByText('Ana Lima')).not.toBeInTheDocument();
  });

  test('paginação mostra total e página e navega', () => {
    const onPageChange = vi.fn();
    renderTable({ pagination: { page: 2, pageCount: 3, total: 45, onPageChange } });
    const nav = screen.getByRole('navigation', { name: 'Paginação' });
    expect(nav).toHaveTextContent('45 registros');
    expect(nav).toHaveTextContent('Página 2 de 3');
    fireEvent.click(within(nav).getByRole('button', { name: 'Página anterior' }));
    expect(onPageChange).toHaveBeenLastCalledWith(1);
    fireEvent.click(within(nav).getByRole('button', { name: 'Próxima página' }));
    expect(onPageChange).toHaveBeenLastCalledWith(3);
  });

  test('desabilita anterior na primeira página e próxima na última', () => {
    renderTable({ pagination: { page: 1, pageCount: 1, total: 1, onPageChange: vi.fn() } });
    expect(screen.getByRole('button', { name: 'Página anterior' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Próxima página' })).toBeDisabled();
    expect(screen.getByRole('navigation', { name: 'Paginação' })).toHaveTextContent('1 registro');
  });
});
