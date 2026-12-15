import type { Office } from '../contexts/OfficeContext';

/**
 * URL do logo do Escritório para `<img src>`: o `logo_url` da API (caminho da API, nunca uma
 * URL do storage; ADR-0013) com `?v=<updated_at>`, que muda a cada envio/remoção e força o
 * navegador a buscar a imagem nova. Sem Escritório ou sem logo → `null`.
 */
export const escritorioLogoSrc = (
  office: Pick<Office, 'logo_url' | 'updated_at'> | null | undefined,
): string | null => {
  if (!office?.logo_url) return null;
  return `${office.logo_url}${office.updated_at ? `?v=${encodeURIComponent(office.updated_at)}` : ''}`;
};
