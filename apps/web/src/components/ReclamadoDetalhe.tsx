import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { apiFetch, ApiError } from '../lib/api';
import type { Reclamado, ReclamadoResponse } from '../types/api';

export const ReclamadoDetalhe: React.FC<{ id: string }> = ({ id }) => {
  const { data: reclamado, error } = useQuery({
    queryKey: ['reclamado', id],
    queryFn: async () => (await apiFetch<ReclamadoResponse>(`/reclamados/${encodeURIComponent(id)}`)).reclamado,
  });
  const erro = error ? (error instanceof ApiError ? `Erro na API (${error.status}).` : 'Reclamado não encontrado.') : null;

  if (erro) return <p role="alert" className="p-6 text-red-600">{erro}</p>;
  if (!reclamado) return <p className="p-6">Carregando reclamado…</p>;
  const doc = reclamado.tipo === 'pf' ? reclamado.cpf : reclamado.cnpj;
  return (
    <section className="p-6 space-y-2" aria-label="Detalhe do Reclamado">
      <h1 className="text-2xl font-bold text-blue-900">{reclamado.tipo === 'pf' ? 'Reclamado (PF)' : (reclamado.razao ?? 'Reclamado (PJ)')}</h1>
      <p>Tipo: {reclamado.tipo?.toUpperCase()}</p>
      <p>{reclamado.tipo === 'pf' ? 'CPF' : 'CNPJ'}: <span data-testid="doc">{doc}</span></p>
      {reclamado.tipo === 'pj' && reclamado.razao && <p>Razão Social: {reclamado.razao}</p>}
      {reclamado.estado_civil && <p>Estado Civil: {reclamado.estado_civil}</p>}
      {reclamado.telefone && <p>Telefone: {reclamado.telefone}</p>}
      {reclamado.email && <p>Email: {reclamado.email}</p>}
      <address className="not-italic text-sm text-slate-700">
        {reclamado.endereco.logradouro}, {reclamado.endereco.numero} — {reclamado.endereco.bairro}, {reclamado.endereco.cidade}/{reclamado.endereco.uf} — CEP {reclamado.endereco.cep}
      </address>
    </section>
  );
};
