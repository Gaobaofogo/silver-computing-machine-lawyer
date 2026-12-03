import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { apiFetch, ApiError } from '../lib/api';
import type { Cliente, ClienteResponse } from '../types/api';

export const ClienteDetalhe: React.FC<{ id: string }> = ({ id }) => {
  const { data: cliente, error } = useQuery({
    queryKey: ['cliente', id],
    queryFn: async () => (await apiFetch<ClienteResponse>(`/clientes/${encodeURIComponent(id)}`)).cliente,
  });
  const erro = error ? (error instanceof ApiError ? `Erro na API (${error.status}).` : 'Cliente não encontrado.') : null;

  if (erro) return <p role="alert" className="p-6 text-red-600">{erro}</p>;
  if (!cliente) return <p className="p-6">Carregando cliente…</p>;
  return (
    <section className="p-6 space-y-2" aria-label="Detalhe do Cliente">
      <h1 className="text-2xl font-bold text-blue-900">{cliente.nome_completo}</h1>
      <p>CPF: <span data-testid="cpf">{cliente.cpf}</span></p>
      <p>Estado Civil: {cliente.estado_civil}</p>
      {cliente.telefone && <p>Telefone: {cliente.telefone}</p>}
      {cliente.email && <p>Email: {cliente.email}</p>}
      <address className="not-italic text-sm text-slate-700">
        {cliente.endereco.logradouro}, {cliente.endereco.numero} — {cliente.endereco.bairro}, {cliente.endereco.cidade}/{cliente.endereco.uf} — CEP {cliente.endereco.cep}
      </address>
    </section>
  );
};
