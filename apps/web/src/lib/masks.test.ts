import { formatCpf, formatCnpj, formatTelefone, formatCep, formatPisPasep, formatRg, formatCnj } from './masks';

describe('formatCpf', () => {
  it('formats a valid CPF (11 digits)', () => {
    expect(formatCpf('12345678909')).toBe('123.456.789-09');
  });
  it('formats digits with mask', () => {
    expect(formatCpf('12345678901')).toBe('123.456.789-01');
  });
});

describe('formatCnpj', () => {
  it('formats a valid CNPJ (14 digits)', () => {
    expect(formatCnpj('00000000000000')).toBe('00.000.000/0000-00');
  });
});

describe('formatTelefone', () => {
  it('formats 10 digits as (XX) XXXX-XXXX', () => {
    expect(formatTelefone('1234567890')).toBe('(12) 3456-7890');
  });
  it('formats 11 digits as (XX) XXXXX-XXXX', () => {
    expect(formatTelefone('12345678901')).toBe('(12) 34567-8901');
  });
  it('accepts 8-9 digits without DDD', () => {
    expect(formatTelefone('12345678')).toBe('12345678');
  });
});

describe('formatCep', () => {
  it('formats 8 digits as 00000-000', () => {
    expect(formatCep('12345678')).toBe('12345-678');
  });
});

describe('formatPisPasep', () => {
  it('formats 11 digits with dots', () => {
    expect(formatPisPasep('12345678901')).toBe('123.45678.90-1');
  });
});

describe('formatRg', () => {
  it('applies visual mask XXX.XXX.XXX for 9 digits (no hyphen)', () => {
    expect(formatRg('123456789')).toBe('123.456.789');
  });
  it('keeps partial digits without mask', () => {
    expect(formatRg('12345')).toBe('12345');
  });
  it('applies visual mask XXX.XXX.XXX-X for 10 digits', () => {
    expect(formatRg('1234567890')).toBe('123.456.789-0');
  });
  it('limits to 10 digits', () => {
    expect(formatRg('12345678901')).toBe('123.456.789-0');
  });
});
describe('formatCnj', () => {
  it('formata os 20 dígitos como NNNNNNN-DD.AAAA.J.TR.OOOO', () => {
    expect(formatCnj('00037411420192000000')).toBe('0003741-14.2019.2.00.0000');
  });
  it('insere cada separador só quando há dígito depois dele', () => {
    expect(formatCnj('0003741')).toBe('0003741');
    expect(formatCnj('00037411')).toBe('0003741-1');
    expect(formatCnj('000374114')).toBe('0003741-14');
    expect(formatCnj('0003741142019')).toBe('0003741-14.2019');
    expect(formatCnj('00037411420192')).toBe('0003741-14.2019.2');
    expect(formatCnj('0003741142019200')).toBe('0003741-14.2019.2.00');
    expect(formatCnj('00037411420192000')).toBe('0003741-14.2019.2.00.0');
  });
  it('ignora o que não é dígito', () => {
    expect(formatCnj('0003741-14.2019.2.00.0000')).toBe('0003741-14.2019.2.00.0000');
  });
});
