import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { apiFetch } from '../../lib/api';
import { Card, Skeleton, EmptyState } from '../../ui';
import { useCurrentOffice, useOfficeLink } from '../../contexts/OfficeContext';

/** Cards de resumo: cada um lê só o `total` da listagem (limit=0). */
const SUMMARY_CARDS = [
  { endpoint: '/processos', label: 'Total de Processos' },
  { endpoint: '/clientes', label: 'Clientes' },
  { endpoint: '/reclamados', label: 'Reclamados' },
  { endpoint: '/movimentos', label: 'Movimentações' },
] as const;

const RECENT_LIMIT = 5;

interface ProcessoRecente {
  processo_id: string;
  numero_processo?: string | null;
  data_autua?: string | null;
}

const fetchTotal = async (endpoint: string): Promise<number> =>
  (await apiFetch<{ total: number }>(`${endpoint}?limit=0`)).total ?? 0;

export const Dashboard: React.FC = () => {
  const { currentOffice } = useCurrentOffice();
  const officeLink = useOfficeLink();

  const { data, isLoading } = useQuery({
    queryKey: ['dashboard', currentOffice?.escritorio_id],
    queryFn: async () => {
      const [totals, recentRes] = await Promise.all([
        Promise.all(SUMMARY_CARDS.map((c) => fetchTotal(c.endpoint))),
        // /processos já vem do mais recente para o mais antigo.
        apiFetch<{ processos: ProcessoRecente[] }>(`/processos?limit=${RECENT_LIMIT}`),
      ]);
      return { totals, recent: recentRes.processos ?? [] };
    },
    staleTime: 300000, // 5 min
  });

  if (isLoading) {
    return (
      <div className="p-6 space-y-6">
        <Skeleton />
        <Skeleton className="w-2/3 h-12" />
        <Skeleton className="w-1/2 h-12" />
      </div>
    );
  }

  const totals = data?.totals ?? SUMMARY_CARDS.map(() => 0);
  const recent = data?.recent ?? [];

  if (totals.every((t) => t === 0) && recent.length === 0) {
    return <EmptyState title="Nenhum dado" description="Ainda não há registros neste escritório." />;
  }

  return (
    <div className="p-6 max-w-6xl mx-auto">
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
        {SUMMARY_CARDS.map((c, i) => (
          <Card key={c.endpoint} className="p-4">
            <div data-testid="summary-card" className="flex items-center justify-between">
              <div className="text-xl font-semibold text-primary">{c.label}</div>
              <div className="text-3xl font-bold text-primary">{totals[i]}</div>
            </div>
          </Card>
        ))}
      </div>

      {recent.length > 0 && (
        <section className="mt-8">
          <h2 className="text-2xl font-bold text-primary mb-4">Processos Recentes</h2>
          <ul className="space-y-3">
            {recent.map((p) => (
              <li key={p.processo_id} className="border-b border-border hover:bg-surface/5 py-3 transition-colors">
                <div className="flex items-center justify-between">
                  <div className="flex-1">
                    <p className="text-sm text-muted">{p.numero_processo}</p>
                    <p className="text-sm text-muted">{p.data_autua || '—'}</p>
                  </div>
                  <Link to={officeLink(`/processos/${p.processo_id}`)} className="text-primary hover:underline">
                    Ver detalhes
                  </Link>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
};

export default Dashboard;
