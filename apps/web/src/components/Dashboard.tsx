import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { apiFetch } from '../lib/api';
import { Processo, Movimento } from '../types/api';
import { Card, Skeleton, EmptyState } from './ui';
import { useCurrentOffice } from '../contexts/OfficeContext';
import { Link } from 'react-router-dom';
import { LineChart, Line, XAxis, YAxis, ResponsiveContainer, Tooltip, CartesianGrid } from 'recharts';

export const Dashboard: React.FC = () => {
  const { currentOffice } = useCurrentOffice();

  // Fetch all data for the dashboard
  const { data: countsData, isLoading: loadingCounts } = useQuery({
    queryKey: ['dashboard-counts', currentOffice?.id],
    queryFn: async () => {
      // Fetch all lists; backend tenant-isolates automatically via office cookie
      const [processosRes, clientesRes, reclamadosRes, movimentosRes] = await Promise.all([
        apiFetch<{ processos: Processo[] }>('/processos'),
        apiFetch<{ clientes: any[] }>('/clientes'),
        apiFetch<{ reclamados: any[] }>('/reclamados'),
        apiFetch<{ movimentos: Movimento[] }>('/movimentos')
      ]);

      const processos = processosRes.processos ?? [];
      const totalProcessos = processos.length;
      const totalClientes = (clientesRes.clientes ?? []).length;
      const totalReclamados = (reclamadosRes.reclamados ?? []).length;
      const totalMovimentos = (movimentosRes.movimentos ?? []).length;

      // Count processes by area
      const areas: Record<string, number> = {};
      processos.forEach((p: Processo) => {
        const area = p.id_area || 'Não informada';
        areas[area] = (areas[area] || 0) + 1;
      });
      const byArea = Object.entries(areas).map(([area, count]) => ({ area, count }));

      // Recent processes (most recent first, limited to 10)
      const recent = processos
        .sort((a: Processo, b: Processo) => (b.data_autua ?? '').localeCompare(a.data_autua ?? ''))
        .slice(0, 10);

      return {
        totalProcessos,
        totalClientes,
        totalReclamados,
        totalMovimentos,
        byArea,
        recent
      };
    },
    staleTime: 300000, // 5 min
  });

  if (loadingCounts) {
    return (
      <div className="p-6">
        <div className="space-y-6">
          <div className="flex justify-center">
            <Skeleton />
          </div>
          <div className="flex justify-center">
            <Skeleton className="w-2/3 h-12" />
          </div>
          <div className="flex justify-center">
            <Skeleton className="w-1/2 h-12" />
          </div>
        </div>
      </div>
    );
  };

  const countsDataResolved = countsData ?? {
    totalProcessos: 0,
    totalClientes: 0,
    totalReclamados: 0,
    totalMovimentos: 0,
    byArea: [],
    recent: [],
  };

  const {
    totalProcessos,
    totalClientes,
    totalReclamados,
    totalMovimentos,
    byArea,
    recent,
  } = countsDataResolved;

  const hasData =
    totalProcessos > 0 ||
    totalClientes > 0 ||
    totalReclamados > 0 ||
    totalMovimentos > 0 ||
    byArea.some((a: Record<string, number>) => a.count > 0) ||
    recent.length > 0;

  if (!hasData) {
    return (
      <EmptyState
        title="Nenhum dado"
        description="Não há processos para exibir gráfico."
        actionLabel="Carregar"
        onAction={() => {}}
      />
    );
  }

  return (
    <div className="p-6 max-w-6xl mx-auto">
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
        {/* Summary cards */}
        <Card className="p-4">
          <div className="flex items-center justify-between">
            <div className="text-xl font-semibold text-primary">Total de Processos</div>
            <div className="text-3xl font-bold text-primary">{totalProcessos}</div>
          </div>
        </Card>

        <Card className="p-4">
          <div className="flex items-center justify-between">
            <div className="text-xl font-semibold text-primary">Clientes</div>
            <div className="text-3xl font-bold text-primary">{totalClientes}</div>
          </div>
        </Card>

        <Card className="p-4">
          <div className="flex items-center justify-between">
            <div className="text-xl font-semibold text-primary">Reclamados</div>
            <div className="text-3xl font-bold text-primary">{totalReclamados}</div>
          </div>
        </Card>

        <Card className="p-4">
          <div className="flex items-center justify-between">
            <div className="text-xl font-semibold text-primary">Movimentações</div>
            <div className="text-3xl font-bold text-primary">{totalMovimentos}</div>
          </div>
        </Card>
      </div>

      <section className="mt-8 grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {/* Recent processes list */}
        <div>
          <h2 className="text-2xl font-bold text-primary mb-4">Processos Recentes</h2>
          {recent.length > 0 ? (
            <ul className="space-y-3">
              {recent.map((p: Processo) => (
                <li key={p.id} className="border-b border-border hover:bg-surface/5 py-3 transition-colors">
                  <div className="flex items-center justify-between">
                    <div className="flex-1">
                      <p className="text-sm text-muted">{p.numero_processo}</p>
                      <p className="text-sm text-muted">{p.data_autua || '—'}</p>
                    </div>
                    <Link to={`/processos/${p.id}`} className="text-primary hover:underline">
                      Ver detalhes
                    </Link>
                  </div>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      </section>
    </div>
  );
};

export default Dashboard;
