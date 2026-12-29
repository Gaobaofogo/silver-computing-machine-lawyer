/**
 * useUsers — hook que lista usuários via GET /users.
 *
 * Usado pelo formulário do Escritório para escolher o responsável.
 */
import { useQuery } from '@tanstack/react-query';
import { apiFetch } from '../../lib/api';

export interface Oab { numero: string; uf: string }

export interface UserOut {
  user_id: string;
  login: string;
  nome: string;
  role: 'admin' | 'advogado' | 'assistente';
  ativo: boolean;
  oab_numero?: string | null;
  oab_uf?: string | null;
  /** As de outros estados, usadas só na busca de publicações. */
  oabs_suplementares?: Oab[];
}

interface UsersResponse {
  users: UserOut[];
}

export const useUsers = () => {
  return useQuery<UsersResponse>({
    queryKey: ['users'],
    queryFn: () => apiFetch<UsersResponse>('/users'),
    retry: false,
  });
};

export default useUsers;