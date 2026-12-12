import {
  formatCep,
  formatCnj,
  formatCnpj,
  formatCpf,
  formatCpt,
  formatPisPasep,
  formatRg,
  formatSerie,
  formatTelefone,
} from '../lib/masks';
import {
  validarCep,
  validarCnj,
  validarCnpj,
  validarCpf,
  validarCpt,
  validarEmail,
  validarPisPasep,
  validarRg,
  validarSerie,
  validarTelefone,
} from '../lib/validators';

/**
 * Máscara é dado (ADR-0010, emenda): como exibir o que foi digitado e como validar o valor.
 * O valor guardado no formulário é o formatado (contrato do backend).
 */
export interface Mask {
  /** Valor digitado (cru ou parcialmente formatado) → valor exibido e guardado. */
  format: (raw: string) => string;
  /** Valor formatado → `true` ou a mensagem de erro. Só é chamado para valores não vazios. */
  validate: (value: string) => true | string;
  placeholder: string;
  inputMode: 'text' | 'numeric' | 'tel' | 'email';
}

const digits = (value: string) => value.replace(/\D/g, '');

/** Ignora dígitos além do máximo, para que o formato nunca ultrapasse o tamanho do documento. */
const capDigits = (max: number, format: (raw: string) => string) => (raw: string) =>
  format(digits(raw).slice(0, max));

const check = (isValid: (value: string) => boolean, message: string) => (value: string) =>
  isValid(value) || message;

export const masks = {
  cpf: {
    format: capDigits(11, formatCpf),
    validate: check((v) => validarCpf(v).valid, 'CPF inválido.'),
    placeholder: '000.000.000-00',
    inputMode: 'numeric',
  },
  cnpj: {
    format: capDigits(14, formatCnpj),
    validate: check((v) => validarCnpj(v).valid, 'CNPJ inválido.'),
    placeholder: '00.000.000/0000-00',
    inputMode: 'numeric',
  },
  cep: {
    format: capDigits(8, formatCep),
    validate: check((v) => validarCep(v).valid, 'CEP inválido.'),
    placeholder: '00000-000',
    inputMode: 'numeric',
  },
  telefone: {
    format: formatTelefone,
    validate: check((v) => validarTelefone(v).valid, 'Telefone inválido.'),
    placeholder: '(00) 00000-0000',
    inputMode: 'tel',
  },
  email: {
    format: (raw) => raw.trim(),
    validate: check((v) => validarEmail(v).valid, 'E-mail inválido.'),
    placeholder: 'nome@exemplo.com',
    inputMode: 'email',
  },
  rg: {
    format: formatRg,
    validate: check((v) => validarRg(v).valid, 'RG inválido.'),
    placeholder: '000.000.000-0',
    inputMode: 'text',
  },
  pisPasep: {
    format: formatPisPasep,
    validate: check((v) => validarPisPasep(v).valid, 'PIS/PASEP inválido.'),
    placeholder: '000.00000.00-0',
    inputMode: 'numeric',
  },
  ctps: {
    format: formatCpt,
    validate: check((v) => validarCpt(v).valid, 'CTPS inválida.'),
    placeholder: '00.000.000-0',
    inputMode: 'numeric',
  },
  serie: {
    format: formatSerie,
    validate: check((v) => validarSerie(v).valid, 'Série inválida.'),
    placeholder: '0000',
    inputMode: 'numeric',
  },
  cnj: {
    format: formatCnj,
    validate: (v) => {
      const { valid, formatOk } = validarCnj(v);
      if (valid) return true;
      return formatOk
        ? 'Número do processo inválido: dígito verificador não confere.'
        : 'Número do processo deve seguir o padrão CNJ (NNNNNNN-DD.AAAA.J.TR.OOOO).';
    },
    placeholder: '0000000-00.0000.0.00.0000',
    inputMode: 'numeric',
  },
} satisfies Record<string, Mask>;
