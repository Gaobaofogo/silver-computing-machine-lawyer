import React from 'react';
import { controlClass } from '../../fields';
import type { EntityList } from '../../hooks/useEntityList';
import { Input } from '../../ui/Input';
import { ListToolbar } from '../../ui/ListToolbar';
import { filtrosAtivos, SITUACAO_OPTIONS, TIPOS, type FilterName } from './filtrosDaLista';
import type { PublicacaoItem } from './publicacaoData';

const labelClass = 'block text-sm font-medium text-muted mb-1';
const CAIXAS = [{ name: 'nao_lidas', label: 'Não lidas' }, { name: 'minhas', label: 'Minhas' }] as const;

/** Busca, filtros e chips da lista de Publicações. O estado é o de `useEntityList`. */
export const PublicacaoFiltros: React.FC<{ list: EntityList<PublicacaoItem, FilterName> }> = ({ list }) => {
  const { filterInputs, editFilters } = list;
  const situacao = filterInputs.situacao === 'pendentes' ? '' : filterInputs.situacao;

  return (
    // Texto espera a pausa da digitação; o resto aplica na hora, levando junto o texto pendente.
    <form {...list.filterFormProps} className="space-y-4" aria-label="Filtros">
      <ListToolbar
        searchValue={filterInputs.busca}
        onSearchChange={(busca) => editFilters({ busca }, { debounce: true })}
        placeholder="Buscar por palavras do texto ou número do processo..."
        ariaLabel="Buscar publicações"
        activeFilters={filtrosAtivos(list.filters).map(({ name, label }) => ({
          label,
          onRemove: () => list.setFilters({ [name]: '' }, { replace: true }),
        }))}
        onClearFilters={list.clearFilters}
      />
      <div className="flex flex-wrap items-end gap-4">
        <div>
          <label htmlFor="pub-situacao" className={labelClass}>Situação</label>
          <select id="pub-situacao" className={controlClass} value={situacao}
                  onChange={(e) => editFilters({ situacao: e.target.value })}>
            {SITUACAO_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="pub-tipo" className={labelClass}>Tipo</label>
          <select id="pub-tipo" className={controlClass} value={filterInputs.tipo}
                  onChange={(e) => editFilters({ tipo: e.target.value })}>
            <option value="">Todos</option>
            {TIPOS.map((tipo) => <option key={tipo} value={tipo}>{tipo}</option>)}
          </select>
        </div>
        <Input id="pub-tribunal" label="Tribunal" placeholder="Sigla. Ex.: TRT7" value={filterInputs.tribunal}
               onChange={(e) => editFilters({ tribunal: e.target.value }, { debounce: true })} />
        <Input id="pub-data-de" label="De" type="date" value={filterInputs.data_de}
               onChange={(e) => editFilters({ data_de: e.target.value })} />
        <Input id="pub-data-ate" label="Até" type="date" value={filterInputs.data_ate}
               onChange={(e) => editFilters({ data_ate: e.target.value })} />
        {CAIXAS.map(({ name, label }) => (
          <label key={name} className="flex items-center gap-2 pb-2 text-sm text-text">
            <input type="checkbox" className="accent-primary" checked={filterInputs[name] === 'true'}
                   onChange={(e) => editFilters({ [name]: e.target.checked ? 'true' : '' })} />
            {label}
          </label>
        ))}
      </div>
    </form>
  );
};
