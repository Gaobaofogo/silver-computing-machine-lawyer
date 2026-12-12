/**
 * Aplica a máscara a uma edição sem perder a posição do cursor.
 *
 * O cursor é ancorado na quantidade de caracteres significativos (letras e dígitos) à sua
 * esquerda: os separadores da máscara (`.`, `-`, `/`…) mudam de lugar ao formatar, os
 * caracteres digitados não. Backspace/Delete sobre um separador apagam o caractere vizinho,
 * senão a máscara recolocaria o separador e o cursor ficaria preso.
 */
const LETRAS_E_DIGITOS = /[\p{L}\p{N}]/u;

export function maskInput(
  format: (raw: string) => string,
  raw: string,
  caret: number,
  previous: string,
  inputType?: string,
  /** Caracteres que contam para o cursor: só dígitos em máscara numérica (uma letra digitada é descartada). */
  significant: RegExp = LETRAS_E_DIGITOS,
): { value: string; caret: number } {
  const isSignificant = (ch: string) => significant.test(ch);
  const countSignificant = (s: string, end: number) => [...s.slice(0, end)].filter(isSignificant).length;
  /** Posição logo depois do n-ésimo caractere significativo (0 → início). */
  const positionAfter = (s: string, n: number): number => {
    if (n <= 0) return 0;
    let seen = 0;
    for (let i = 0; i < s.length; i++) {
      if (isSignificant(s[i]) && ++seen === n) return i + 1;
    }
    return s.length;
  };
  const removeAt = (s: string, i: number) => s.slice(0, i) + s.slice(i + 1);

  const value = format(raw);
  if (value === raw) return { value, caret };
  if (caret >= raw.length) return { value, caret: value.length };

  const removedOnlySeparator = value === previous && raw.length < previous.length;
  if (removedOnlySeparator && inputType === 'deleteContentBackward') {
    let i = caret - 1;
    while (i >= 0 && !isSignificant(raw[i])) i--;
    if (i >= 0) {
      const edited = removeAt(raw, i);
      return { value: format(edited), caret: positionAfter(format(edited), countSignificant(edited, i)) };
    }
  }
  if (removedOnlySeparator && inputType === 'deleteContentForward') {
    let i = caret;
    while (i < raw.length && !isSignificant(raw[i])) i++;
    if (i < raw.length) {
      const edited = removeAt(raw, i);
      const formatted = format(edited);
      return { value: formatted, caret: Math.min(caret, formatted.length) };
    }
  }

  return { value, caret: positionAfter(value, countSignificant(raw, caret)) };
}
