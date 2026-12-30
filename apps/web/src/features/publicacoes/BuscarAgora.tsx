import React, { useEffect, useId, useReducer } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { apiErrorMessage, apiFetch } from '../../lib/api';
import { formatMomento } from '../../lib/format';
import { Button } from '../../ui/Button';
import { useToast } from '../../ui/Toast';
import { buscaStatusKey, type BuscaStatus } from './buscaStatus';

/** Milissegundos até `iso`; 0 se já passou ou não há. */
const faltam = (iso: string | null | undefined) => (iso ? Math.max(0, Date.parse(iso) - Date.now()) : 0);

/** Pede uma busca das OABs de quem consulta; só para o advogado. Fica desabilitado enquanto a API recusaria o pedido, e diz até quando. */
export const BuscarAgora: React.FC<{ busca: BuscaStatus }> = ({ busca }) => {
  const queryClient = useQueryClient();
  const toast = useToast();
  const avisoId = useId();
  const [, atualiza] = useReducer((n: number) => n + 1, 0);
  const livreEm = busca.buscar_agora_em;

  useEffect(() => {
    const espera = faltam(livreEm);
    if (!espera) return undefined;
    const timer = setTimeout(atualiza, espera + 100);
    return () => clearTimeout(timer);
  }, [livreEm]);

  const { mutate, isPending } = useMutation({
    mutationFn: () => apiFetch('/publicacoes/busca', { method: 'POST' }),
    onError: (err) => toast.error(apiErrorMessage(err, 'Erro ao pedir a busca de publicações.')),
    // Também depois de uma recusa: o pedido pode ter sido feito antes, em outra aba ou outro Escritório.
    onSettled: () => queryClient.invalidateQueries({ queryKey: buscaStatusKey }),
  });

  const esperando = faltam(livreEm) > 0;
  const semBusca = busca.estado === 'sem_oab' || busca.estado === 'desligada';
  const mostraEspera = esperando && !semBusca;
  return (
    <div className="flex flex-wrap items-center gap-2">
      {mostraEspera && (
        <span id={avisoId} className="text-sm text-muted">Disponível de novo {formatMomento(livreEm)}.</span>
      )}
      <Button
        type="button"
        variant="outline"
        disabled={semBusca || esperando || isPending}
        aria-describedby={mostraEspera ? avisoId : undefined}
        onClick={() => mutate()}
      >
        Buscar agora
      </Button>
    </div>
  );
};
