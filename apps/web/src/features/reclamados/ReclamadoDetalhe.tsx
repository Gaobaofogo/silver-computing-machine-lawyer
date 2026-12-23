import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { apiFetch, ApiError } from '../../lib/api';
import type { ReclamadoResponse } from '../../types/api';
import { ActionMenu, DescriptionList, DetailView } from '../../ui';
import { useReclamadoRelatorios } from './reclamadoRelatorios';

export const ReclamadoDetalhe: React.FC<{ id: string }> = ({ id }) => {
  const { data: reclamado, error } = useQuery({
    queryKey: ['reclamado', id],
    queryFn: async () => (await apiFetch<ReclamadoResponse>(`/reclamados/${encodeURIComponent(id)}`)).reclamado,
  });
  const erro = error ? (error instanceof ApiError ? `Erro na API (${error.status}).` : 'Reclamado não encontrado.') : null;
  const pf = reclamado?.tipo === 'pf';
  const e = reclamado?.endereco;
  const relatorios = useReclamadoRelatorios();

  return (
    <DetailView
      label="Detalhe do Reclamado"
      title={pf ? 'Reclamado (PF)' : (reclamado?.razao ?? 'Reclamado (PJ)')}
      isLoading={!reclamado}
      loadingText="Carregando reclamado…"
      error={erro}
    >
      {reclamado && (
        <section aria-label="Ações" className="flex flex-wrap gap-2">
          <ActionMenu trigger="button" label="Gerar documento" {...relatorios.menuFor(id)} />
        </section>
      )}
      {reclamado && e && (
        <DescriptionList
          items={[
            { term: 'Tipo', value: reclamado.tipo?.toUpperCase() },
            { term: pf ? 'CPF' : 'CNPJ', value: pf ? reclamado.cpf : reclamado.cnpj, testId: 'doc' },
            { term: 'Razão Social', value: pf ? null : reclamado.razao },
            {
              term: 'Endereço',
              fullWidth: true,
              value: (
                <address className="not-italic">
                  {e.logradouro}, {e.numero} — {e.bairro}, {e.cidade}/{e.uf} — CEP {e.cep}
                </address>
              ),
            },
          ]}
        />
      )}
    </DetailView>
  );
};
