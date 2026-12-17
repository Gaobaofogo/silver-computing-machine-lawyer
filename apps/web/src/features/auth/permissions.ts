import type { AuthUser } from './useAuth';

/** Quem pode cadastrar Cliente ou Reclamado: papel global admin ou advogado, como na API. */
export const canAddRecord = (user: AuthUser | null): boolean =>
  user?.role === 'admin' || user?.role === 'advogado';
