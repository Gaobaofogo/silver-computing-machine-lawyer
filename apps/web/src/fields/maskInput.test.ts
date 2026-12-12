import { maskInput } from './maskInput';
import { formatCnj, formatCpf } from '../lib/masks';

const cpf = (raw: string) => formatCpf(raw.replace(/\D/g, '').slice(0, 11));
const cnj = formatCnj;

describe('maskInput', () => {
  test('digitando no fim, o cursor vai para o fim do valor formatado', () => {
    expect(maskInput(cpf, '1234', 4, '123', 'insertText')).toEqual({ value: '123.4', caret: 5 });
  });

  test('apagar um dígito no meio mantém o cursor no lugar', () => {
    // '123.4|56.789-09' → Backspace apaga o 4
    expect(maskInput(cpf, '123.56.789-09', 4, '123.456.789-09', 'deleteContentBackward'))
      .toEqual({ value: '123.567.8909', caret: 3 });
  });

  test('apagar o primeiro dígito deixa o cursor no começo', () => {
    expect(maskInput(cpf, '23.456.789-09', 0, '123.456.789-09', 'deleteContentBackward'))
      .toEqual({ value: '234.567.8909', caret: 0 });
  });

  test('inserir no meio deixa o cursor logo depois do caractere inserido', () => {
    // '123|.456' + '9'
    expect(maskInput(cpf, '1239.456', 4, '123.456', 'insertText')).toEqual({ value: '123.945.6', caret: 5 });
    // número CNJ: inserir no começo
    expect(maskInput(cnj, '10003741-14.2019', 1, '0003741-14.2019', 'insertText'))
      .toEqual({ value: '1000374-11.4201.9', caret: 1 });
  });

  test('caractere recusado pela máscara não move o cursor', () => {
    expect(maskInput(cpf, '123.4x56', 6, '123.456', 'insertText', /\d/)).toEqual({ value: '123.456', caret: 5 });
  });

  test('Backspace logo depois de um separador apaga o dígito antes dele', () => {
    // '0003741-|14' → Backspace remove o '-'; o 1 antes dele é que sai
    expect(maskInput(cnj, '000374114', 7, '0003741-14', 'deleteContentBackward'))
      .toEqual({ value: '0003741-4', caret: 6 });
  });

  test('Delete logo antes de um separador apaga o dígito depois dele', () => {
    // '0003741|-14' → Delete remove o '-'; o 1 depois dele é que sai
    expect(maskInput(cnj, '000374114', 7, '0003741-14', 'deleteContentForward'))
      .toEqual({ value: '0003741-4', caret: 7 });
  });

  test('valor que a máscara não altera mantém o cursor', () => {
    const asIs = (raw: string) => raw;
    expect(maskInput(asIs, 'a.b@x.com', 2, 'ab@x.com', 'insertText')).toEqual({ value: 'a.b@x.com', caret: 2 });
  });
});
