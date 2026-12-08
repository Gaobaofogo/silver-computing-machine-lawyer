import { render, screen, fireEvent } from '@testing-library/react';
import { describe, expect, test, vi } from 'vitest';
import React from 'react';
import { Button } from '../Button';
import { Input } from '../Input';
import { Card } from '../Card';
import { Modal } from '../Modal';
import { Tabs } from '../Tabs';
import { Chip } from '../Chip';
import { Toast } from '../Toast';
import { Skeleton } from '../Skeleton';
import { EmptyState } from '../EmptyState';

describe('UI base components', () => {
  test('Button renders label and calls onClick', () => {
    const onClick = vi.fn();
    render(<Button onClick={onClick}>Salvar</Button>);
    const btn = screen.getByRole('button', { name: 'Salvar' });
    fireEvent.click(btn);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  test('Button forwards disabled, type and aria attributes', () => {
    const onClick = vi.fn();
    render(<Button type="submit" disabled aria-label="Gerar relatório" onClick={onClick}>Gerar</Button>);
    const btn = screen.getByRole('button', { name: 'Gerar relatório' });
    expect(btn).toBeDisabled();
    expect(btn).toHaveAttribute('type', 'submit');
    fireEvent.click(btn);
    expect(onClick).not.toHaveBeenCalled();
  });

  test('Button supports variant primary', () => {
    render(<Button variant="primary">Primario</Button>);
    expect(screen.getByRole('button', { name: 'Primario' })).toHaveClass('bg-[var(--color-primary)]');
  });

  test('Input renders label and placeholder', () => {
    render(<Input label="Nome" placeholder="Digite" />);
    expect(screen.getByLabelText('Nome')).toBeInTheDocument();
    expect(screen.getByPlaceholderText('Digite')).toBeInTheDocument();
  });

  test('Card renders children', () => {
    render(<Card>Conteudo</Card>);
    expect(screen.getByText('Conteudo')).toBeInTheDocument();
  });

  test('Modal opens and closes', () => {
    const onClose = vi.fn();
    render(
      <Modal open={true} onClose={onClose} title="Titulo">
        <p>Corpo</p>
      </Modal>
    );
    expect(screen.getByText('Titulo')).toBeInTheDocument();
    expect(screen.getByText('Corpo')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Fechar' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  test('Tabs switches panels', () => {
    render(
      <Tabs
        tabs={[
          { id: 'a', label: 'Aba A' },
          { id: 'b', label: 'Aba B' },
        ]}
        panels={[
          { id: 'a', label: 'Aba A', content: <p>Painel A</p> },
          { id: 'b', label: 'Aba B', content: <p>Painel B</p> },
        ]}
      />
    );
    expect(screen.getByText('Painel A')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', { name: 'Aba B' }));
    expect(screen.getByText('Painel B')).toBeInTheDocument();
  });

  test('Chip renders label and optional onRemove', () => {
    const onRemove = vi.fn();
    render(<Chip label="Filtro" onRemove={onRemove} />);
    expect(screen.getByText('Filtro')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Remover Filtro' }));
    expect(onRemove).toHaveBeenCalledTimes(1);
  });

  test('Toast renders message with role status', () => {
    render(<Toast message="Operacao concluida" />);
    expect(screen.getByRole('status')).toHaveTextContent('Operacao concluida');
  });

  test('Skeleton renders with aria-busy', () => {
    render(<Skeleton />);
    expect(screen.getByTestId('skeleton')).toHaveAttribute('aria-busy', 'true');
  });

  test('EmptyState renders title, description and CTA', () => {
    const onAction = vi.fn();
    render(
      <EmptyState
        title="Nenhum dado"
        description="Cadastre o primeiro registro"
        actionLabel="Cadastrar"
        onAction={onAction}
      />
    );
    expect(screen.getByText('Nenhum dado')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Cadastrar' }));
    expect(onAction).toHaveBeenCalledTimes(1);
  });
});