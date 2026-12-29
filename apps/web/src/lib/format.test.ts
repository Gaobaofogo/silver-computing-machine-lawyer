import { describe, expect, test } from 'vitest';
import { clienteLabel, formatBRL, formatDate, formatDateTime, reclamadoLabel } from './format';

describe('formatDate', () => {
  test('data ISO sem hora vira dd/mm/aaaa sem deslocar o dia pelo fuso', () => {
    expect(formatDate('2026-03-01')).toBe('01/03/2026');
  });

  test('data-hora ISO mostra o dia no fuso local', () => {
    expect(formatDate('2026-11-20T15:30:00')).toBe('20/11/2026');
  });

  test('valor vazio vira travessão', () => {
    expect(formatDate(undefined)).toBe('—');
    expect(formatDate(null)).toBe('—');
    expect(formatDate('')).toBe('—');
  });

  test('texto que não é data volta como veio', () => {
    expect(formatDate('ontem')).toBe('ontem');
  });
});

describe('formatBRL', () => {
  test('valor da API vira reais em pt-BR', () => {
    expect(formatBRL('15000.50')).toMatch(/^R\$\s15\.000,50$/);
  });

  test('ausente ou vazio vira null', () => {
    expect(formatBRL(null)).toBeNull();
    expect(formatBRL(undefined)).toBeNull();
    expect(formatBRL('')).toBeNull();
  });
});

describe('rótulos das partes', () => {
  test('Cliente: nome e CPF mascarado', () => {
    expect(clienteLabel({ nome_completo: 'Maria da Silva', cpf: '529.982.247-25' }))
      .toBe('Maria da Silva — ***.***.***-25');
  });

  test('Reclamado PJ usa a razão social e o CNPJ; PF o nome e o CPF', () => {
    expect(reclamadoLabel({ tipo: 'pj', razao: 'ALFA LTDA', cnpj: '11.222.333/0001-81' }))
      .toBe('ALFA LTDA — **.***.***/****-81');
    expect(reclamadoLabel({ tipo: 'pf', nome: 'João', cpf: '123.456.789-09' }))
      .toBe('João — ***.***.***-09');
  });
});

test('formatDateTime mostra o dia e a hora de São Paulo, seja qual for o fuso do navegador', () => {
  expect(formatDateTime('2026-12-28T12:30:00+00:00')).toBe('28/12/2026 às 09:30');
  expect(formatDateTime('2026-12-28T02:05:00+00:00')).toBe('27/12/2026 às 23:05');
  expect(formatDateTime(null)).toBe('—');
  expect(formatDateTime('texto')).toBe('texto');
});
