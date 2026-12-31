import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import {
  clienteLabel, formatBRL, formatDate, formatDateTime, formatDiaMes, formatMomento, reclamadoLabel,
} from './format';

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

describe('data-hora relativa a hoje, no fuso de São Paulo', () => {
  beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'], now: new Date('2027-01-01T12:00:00Z') }); });
  afterEach(() => { vi.useRealTimers(); });

  test.each([
    ['2027-01-01T08:06:00+00:00', 'hoje às 05:06', '01/01'],
    ['2027-01-02T08:06:00+00:00', 'amanhã às 05:06', '02/01'],
    // 02:59 UTC do dia 2 ainda é hoje em São Paulo; 03:00, amanhã.
    ['2027-01-02T02:59:00+00:00', 'hoje às 23:59', '01/01'],
    ['2027-01-02T03:00:00+00:00', 'amanhã às 00:00', '02/01'],
    ['2027-01-03T08:06:00+00:00', '03/01 às 05:06', '03/01'],
    ['2026-12-31T08:06:00+00:00', 'ontem às 05:06', '31/12/2026'],
    ['2026-12-30T08:06:00+00:00', '30/12/2026 às 05:06', '30/12/2026'],
    [null, '—', '—'],
  ])('%s', (iso, momento, diaMes) => {
    expect(formatMomento(iso)).toBe(momento);
    expect(formatDiaMes(iso)).toBe(diaMes);
  });

  test('outro dia do ano atual sai sem o ano', () => {
    vi.setSystemTime(new Date('2026-12-28T12:00:00Z'));
    expect(formatMomento('2026-12-26T08:06:00+00:00')).toBe('26/12 às 05:06');
  });
});
