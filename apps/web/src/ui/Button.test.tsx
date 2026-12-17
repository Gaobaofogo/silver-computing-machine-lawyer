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

  // The caller's colour classes can't beat a variant's (Tailwind emits `text-text`/
  // `border-text` after `text-error`/`text-muted`), so each tone needs its own variant
  // with no competing colour class.
  test('variante danger fica vermelha, sem as cores neutras do contorno', () => {
    render(<Button variant="danger">Excluir</Button>);
    const btn = screen.getByRole('button', { name: 'Excluir' });
    expect(btn).toHaveClass('text-error', 'border-error');
    expect(btn).not.toHaveClass('text-text', 'border-text');
  });

  test('variante subtle fica discreta, sem as cores neutras do contorno', () => {
    render(<Button variant="subtle">Limpar</Button>);
    const btn = screen.getByRole('button', { name: 'Limpar' });
    expect(btn).toHaveClass('text-muted', 'border-border');
    expect(btn).not.toHaveClass('text-text', 'border-text');
  });

  test('toda variante mantém o anel de foco visível', () => {
    for (const variant of ['primary', 'secondary', 'outline', 'ghost', 'danger', 'subtle'] as const) {
      const { unmount } = render(<Button variant={variant}>Ok</Button>);
      expect(screen.getByRole('button', { name: 'Ok' })).toHaveClass('focus-visible:ring-2');
      unmount();
    }
  });
});
