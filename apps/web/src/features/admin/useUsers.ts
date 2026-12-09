/**
 * useUsers — hook que lista usuários via GET /users.
 *
 * Retorna a lista de usuários (UserOut) com user_id (UUID) para permitir
 * resolução login → UUID no formulário de vínculos (Issue 01).
 */
import { useQuery } from '@tanstack/react-query';
import { apiFetch } from '../../lib/api';

export interface UserOut {
  user_id: string;
  login: string;
  nome: string;
  role: 'admin' | 'advogado' | 'assistente';
  ativo: boolean;
  oab_numero?: string | null;
  oab_uf?: string | null;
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