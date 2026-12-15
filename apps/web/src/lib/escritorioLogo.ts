/**
 * URL do logo do Escritório para `<img src>`: o `logo_url` da API (caminho da API, nunca uma
 * URL do storage; ADR-0013) com `?v=<updated_at>`, que muda a cada envio/remoção e força o
 * navegador a buscar a imagem nova. Sem logo → `null`.
 */
export const escritorioLogoSrc = (
  logoUrl: string | null | undefined,
  updatedAt: string | null | undefined,
): string | null =>
  logoUrl ? `${logoUrl}${updatedAt ? `?v=${encodeURIComponent(updatedAt)}` : ''}` : null;
