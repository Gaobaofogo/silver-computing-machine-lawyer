import { fireEvent } from '@testing-library/react';

/**
 * Abre um `ActionMenu` como um clique de mouse. O Radix abre no `pointerdown`
 * (botão principal), e o jsdom não tem `PointerEvent`: um MouseEvent com esse
 * tipo chega ao React com `button` e `ctrlKey`. Só para testes.
 */
export const openActionMenu = (trigger: HTMLElement): void => {
  fireEvent(trigger, new MouseEvent('pointerdown', { bubbles: true, cancelable: true, button: 0, ctrlKey: false }));
  fireEvent.click(trigger);
};
