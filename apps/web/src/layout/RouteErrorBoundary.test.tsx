import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { Link, MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { RouteErrorBoundary } from './RouteErrorBoundary';

const Quebra: React.FC = () => {
  throw new TypeError("Cannot read properties of undefined (reading 'filter')");
};

const renderIt = (url: string) =>
  render(
    <MemoryRouter initialEntries={[url]}>
      <nav><Link to="/ok">Outra tela</Link></nav>
      <RouteErrorBoundary>
        <Routes>
          <Route path="/quebra" element={<Quebra />} />
          <Route path="/ok" element={<p>Tela ok</p>} />
        </Routes>
      </RouteErrorBoundary>
    </MemoryRouter>,
  );

beforeEach(() => {
  // React registra no console o erro capturado; aqui ele é esperado.
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
});

test('erro ao renderizar uma tela mostra um aviso e mantém o resto da página', () => {
  renderIt('/quebra');
  expect(screen.getByRole('alert')).toHaveTextContent('Não foi possível exibir esta tela.');
  expect(screen.getByRole('link', { name: 'Outra tela' })).toBeInTheDocument();
});

test('navegar para outra tela tira o aviso', () => {
  renderIt('/quebra');
  fireEvent.click(screen.getByRole('link', { name: 'Outra tela' }));
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  expect(screen.getByText('Tela ok')).toBeInTheDocument();
});

test('sem erro, mostra a tela normalmente', () => {
  renderIt('/ok');
  expect(screen.getByText('Tela ok')).toBeInTheDocument();
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
});
