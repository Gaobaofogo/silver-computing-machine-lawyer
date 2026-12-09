import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { apiFetch, ApiError } from '../../lib/api';
import type { ReclamadoResponse } from '../../types/api';
import { DescriptionList, DetailView } from '../../ui';

export const ReclamadoDetalhe: React.FC<{ id: string }> = ({ id }) => {
  const { data: reclamado, error } = useQuery({
    queryKey: ['reclamado', id],
    queryFn: async () => (await apiFetch<ReclamadoResponse>(`/reclamados/${encodeURIComponent(id)}`)).reclamado,
  });
  const erro = error ? (error instanceof ApiError ? `Erro na API (${error.status}).` : 'Reclamado não encontrado.') : null;
  const pf = reclamado?.tipo === 'pf';
  const e = reclamado?.endereco;

  return (
    <DetailView
      label="Detalhe do Reclamado"
      title={pf ? 'Reclamado (PF)' : (reclamado?.razao ?? 'Reclamado (PJ)')}
      isLoading={!reclamado}
      loadingText="Carregando reclamado…"
      error={erro}
    >
      {reclamado && e && (
        <DescriptionList
          items={[
            { term: 'Tipo', value: reclamado.tipo?.toUpperCase() },
            { term: pf ? 'CPF' : 'CNPJ', value: pf ? reclamado.cpf : reclamado.cnpj, testId: 'doc' },
            { term: 'Razão Social', value: pf ? null : reclamado.razao },
            { term: 'Estado Civil', value: reclamado.estado_civil },
            { term: 'Telefone', value: reclamado.telefone },
            { term: 'Email', value: reclamado.email },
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
