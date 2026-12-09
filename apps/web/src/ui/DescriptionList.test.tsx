import React from 'react';
import { render, screen, within } from '@testing-library/react';
import { DescriptionList, DetailView } from './DescriptionList';

describe('DescriptionList', () => {
  test('renderiza cada item como par termo/valor', () => {
    render(
      <DescriptionList
        items={[
          { term: 'CPF', value: '***.***.***-70' },
          { term: 'Estado Civil', value: 'Casado' },
        ]}
      />,
    );
    const terms = screen.getAllByRole('term');
    const values = screen.getAllByRole('definition');
    expect(terms.map((t) => t.textContent)).toEqual(['CPF', 'Estado Civil']);
    expect(values.map((v) => v.textContent)).toEqual(['***.***.***-70', 'Casado']);
  });

  test('omite itens sem valor (null, undefined, string vazia)', () => {
    render(
      <DescriptionList
        items={[
          { term: 'CPF', value: '123' },
          { term: 'Telefone', value: null },
          { term: 'Email', value: undefined },
          { term: 'Razão Social', value: '' },
        ]}
      />,
    );
    expect(screen.getAllByRole('term').map((t) => t.textContent)).toEqual(['CPF']);
  });

  test('aceita testId no valor e conteúdo React como valor', () => {
    render(
      <DescriptionList
        items={[{ term: 'Endereço', value: <address>Rua A, 10</address>, testId: 'endereco', fullWidth: true }]}
      />,
    );
    const dd = screen.getByTestId('endereco');
    expect(within(dd).getByText('Rua A, 10').tagName).toBe('ADDRESS');
  });
});

describe('DetailView', () => {
  test('mostra estado de carregamento', () => {
    render(<DetailView label="Detalhe" isLoading loadingText="Carregando cliente…" title="x">conteúdo</DetailView>);
    expect(screen.getByText('Carregando cliente…')).toBeInTheDocument();
    expect(screen.queryByText('conteúdo')).not.toBeInTheDocument();
  });

  test('mostra erro como alerta', () => {
    render(<DetailView label="Detalhe" error="Erro na API (404)." title="x">conteúdo</DetailView>);
    expect(screen.getByRole('alert')).toHaveTextContent('Erro na API (404).');
    expect(screen.queryByText('conteúdo')).not.toBeInTheDocument();
  });

  test('renderiza título e conteúdo em região rotulada', () => {
    render(<DetailView label="Detalhe do Cliente" title="Maria Silva">conteúdo</DetailView>);
    const region = screen.getByRole('region', { name: 'Detalhe do Cliente' });
    expect(within(region).getByRole('heading', { level: 1 })).toHaveTextContent('Maria Silva');
    expect(within(region).getByText('conteúdo')).toBeInTheDocument();
  });
});
