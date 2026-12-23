import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { apiFetch, ApiError } from '../../lib/api';
import type { ClienteResponse } from '../../types/api';
import { DescriptionList, DetailView } from '../../ui';
import { ActionMenu } from '../../ui/ActionMenu';
import { useClienteDocumentos } from './clienteDocumentos';

export const ClienteDetalhe: React.FC<{ id: string }> = ({ id }) => {
  const { data: cliente, error } = useQuery({
    queryKey: ['cliente', id],
    queryFn: async () => (await apiFetch<ClienteResponse>(`/clientes/${encodeURIComponent(id)}`)).cliente,
  });
  const erro = error ? (error instanceof ApiError ? `Erro na API (${error.status}).` : 'Cliente não encontrado.') : null;
  const e = cliente?.endereco;
  const documentos = useClienteDocumentos();

  return (
    <DetailView
      label="Detalhe do Cliente"
      title={cliente?.nome_completo}
      isLoading={!cliente}
      loadingText="Carregando cliente…"
      error={erro}
    >
      {cliente && (
        <section aria-label="Ações" className="flex flex-wrap gap-2">
          <ActionMenu
            trigger="button"
            label="Gerar documento"
            {...documentos.menuFor({ id, nome: cliente.nome_completo })}
          />
        </section>
      )}
      {documentos.dialogs}
      {cliente && e && (
        <DescriptionList
          items={[
            { term: 'CPF', value: cliente.cpf, testId: 'cpf' },
            { term: 'Estado Civil', value: cliente.estado_civil },
            { term: 'Telefone', value: cliente.telefone },
            { term: 'Email', value: cliente.email },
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
