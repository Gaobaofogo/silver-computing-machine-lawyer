import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { apiFetch } from '../lib/api';
import { SearchInput } from './ui/SearchInput';
import { FilterChip } from './ui/FilterChip';
import { ListToolbar } from './ui/ListToolbar';
import { Skeleton } from './ui/Skeleton';
import { EmptyState } from './ui/EmptyState';
import { ExportButtons } from './ExportButtons';

export interface MovimentacaoListItem {
  id: string;
  descricao: string;
  data_movimento: string;
  usuario?: string;
  tipo: 'entrada' | 'saida' | 'regular';
}

export interface MovimentacoesListResponse { status: string; movimentacoes: MovimentacaoListItem[] };

interface Filtros { tipo: string; data_de: string; data_ate: string }
const VAZIO: Filtros = { tipo: '', data_de: '', data_ate: '' };
const EXPORT_COLUMNS = ['descricao', 'data_movimento', 'tipo', 'usuario'];

const buildQuery = (f: Filtros) => {
  const p = new URLSearchParams();
  if (f.tipo) p.set('tipo', f.tipo);
  if (f.data_de) p.set('data_de', f.data_de);
  if (f.data_ate) p.set('data_ate', f.data_ate);
  const qs = p.toString();
  return qs ? `/movimentacoes?${qs}` : '/movimentacoes';
};

export const MovimentacaoList: React.FC = () => {
  const navigate = useNavigate();
  const [filtros, setFiltros] = useState<Filtros>(VAZIO);
  const [searchValue, setSearchValue] = useState('');

  const { data, error, isLoading } = useQuery({
    queryKey: ['movimentacoes', filtros, searchValue],
    queryFn: () => apiFetch<MovimentacoesListResponse>(buildQuery(filtros)),
    retry: false,
  });

  const movimentacoes = data?.movimentacoes ?? [];
  const exportRows = movimentacoes.map((m) => ({
    descricao: m.descricao,
    data_movimento: m.data_movimento,
    tipo: m.tipo,
    usuario: m.usuario ?? '',
  }));

  return (
    <section className="p-6 space-y-4">
      <h1 className="text-2xl font-bold text-primary">Movimentações</h1>

      <ListToolbar
        searchValue={searchValue}
        onSearchChange={setSearchValue}
        activeFilters={[{ label: 'Tipo: ' + (VAZIO.tipo || ''), onRemove: () => { setFiltros(VAZIO); setSearchValue(''); } }]}
        onClearFilters={() => { setFiltros(VAZIO); setSearchValue(''); }}
      />

      <div className="flex justify-end">
        <ExportButtons entityType="movimentacoes" rows={exportRows} columns={EXPORT_COLUMNS} disabled={isLoading} />
      </div>

      <section className="space-y-4">
        {isLoading ? (
          <div className="h-96 flex items-center justify-center">
            <Skeleton />
          </div>
        ) : (
          <>
            <table className="w-full border-collapse border-border rounded-lg overflow-hidden">
              <thead>
                <tr className="border-b border-border text-sm font-medium text-muted bg-zinc-50">
                  <th className="py-3 px-4 text-left">Descrição</th>
                  <th className="py-3 px-4 text-left">Data</th>
                  <th className="py-3 px-4 text-left">Tipo</th>
                  <th className="py-3 px-4 text-left">Usuário</th>
                </tr>
              </thead>
              <tbody>
                {movimentacoes.map((m) => (
                  <tr key={m.id} className="border-b border-border hover:bg-zinc-50 cursor-pointer">
                    <td className="py-3 px-4">{m.descricao}</td>
                    <td className="py-3 px-4">{m.data_movimento}</td>
                    <td className="py-3 px-4">
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${
                          m.tipo === 'entrada' ? 'bg-emerald-100 text-emerald-900 border-emerald-400' :
                          m.tipo === 'saida' ? 'bg-rose-100 text-rose-900 border-rose-400' :
                          'bg-zinc-100 text-zinc-800 border-zinc-300'
                        }`}
                      >
                        {m.tipo === 'entrada' ? 'Entrada' : m.tipo === 'saida' ? 'Saída' : 'Regular'}
                      </span>
                    </td>
                    <td className="py-3 px-4">{m.usuario || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!isLoading && movimentacoes.length === 0 && (
              <div className="text-center py-8">
                <EmptyState
                  title="Nenhuma movimentação encontrada"
                  description="Experimente ajustar os filtros ou a busca acima"
                  actionLabel="Registrar movimentação"
                />
              </div>
            )}
          </>
        )}
      </section>
    </section>
  );
};