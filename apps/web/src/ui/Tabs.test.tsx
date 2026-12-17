import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, test } from 'vitest';
import { Tabs } from './Tabs';

const TABS = [
  { id: 'dados', label: 'Dados gerais', content: <p>Painel de dados</p> },
  { id: 'movimentos', label: 'Movimentações', content: <p>Painel de movimentações</p> },
  { id: 'partes', label: 'Partes', content: <p>Painel de partes</p> },
];

describe('Tabs', () => {
  test('mostra só o painel da aba ativa', () => {
    render(<Tabs label="Seções do processo" tabs={TABS} />);

    expect(screen.getByRole('tablist', { name: 'Seções do processo' })).toBeInTheDocument();
    expect(screen.getByRole('tabpanel')).toHaveTextContent('Painel de dados');
    expect(screen.queryByText('Painel de movimentações')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: 'Movimentações' }));

    expect(screen.getByRole('tab', { name: 'Movimentações' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('tab', { name: 'Dados gerais' })).toHaveAttribute('aria-selected', 'false');
    expect(screen.getByRole('tabpanel', { name: 'Movimentações' })).toHaveTextContent('Painel de movimentações');
    expect(screen.queryByText('Painel de dados')).not.toBeInTheDocument();
  });

  test('setas, Home e End navegam entre as abas e ativam a aba focada', async () => {
    render(<Tabs label="Seções do processo" tabs={TABS} />);
    const dados = screen.getByRole('tab', { name: 'Dados gerais' });
    dados.focus();

    fireEvent.keyDown(dados, { key: 'ArrowRight' });
    await waitFor(() => expect(screen.getByRole('tab', { name: 'Movimentações' })).toHaveFocus());
    expect(screen.getByRole('tabpanel')).toHaveTextContent('Painel de movimentações');

    fireEvent.keyDown(document.activeElement!, { key: 'End' });
    await waitFor(() => expect(screen.getByRole('tab', { name: 'Partes' })).toHaveFocus());
    expect(screen.getByRole('tabpanel')).toHaveTextContent('Painel de partes');

    fireEvent.keyDown(document.activeElement!, { key: 'ArrowRight' });
    await waitFor(() => expect(dados).toHaveFocus());
    expect(screen.getByRole('tabpanel')).toHaveTextContent('Painel de dados');
  });

  test('modo controlado: avisa a troca e mostra a aba recebida por value', () => {
    const changes: string[] = [];
    const { rerender } = render(
      <Tabs label="Seções" tabs={TABS} value="partes" onValueChange={(id) => changes.push(id)} />,
    );
    expect(screen.getByRole('tabpanel')).toHaveTextContent('Painel de partes');

    fireEvent.click(screen.getByRole('tab', { name: 'Dados gerais' }));
    expect(changes).toEqual(['dados']);
    expect(screen.getByRole('tabpanel')).toHaveTextContent('Painel de partes');

    rerender(<Tabs label="Seções" tabs={TABS} value="dados" onValueChange={(id) => changes.push(id)} />);
    expect(screen.getByRole('tabpanel')).toHaveTextContent('Painel de dados');
  });

  test('aba desabilitada aparece, não é selecionável e não tem painel', () => {
    const changes: string[] = [];
    render(
      <Tabs
        label="Seções"
        tabs={TABS.map((tab) => ({ ...tab, disabled: true }))}
        onValueChange={(id) => changes.push(id)}
      />,
    );

    expect(screen.getByRole('tab', { name: 'Movimentações' })).toBeDisabled();
    fireEvent.click(screen.getByRole('tab', { name: 'Movimentações' }));
    expect(changes).toEqual([]);
    expect(screen.queryByRole('tabpanel')).not.toBeInTheDocument();
  });
});
