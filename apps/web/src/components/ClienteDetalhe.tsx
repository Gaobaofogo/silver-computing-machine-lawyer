import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { apiFetch, ApiError } from '../lib/api';
import type { Cliente, ClienteResponse } from '../types/api';
import { Card } from './ui';

export const ClienteDetalhe: React.FC<{ id: string }> = ({ id }) => {
  const { data: cliente, error } = useQuery({
    queryKey: ['cliente', id],
    queryFn: async () => (await apiFetch<ClienteResponse>(`/clientes/${encodeURIComponent(id)}`)).cliente,
  });
  const erro = error ? (error instanceof ApiError ? `Erro na API (${error.status}).` : 'Cliente não encontrado.') : null;

  if (erro) return <p role="alert" className="p-6 text-error">{erro}</p>;
  if (!cliente) return <p className="p-6">Carregando cliente…</p>;
  return (
    <section className="p-6 space-y-4" aria-label="Detalhe do Cliente">
      <Card>
        <div className="space-y-3">
          <h1 className="text-2xl font-semibold text-primary">{cliente.nome_completo}</h1>
          <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
            <div>
              <dt className="text-secondary font-medium">CPF</dt>
              <dd data-testid="cpf" className="text-primary">{cliente.cpf}</dd>
            </div>
            <div>
              <dt className="text-secondary font-medium">Estado Civil</dt>
              <dd className="text-primary">{cliente.estado_civil}</dd>
            </div>
            {cliente.telefone && (
              <div>
                <dt className="text-secondary font-medium">Telefone</dt>
                <dd className="text-primary">{cliente.telefone}</dd>
              </div>
            )}
            {cliente.email && (
              <div>
                <dt className="text-secondary font-medium">Email</dt>
                <dd className="text-primary">{cliente.email}</dd>
              </div>
            )}
            <div className="sm:col-span-2">
              <dt className="text-secondary font-medium">Endereço</dt>
              <dd className="text-primary">
                <address className="not-italic text-sm">
                  {cliente.endereco.logradouro}, {cliente.endereco.numero} — {cliente.endereco.bairro}, {cliente.endereco.cidade}/{cliente.endereco.uf} — CEP {cliente.endereco.cep}
                </address>
              </dd>
            </div>
          </dl>
        </div>
      </Card>
    </section>
  );
};