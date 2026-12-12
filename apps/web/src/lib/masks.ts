export function formatCpf(value: string): string {
  const digits = value.replace(/\D/g, '');
  if (digits.length < 11) {
    if (digits.length <= 3) return digits;
    if (digits.length <= 6) return `${digits.slice(0, 3)}.${digits.slice(3)}`;
    return `${digits.slice(0, 3)}.${digits.slice(3, 6)}.${digits.slice(6)}`;
  }
  return `${digits.slice(0, 3)}.${digits.slice(3, 6)}.${digits.slice(6, 9)}-${digits.slice(9)}`;
}

export function formatCnpj(value: string): string {
  const digits = value.replace(/\D/g, '');
  if (digits.length < 14) {
    if (digits.length <= 2) return digits;
    if (digits.length <= 5) return `${digits.slice(0, 2)}.${digits.slice(2)}`;
    if (digits.length <= 8) return `${digits.slice(0, 2)}.${digits.slice(2, 5)}.${digits.slice(5)}`;
    if (digits.length <= 12) return `${digits.slice(0, 2)}.${digits.slice(2, 5)}.${digits.slice(5, 8)}/${digits.slice(8)}`;
    return `${digits.slice(0, 2)}.${digits.slice(2, 5)}.${digits.slice(5, 8)}/${digits.slice(8, 12)}-${digits.slice(12)}`;
  }
  return `${digits.slice(0, 2)}.${digits.slice(2, 5)}.${digits.slice(5, 8)}/${digits.slice(8, 12)}-${digits.slice(12)}`;
}

export function formatTelefone(value: string): string {
  const digits = value.replace(/\D/g, '');
  // Limita a 11 dígitos (máx para números brasileiros)
  if (digits.length > 11) {
    return formatTelefone(digits.slice(0, 11));
  }
  if (digits.length < 8) return digits;
  if (digits.length === 10) return `(${digits.slice(0, 2)}) ${digits.slice(2, 6)}-${digits.slice(6)}`;
  if (digits.length === 11) return `(${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7)}`;
  if (digits.length <= 9) return digits;
  return digits;
}

export function formatCep(value: string): string {
  const digits = value.replace(/\D/g, '');
  // Aplica máscara apenas a partir do 6º dígito (5+1 hífen+3)
  if (digits.length <= 5) return digits;
  if (digits.length >= 8) {
    return `${digits.slice(0, 5)}-${digits.slice(5, 8)}`;
  }
  // Entre 6 e 7 dígitos: hífen + o restante
  return `${digits.slice(0, 5)}-${digits.slice(5)}`;
}

export function formatPisPasep(value: string): string {
  const digits = value.replace(/\D/g, '');
  // Limita a 11 dígitos
  if (digits.length > 11) {
    return formatPisPasep(digits.slice(0, 11));
  }
  if (digits.length < 11) {
    if (digits.length <= 3) return digits;
    if (digits.length <= 8) return `${digits.slice(0, 3)}.${digits.slice(3)}`;
    if (digits.length <= 10) return `${digits.slice(0, 3)}.${digits.slice(3, 8)}.${digits.slice(8)}`;
    return `${digits.slice(0, 3)}.${digits.slice(3, 8)}.${digits.slice(8, 10)}-${digits.slice(10)}`;
  }
  const first = digits.slice(0, 3);
  const second = digits.slice(3, 8);
  const third = digits.slice(8, 10);
  const fourth = digits.slice(10);
  if (second.length === 5 && third.length === 2 && fourth.length === 1) {
    return `${first}.${second}.${third}-${fourth}`;
  }
  return `${first}.${second}.${third}-${fourth}`;
}

export function formatRg(value: string): string {
  const digits = value.replace(/[^a-zA-Z0-9]/g, '');
  // Máximo permitido: 10 dígitos
  if (digits.length > 10) {
    return formatRg(digits.slice(0, 10));
  }
  // 10 dígitos: XXX.XXX.XXX-X
  if (digits.length === 10) {
    return `${digits.slice(0, 3)}.${digits.slice(3, 6)}.${digits.slice(6, 9)}-${digits.slice(9)}`;
  }
  // 9 dígitos: XXX.XXX.XXX (sem hífen)
  if (digits.length === 9) {
    return `${digits.slice(0, 3)}.${digits.slice(3, 6)}.${digits.slice(6, 9)}`;
  }
  // Menos dígitos: retorna sem máscara
  if (digits.length > 0) return digits;
  return '';
}

