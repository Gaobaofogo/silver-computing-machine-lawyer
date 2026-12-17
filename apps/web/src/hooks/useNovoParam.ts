import { useSearchParams } from 'react-router-dom';
import { NOVO_PARAM } from '../lib/addressParams';

/**
 * Estado do diálogo "Novo …" de uma lista, guardado no endereço (`?novo=1`) para
 * que um link possa abri-lo. Abrir e fechar troca a entrada atual do histórico e
 * mantém o resto da query string (filtros e página).
 */
export function useNovoParam(): [open: boolean, setOpen: (open: boolean) => void] {
  const [searchParams, setSearchParams] = useSearchParams();
  const setOpen = (open: boolean) =>
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      if (open) next.set(NOVO_PARAM, '1');
      else next.delete(NOVO_PARAM);
      return next;
    }, { replace: true });
  return [searchParams.get(NOVO_PARAM) === '1', setOpen];
}
