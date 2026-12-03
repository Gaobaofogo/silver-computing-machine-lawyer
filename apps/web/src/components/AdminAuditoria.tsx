import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { apiFetch } from '../lib/api';
import type { LogsResponse } from '../types/api';

export const AdminAuditoria: React.FC = () => {
  const [filtro, setFiltro] = useState('');
  const { data, isLoading, error } = useQuery({
    queryKey: ['auditoria'],
    queryFn: () => apiFetch<LogsResponse>('/admin/logs_acesso'),
  });
  const logs = (data?.logs ?? []).filter((l) => {
    const q = filtro.trim().toLowerCase();
    if (!q) return true;
    return l.op.toLowerCase().includes(q) || l.path.toLowerCase().includes(q);
  });
  return (
    <section className="p-6 space-y-4">
      <h1 className="text-2xl font-bold text-blue-900">Auditoria LGPD</h1>
      <label className="block text-sm">Buscar (op ou path)
        <input aria-label="Buscar" value={filtro} onChange={(e) => setFiltro(e.target.value)}
               className="ml-2 rounded-md border border-border px-2 py-1 text-sm focus:ring-2 focus:ring-primary" placeholder="GET, /clientes…" />
      </label>
      {isLoading && <p>Carregando…</p>}
      {error && <p role="alert">Erro ao carregar logs.</p>}
      <table className="min-w-full text-sm border">
        <thead><tr>{['ts','ip','user_id','role','escritorio_id','op','path','status_code'].map(h => <th key={h} className="border px-2 py-1 text-left">{h}</th>)}</tr></thead>
        <tbody>
          {logs.map((l, i) => (
            <tr key={i}>{[l.ts, l.ip, l.user_id, l.role, l.escritorio_id, l.op, l.path, String(l.status_code)].map((v, j) => <td key={j} className="border px-2 py-1">{v}</td>)}</tr>
          ))}
        </tbody>
      </table>
    </section>
  );
};
