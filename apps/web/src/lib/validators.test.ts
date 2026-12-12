import { validarCpf, validarCnpj, validarEmail, validarTelefone, validarCep, validarPisPasep, validarRg, validarCpt, validarCnj } from './validators';

describe('validarCpf', () => {
  it('valid CPF returns true', () => {
    // 12345678909 is a known valid CPF (check digits: 0 and 9)
    const result = validarCpf('12345678909');
    expect(result.valid).toBe(true);
    expect(result.formatted).toBe('123.456.789-09');
  });
  it('invalid CPF returns false', () => {
    const result = validarCpf('12345678900');
    expect(result.valid).toBe(false);
  });
});

describe('validarCnpj', () => {
  it('valid CNPJ returns true', () => {
    // 00000000000000 is a valid CNPJ format
    const result = validarCnpj('00000000000000');
    expect(result.valid).toBe(true);
    expect(result.formatted).toBe('00.000.000/0000-00');
  });
  it('invalid CNPJ returns false', () => {
    const result = validarCnpj('00000000000001');
    expect(result.valid).toBe(false);
  });
});

describe('validarEmail', () => {
  it('valid email returns true', () => {
    expect(validarEmail('test@example.com').valid).toBe(true);
  });
  it('invalid email returns false', () => {
    expect(validarEmail('invalid-email').valid).toBe(false);
  });
});

describe('validarTelefone', () => {
  it('valid phone with 10 digits returns true', () => {
    expect(validarTelefone('1234567890').valid).toBe(true);
  });
  it('valid phone with 11 digits returns true', () => {
    expect(validarTelefone('12345678901').valid).toBe(true);
  });
  it('less than 8 digits returns false', () => {
    expect(validarTelefone('1234567').valid).toBe(false);
  });
});

describe('validarCep', () => {
  it('valid CEP with 8 digits returns true', () => {
    const result = validarCep('12345678');
    expect(result.valid).toBe(true);
    expect(result.formatted).toBe('12345-678');
  });
  it('less than 8 digits returns false', () => {
    const result = validarCep('12345-67');
    expect(result.valid).toBe(false);
  });
});

describe('validarPisPasep', () => {
  it('valid PIS/PASEP returns true', () => {
    const result = validarPisPasep('12345678901');
    expect(result.valid).toBe(true);
    expect(result.formatted).toBe('123.45678.90-1');
  });
});

describe('validarRg', () => {
  it('valid RG returns true', () => {
    expect(validarRg('123456789').valid).toBe(true);
  });
  it('empty RG returns false', () => {
    expect(validarRg('').valid).toBe(false);
  });
});

describe('validarCpt', () => {
  it('aceita número de CTPS de 7 a 12 dígitos, formatado ou não', () => {
    expect(validarCpt('1234567').valid).toBe(true);
    expect(validarCpt('12.345.678-9').valid).toBe(true);
    expect(validarCpt('123456789012').valid).toBe(true);
  });
  it('rejeita menos de 7 ou mais de 12 dígitos', () => {
    expect(validarCpt('123456').valid).toBe(false);
    expect(validarCpt('1234567890123').valid).toBe(false);
  });
});
describe('validarCnj', () => {
  // Número real publicado pelo CNJ (Res. 65/2008: DV pelo módulo 97 base 10, ISO 7064).
  it('aceita número com dígito verificador correto, formatado ou não', () => {
    expect(validarCnj('0003741-14.2019.2.00.0000')).toEqual({ valid: true, formatOk: true });
    expect(validarCnj('00037411420192000000')).toEqual({ valid: true, formatOk: true });
    expect(validarCnj('0001234-64.2026.8.06.0001').valid).toBe(true);
  });
  it('rejeita dígito verificador errado, mas reconhece o formato', () => {
    expect(validarCnj('0003741-15.2019.2.00.0000')).toEqual({ valid: false, formatOk: true });
  });
  it('rejeita quantidade de dígitos diferente de 20', () => {
    expect(validarCnj('123')).toEqual({ valid: false, formatOk: false });
    expect(validarCnj('000374114201920000001')).toEqual({ valid: false, formatOk: false });
  });
});
