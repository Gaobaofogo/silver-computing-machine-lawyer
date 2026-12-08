import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { apiFetch, ApiError } from '../lib/api';
import type { Reclamado, ReclamadoResponse } from '../types/api';
import { Card } from './ui';

export const ReclamadoDetalhe: React.FC<{ id: string }> = ({ id }) => {
  const { data: reclamado, error } = useQuery({
    queryKey: ['reclamado', id],
    queryFn: async () => (await apiFetch<ReclamadoResponse>(`/reclamados/${encodeURIComponent(id)}`)).reclamado,
  });
  const erro = error ? (error instanceof ApiError ? `Erro na API (${error.status}).` : 'Reclamado não encontrado.') : null;

  if (erro) return <p role="alert" className="p-6 text-error">{erro}</p>;
  if (!reclamado) return <p className="p-6">Carregando reclamado…</p>;
  const doc = reclamado.tipo === 'pf' ? reclamado.cpf : reclamado.cnpj;
  return (
    <section className="p-6 space-y-4" aria-label="Detalhe do Reclamado">
      <Card>
        <div className="space-y-3">
          <h1 className="text-2xl font-semibold text-primary">{reclamado.tipo === 'pf' ? 'Reclamado (PF)' : (reclamado.razao ?? 'Reclamado (PJ)')}</h1>
          <dl className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm">
            <div>
              <dt className="text-secondary font-medium">Tipo</dt>
              <dd className="text-primary">{reclamado.tipo?.toUpperCase()}</dd>
            </div>
            <div>
              <dt className="text-secondary font-medium">{reclamado.tipo === 'pf' ? 'CPF' : 'CNPJ'}</dt>
              <dd className="text-primary"><span data-testid="doc">{doc}</span></dd>
            </div>
            {reclamado.tipo === 'pj' && reclamado.razao && <div><dt className="text-secondary font-medium">Razão Social</dt><dd className="text-primary">{reclamado.razao}</dd></div>}
            {reclamado.estado_civil && <div><dt className="text-secondary font-medium">Estado Civil</dt><dd className="text-primary">{reclamado.estado_civil}</dd></div>}
            {reclamado.telefone && <div><dt className="text-secondary font-medium">Telefone</dt><dd className="text-primary">{reclamado.telefone}</dd></div>}
            {reclamado.email && <div><dt className="text-secondary font-medium">Email</dt><dd className="text-primary">{reclamado.email}</dd></div>}
            <div className="sm:col-span-2">
              <dt className="text-secondary font-medium">Endereço</dt>
              <dd className="text-primary">
                <address className="not-italic text-sm">
                  {reclamado.endereco.logradouro}, {reclamado.endereco.numero} — {reclamado.endereco.bairro}, {reclamado.endereco.cidade}/{reclamado.endereco.uf} — CEP {reclamado.endereco.cep}
                </address>
              </dd>
            </div>
          </dl>
        </div>
      </Card>
    </section>
  );
};