import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, test, vi } from 'vitest';
import { Button } from './Button';

describe('Button', () => {
  test('fica habilitado mesmo quando a classe do chamador contém "disabled"', () => {
    const onClick = vi.fn();
    render(<Button className="disabled:cursor-not-allowed" onClick={onClick}>Salvar</Button>);

    const btn = screen.getByRole('button', { name: 'Salvar' });
    expect(btn).toBeEnabled();
    fireEvent.click(btn);
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  test('desabilita só pela prop disabled', () => {
    const onClick = vi.fn();
    render(<Button disabled onClick={onClick}>Salvar</Button>);

    const btn = screen.getByRole('button', { name: 'Salvar' });
    expect(btn).toBeDisabled();
    fireEvent.click(btn);
    expect(onClick).not.toHaveBeenCalled();
  });

  test('encaminha a ref para o elemento button', () => {
    const ref = { current: null as HTMLButtonElement | null };
    render(<Button ref={ref}>Foco</Button>);
    expect(ref.current).toBe(screen.getByRole('button', { name: 'Foco' }));
  });

  test('encaminha type e atributos aria para o button', () => {
    render(<Button type="submit" aria-label="Gerar relatório">Gerar</Button>);
    expect(screen.getByRole('button', { name: 'Gerar relatório' })).toHaveAttribute('type', 'submit');
  });
});
