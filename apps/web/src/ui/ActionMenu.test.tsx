import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, test, vi } from 'vitest';
import { ActionMenu, type ActionMenuProps } from './ActionMenu';
import { openActionMenu } from './actionMenuTestUtils';

const renderMenu = (props: Partial<ActionMenuProps> = {}) => {
  const onProcuracao = vi.fn();
  const onContrato = vi.fn();
  render(
    <ActionMenu
      label="Gerar Documento"
      ariaLabel="Gerar Documento para Maria"
      icon={<svg data-testid="menu-icon" />}
      heading="Gerar documento"
      items={[
        { key: 'procuracao', label: 'Procuração', onSelect: onProcuracao },
        { key: 'contrato', label: 'Contrato…', onSelect: onContrato },
      ]}
      {...props}
    />,
  );
  return { onProcuracao, onContrato, trigger: screen.getByRole('button', { name: props.ariaLabel ?? props.label ?? 'Gerar Documento para Maria' }) };
};

describe('ActionMenu', () => {
  test('o gatilho mostra ícone, label e "▾"; ariaLabel é o nome acessível; anuncia o menu fechado', () => {
    const { trigger } = renderMenu();
    expect(trigger).toHaveAttribute('aria-haspopup', 'menu');
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
    expect(trigger).toHaveTextContent('Gerar Documento');
    expect(trigger).toHaveTextContent('▾');
    expect(trigger).toContainElement(screen.getByTestId('menu-icon'));
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });

  test('sem ariaLabel o nome acessível é o texto visível', () => {
    const { trigger } = renderMenu({ ariaLabel: undefined, label: 'Gerar Documento' });
    expect(trigger).toHaveAccessibleName('Gerar Documento');
  });

  test('busy troca o ícone pelo indicador de trabalhando', () => {
    renderMenu({ busy: true });
    expect(screen.queryByTestId('menu-icon')).not.toBeInTheDocument();
    expect(screen.getByTestId('action-menu-spinner')).toBeInTheDocument();
  });

  test('clique abre o menu com os itens; o título não é item nem recebe foco', async () => {
    const { trigger } = renderMenu();
    openActionMenu(trigger);
    const menu = await screen.findByRole('menu');
    expect(trigger).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getAllByRole('menuitem').map((i) => i.textContent)).toEqual(['Procuração', 'Contrato…']);
    const heading = screen.getByText('Gerar documento');
    expect(menu).toContainElement(heading);
    expect(heading).not.toHaveAttribute('role', 'menuitem');
    expect(heading).not.toHaveAttribute('tabindex');
  });

  test.each(['Enter', ' ', 'ArrowDown'])('a tecla %j abre o menu', async (key) => {
    const { trigger } = renderMenu();
    fireEvent.keyDown(trigger, { key });
    expect(await screen.findByRole('menu')).toBeInTheDocument();
  });

  test('setas movem o foco entre os itens', async () => {
    const { trigger } = renderMenu();
    fireEvent.keyDown(trigger, { key: 'ArrowDown' });
    const [primeiro, segundo] = await screen.findAllByRole('menuitem');
    await waitFor(() => expect(primeiro).toHaveFocus());
    fireEvent.keyDown(primeiro, { key: 'ArrowDown' });
    await waitFor(() => expect(segundo).toHaveFocus());
    fireEvent.keyDown(segundo, { key: 'ArrowUp' });
    await waitFor(() => expect(primeiro).toHaveFocus());
  });

  test('Escape fecha o menu e devolve o foco ao gatilho', async () => {
    const { trigger } = renderMenu();
    fireEvent.keyDown(trigger, { key: 'ArrowDown' });
    const [primeiro] = await screen.findAllByRole('menuitem');
    fireEvent.keyDown(primeiro, { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('menu')).not.toBeInTheDocument());
    expect(trigger).toHaveFocus();
    expect(trigger).toHaveAttribute('aria-expanded', 'false');
  });

  test('escolher um item chama o handler e fecha o menu', async () => {
    const { trigger, onContrato, onProcuracao } = renderMenu();
    openActionMenu(trigger);
    fireEvent.click(await screen.findByRole('menuitem', { name: 'Contrato…' }));
    expect(onContrato).toHaveBeenCalledTimes(1);
    expect(onProcuracao).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByRole('menu')).not.toBeInTheDocument());
  });

  test('item desabilitado é anunciado e não pode ser escolhido', async () => {
    const onSelect = vi.fn();
    const { trigger } = renderMenu({ items: [{ key: 'p', label: 'Processos', onSelect, disabled: true }] });
    openActionMenu(trigger);
    const item = await screen.findByRole('menuitem', { name: 'Processos' });
    expect(item).toHaveAttribute('aria-disabled', 'true');
    fireEvent.click(item);
    fireEvent.keyDown(item, { key: 'Enter' });
    expect(onSelect).not.toHaveBeenCalled();
    expect(screen.getByRole('menu')).toBeInTheDocument();
  });

  test('busy mostra o indicador e aria-busy, e o gatilho continua focável', () => {
    const { trigger } = renderMenu({ busy: true });
    expect(trigger).toHaveAttribute('aria-busy', 'true');
    expect(trigger).toBeEnabled();
    expect(screen.getByTestId('action-menu-spinner')).toBeInTheDocument();
    trigger.focus();
    expect(trigger).toHaveFocus();
  });

  test('sem busy não há indicador', () => {
    const { trigger } = renderMenu();
    expect(trigger).toHaveAttribute('aria-busy', 'false');
    expect(screen.queryByTestId('action-menu-spinner')).not.toBeInTheDocument();
  });

  test('cliques e teclas no gatilho e no menu não chegam à linha clicável', async () => {
    const onRowClick = vi.fn();
    const onRowKeyDown = vi.fn();
    const onSelect = vi.fn();
    render(
      <table><tbody>
        <tr onClick={onRowClick} onKeyDown={onRowKeyDown}>
          <td>
            <ActionMenu label="Ações" items={[{ key: 'a', label: 'A', onSelect }]} />
          </td>
        </tr>
      </tbody></table>,
    );
    const trigger = screen.getByRole('button', { name: 'Ações' });
    fireEvent.keyDown(trigger, { key: 'Enter' });
    fireEvent.keyDown(await screen.findByRole('menuitem', { name: 'A' }), { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('menu')).not.toBeInTheDocument());
    openActionMenu(trigger);
    fireEvent.click(await screen.findByRole('menuitem', { name: 'A' }));
    expect(onSelect).toHaveBeenCalled();
    expect(onRowClick).not.toHaveBeenCalled();
    expect(onRowKeyDown).not.toHaveBeenCalled();
  });
});
