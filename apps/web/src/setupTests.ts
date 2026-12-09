import '@testing-library/jest-dom/vitest';

// jsdom não navega: clicar num <a download> (exportação CSV) só imprime
// "Not implemented: navigation". O download é um efeito do navegador, então
// nos testes o clique em links de download não faz nada. Testes que querem
// observar o download ainda podem espionar HTMLAnchorElement.prototype.click.
const nativeAnchorClick = HTMLAnchorElement.prototype.click;
HTMLAnchorElement.prototype.click = function click(this: HTMLAnchorElement) {
  if (this.hasAttribute('download')) return;
  nativeAnchorClick.call(this);
};