export function formatCpt(value: string): string {
  const digits = value.replace(/\D/g, '');
  // Limita a 12 dígitos (CTPS)
  if (digits.length > 12) {
    return formatCpt(digits.slice(0, 12));
  }
  // Aplicar máscara 12.345.678-9
  if (digits.length === 12) {
    return `${digits.slice(0, 2)}.${digits.slice(2, 5)}.${digits.slice(5, 8)}-${digits.slice(8)}`;
  }
  if (digits.length >= 5) {
    if (digits.length <= 2) return digits;
    if (digits.length <= 5) return `${digits.slice(0, 2)}.${digits.slice(2)}`;
    if (digits.length <= 8) return `${digits.slice(0, 2)}.${digits.slice(2, 5)}.${digits.slice(5)}`;
    return `${digits.slice(0, 2)}.${digits.slice(2, 5)}.${digits.slice(5, 8)}-${digits.slice(8)}`;
  }
  if (digits.length > 0) return digits;
  return '';
}

export function formatSerie(value: string): string {
  const digits = value.replace(/\D/g, '');
  // Limita a 8 dígitos
  if (digits.length > 8) {
    return formatSerie(digits.slice(0, 8));
  }
  // Retorna apenas números, sem máscara
  if (digits.length > 0) return digits;
  return '';
}

/** LGPD: CPF mascarado para exibição (`***.***.***-XX`), aceita valor cru ou já mascarado. */
export function maskCpfLgpd(value: string | null | undefined): string {
  const digits = (value ?? '').replace(/\D/g, '');
  return `***.***.***-${digits.length >= 2 ? digits.slice(-2) : '**'}`;
}

/** LGPD: CNPJ mascarado para exibição (`**.***.***\/****-XX`), aceita valor cru ou já mascarado. */
export function maskCnpjLgpd(value: string | null | undefined): string {
  const digits = (value ?? '').replace(/\D/g, '');
  return `**.***.***/****-${digits.length >= 2 ? digits.slice(-2) : '**'}`;
}

/** Máximo de dígitos do valor monetário: 99.999.999,99 (limite do backend). */
const MOEDA_MAX_DIGITS = 10;

/**
 * Máscara monetária (`R$ 10.000,00`): os dígitos digitados preenchem a partir dos centavos.
 * Vazio quando não há dígitos.
 */
export function formatMoeda(value: string): string {
  const digits = value.replace(/\D/g, '').replace(/^0+/, '').slice(0, MOEDA_MAX_DIGITS);
  if (!digits) return '';
  const padded = digits.padStart(3, '0');
  const reais = padded.slice(0, -2).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `R$ ${reais},${padded.slice(-2)}`;
}

/** Converte o valor mascarado (`R$ 10.000,00`) no decimal simples que a API espera (`10000.00`). */
export function parseMoeda(value: string): string {
  const masked = formatMoeda(value);
  if (!masked) return '';
  return masked.replace(/[^\d,]/g, '').replace(',', '.');
}

/** Blocos do número único CNJ (Res. 65/2008): NNNNNNN-DD.AAAA.J.TR.OOOO, com o separador que precede cada um. */
const CNJ_BLOCOS: Array<[separador: string, tamanho: number]> = [['', 7], ['-', 2], ['.', 4], ['.', 1], ['.', 2], ['.', 4]];

/** Formata o número do processo no padrão CNJ; cada separador só aparece quando há dígito depois dele. */
export function formatCnj(value: string): string {
  let digits = value.replace(/\D/g, '').slice(0, 20);
  let out = '';
  for (const [separador, tamanho] of CNJ_BLOCOS) {
    if (!digits) break;
    out += separador + digits.slice(0, tamanho);
    digits = digits.slice(tamanho);
  }
  return out;
}
