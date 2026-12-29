import { formatCpf, formatCnpj, formatTelefone, formatCep, formatPisPasep, formatRg, formatCpt, formatSerie } from './masks';

export function validarCpf(cpf: string): { valid: boolean; formatted: string } {
  const cleaned = cpf.replace(/\D/g, '');
  if (cleaned.length !== 11) {
    return { valid: false, formatted: formatCpf(cpf) };
  }
  const valid = isValidCpf(cleaned);
  return { valid, formatted: formatCpf(cleaned) };
}

export function validarCnpj(cnpj: string): { valid: boolean; formatted: string } {
  const cleaned = cnpj.replace(/\D/g, '');
  if (cleaned.length !== 14) {
    return { valid: false, formatted: formatCnpj(cnpj) };
  }
  const valid = isValidCnpj(cleaned);
  return { valid, formatted: formatCnpj(cleaned) };
}

export function validarEmail(email: string): { valid: boolean } {
  const regex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  return { valid: regex.test(email) };
}

export function validarTelefone(telefone: string): { valid: boolean } {
  const cleaned = telefone.replace(/\D/g, '');
  return { valid: cleaned.length >= 8 && cleaned.length <= 11 };
}

export function validarCep(cep: string): { valid: boolean; formatted: string } {
  const cleaned = cep.replace(/\D/g, '');
  if (cleaned.length !== 8) {
    return { valid: false, formatted: formatCep(cleaned) };
  }
  const valid = true;
  return { valid, formatted: formatCep(cleaned) };
}

export function validarPisPasep(pisPasep: string): { valid: boolean; formatted: string } {
  const cleaned = pisPasep.replace(/\D/g, '');
  if (cleaned.length !== 11) {
    return { valid: false, formatted: formatPisPasep(cleaned) };
  }
  const valid = true;
  const formatted = formatPisPasep(cleaned);
  return { valid, formatted };
}

export function validarRg(rg: string): { valid: boolean; formatted: string } {
  const cleaned = rg.replace(/[^a-zA-Z0-9]/g, '');
  return { valid: cleaned.length > 0, formatted: formatRg(cleaned) };
}

export function validarCpt(cpt: string): { valid: boolean; formatted: string } {
  // Número da CTPS: de 7 a 12 dígitos (a máscara aceita até 12).
  const cleaned = cpt.replace(/\D/g, '');
  const valid = cleaned.length >= 7 && cleaned.length <= 12;
  return { valid, formatted: formatCpt(cleaned) };
}

export function validarSerie(serie: string): { valid: boolean } {
  const cleaned = serie.replace(/\D/g, '');
  return { valid: cleaned.length <= 8 };
}

function isValidCpf(cpf: string): boolean {
  if (cpf.length !== 11) return false;
  const firstDigit = calculateCpfDigit(cpf.slice(0, 9));
  const secondDigit = calculateCpfDigit(cpf.slice(0, 10));
  return cpf[9] === firstDigit && cpf[10] === secondDigit;
}

function isValidCnpj(cnpj: string): boolean {
  if (cnpj.length !== 14) return false;
  const firstDigit = calculateCnpjDigit(cnpj.slice(0, 12));
  const secondDigit = calculateCnpjDigit(cnpj.slice(0, 13));
  return cnpj[12] === firstDigit && cnpj[13] === secondDigit;
}

function calculateCpfDigit(nineDigits: string): string {
  let sum = 0;
  let multiplier = nineDigits.length === 9 ? 10 : 11;
  for (let i = 0; i < nineDigits.length; i++) {
    sum += parseInt(nineDigits[i]) * multiplier;
    multiplier--;
  }
  const remainder = sum % 11;
  return remainder < 2 ? '0' : String(11 - remainder);
}

function calculateCnpjDigit(twelveDigits: string): string {
  const digits = twelveDigits.split('').map(Number);
  const weights = digits.length === 12
    ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]
    : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
  let sum = 0;
  for (let i = 0; i < digits.length; i++) {
    sum += digits[i] * weights[i];
  }
  const remainder = sum % 11;
  return remainder < 2 ? '0' : String(11 - remainder);
}
/**
 * Número único CNJ (Res. 65/2008): 20 dígitos e DV pelo módulo 97 base 10 (ISO 7064).
 * Reordenado como NNNNNNN AAAA J TR OOOO DD, o número válido tem resto 1 na divisão por 97.
 * `formatOk` separa o erro de formato do erro de dígito verificador.
 */
export function validarCnj(cnj: string): { valid: boolean; formatOk: boolean } {
  const d = cnj.replace(/\D/g, '');
  if (d.length !== 20) return { valid: false, formatOk: false };
  const reordenado = d.slice(0, 7) + d.slice(9) + d.slice(7, 9);
  const resto = [...reordenado].reduce((r, c) => (r * 10 + Number(c)) % 97, 0);
  return { valid: resto === 1, formatOk: true };
}

const OAB_NUMERO_ERRO = 'Número da OAB inválido. Use só dígitos e, se houver, a letra no fim (ex.: 12345 ou 12345-A).';

/** Número da OAB, espelho de `OabNormal` em apps/api/src/domain/oab.py. Vazio fica para o `required`. */
export function validarOabNumero(numero: string): true | string {
  const semSinais = numero.replace(/[.\s]/g, '');
  return semSinais === '' || /^0*[1-9][0-9]*-?[A-Z]?$/i.test(semSinais) || OAB_NUMERO_ERRO;
}

/**
 * Política de senha (ADR-0006 §5), espelho de `password_policy` em apps/api/src/services/auth.py.
 * Se a política mudar, os dois lados mudam juntos.
 */
export type SenhaRegraId = 'tamanho' | 'numero' | 'simbolo' | 'maiuscula';

export interface SenhaRegra {
  id: SenhaRegraId;
  label: string;
  atende: (senha: string) => boolean;
}

export const SENHA_REGRAS: readonly SenhaRegra[] = [
  // Python `len(plain) >= 10`; aqui conta unidades UTF-16 (caracteres astrais contam 2, caso aceito).
  { id: 'tamanho', label: 'Ao menos 10 caracteres', atende: (s) => s.length >= 10 },
  // Python `c.isdigit()`.
  { id: 'numero', label: 'Ao menos 1 número', atende: (s) => /\p{Nd}/u.test(s) },
  // Python `not c.isalnum()`: espaço e qualquer caractere que não seja letra nem número contam.
  { id: 'simbolo', label: 'Ao menos 1 símbolo', atende: (s) => /[^\p{L}\p{N}]/u.test(s) },
  // Python `c.isupper()`: maiúsculas acentuadas contam.
  { id: 'maiuscula', label: 'Ao menos 1 letra maiúscula', atende: (s) => /\p{Lu}/u.test(s) },
];

/** Regras da política que a senha atende. */
export function regrasSenhaAtendidas(senha: string): Set<SenhaRegraId> {
  return new Set(SENHA_REGRAS.filter((r) => r.atende(senha)).map((r) => r.id));
}

export const SENHA_POLITICA_ERRO = 'Senha não atende à política de senha.';

/** Validação do campo Senha: vazio fica para o `required`. */
export function validarSenhaPolitica(senha: string): true | string {
  if (!senha) return true;
  return regrasSenhaAtendidas(senha).size === SENHA_REGRAS.length ? true : SENHA_POLITICA_ERRO;
}
