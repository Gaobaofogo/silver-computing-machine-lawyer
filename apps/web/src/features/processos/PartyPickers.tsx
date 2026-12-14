/**
 * Cliente and Reclamado pickers for the Processos filters: server-side search
 * (name or document, debounced while the user types) and, with an id already
 * chosen (e.g. from the URL), they show the label loaded by that id.
 */
import React, { useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useDebounced } from '../../hooks/useDebounced';
import { apiFetch } from '../../lib/api';
import { clienteLabel, reclamadoLabel } from '../../lib/format';
import type { Cliente, Reclamado } from '../../types/api';
import { Combobox, type ComboboxOption } from '../../ui/Combobox';

/** Search delay while the user types. */
const DEBOUNCE_MS = 300;
/** Options per search. */
const LIMIT = 20;

type ClienteResumo = Pick<Cliente, 'cliente_id' | 'nome_completo' | 'cpf'>;
type ReclamadoResumo = Pick<Reclamado, 'reclamado_id' | 'tipo' | 'nome' | 'razao' | 'cpf' | 'cnpj'>;

/** Texto que parece documento (só dígitos e pontuação de CPF/CNPJ) vira busca por documento. */
const termoDocumento = (termo: string) => (/^[\d.\-/\s]+$/.test(termo) ? termo.replace(/\D/g, '') : '');

const withParams = (path: string, params: Record<string, string>) =>
  `${path}?${new URLSearchParams({ ...params, limit: String(LIMIT) }).toString()}`;

async function buscarClientes(termo: string): Promise<ComboboxOption[]> {
  const doc = termoDocumento(termo);
  const params: Record<string, string> = doc ? { cpf: doc } : termo ? { nome_completo: termo } : {};
  const body = await apiFetch<{ clientes: ClienteResumo[] }>(withParams('/clientes', params));
  return body.clientes.map((c) => ({ value: c.cliente_id, label: clienteLabel(c) }));
}

/**
 * `GET /reclamados` filters combine with AND: the term goes into two searches
 * (nome and razao, or cpf and cnpj) and the results are merged.
 */
async function buscarReclamados(termo: string): Promise<ComboboxOption[]> {
  const doc = termoDocumento(termo);
  const buscas: Record<string, string>[] = doc
    ? [{ cpf: doc }, { cnpj: doc }]
    : termo ? [{ nome: termo }, { razao: termo }] : [{}];
  const respostas = await Promise.all(
    buscas.map((params) => apiFetch<{ reclamados: ReclamadoResumo[] }>(withParams('/reclamados', params))),
  );
  const porId = new Map<string, ComboboxOption>();
  for (const r of respostas.flatMap((b) => b.reclamados)) {
    porId.set(r.reclamado_id, { value: r.reclamado_id, label: reclamadoLabel(r) });
  }
  return [...porId.values()].sort((a, b) => a.label.localeCompare(b.label, 'pt-BR'));
}

interface PartyPickerProps {
  /** Chosen id ('' when none). */
  value: string;
  onChange: (id: string) => void;
}

interface PartyConfig {
  label: string;
  placeholder: string;
  /** First element of this party's React Query keys. */
  queryKeyPrefix: string;
  buscar: (termo: string) => Promise<ComboboxOption[]>;
  /** Party label by id; `null` when it does not exist in the Escritório. */
  rotulo: (id: string) => Promise<string | null>;
}

/** A failed label lookup (e.g. id from another Escritório) shows no label instead of an error. */
const labelNotFound = () => null;

const PartyPicker: React.FC<PartyPickerProps & { config: PartyConfig }> = ({ value, onChange, config }) => {
  const [termo, setTermo] = useState('');
  const debounced = useDebounced(termo.trim(), DEBOUNCE_MS);

  const opcoes = useQuery({
    queryKey: [config.queryKeyPrefix, 'opcoes-filtro', debounced],
    queryFn: () => config.buscar(debounced),
    placeholderData: keepPreviousData,
  });
  const escolhido = useQuery({
    queryKey: [config.queryKeyPrefix, 'rotulo', value],
    queryFn: () => config.rotulo(value).catch(labelNotFound),
    enabled: !!value && !opcoes.data?.some((o) => o.value === value),
  });

  return (
    <Combobox
      label={config.label}
      placeholder={config.placeholder}
      options={opcoes.data ?? []}
      loading={opcoes.isLoading}
      loadError={opcoes.error ? `Não foi possível carregar a lista de ${config.label}.` : null}
      value={value}
      onChange={onChange}
      onQueryChange={setTermo}
      selectedLabel={escolhido.data ?? undefined}
    />
  );
};

const CLIENTE: PartyConfig = {
  label: 'Cliente',
  placeholder: 'Nome ou CPF',
  queryKeyPrefix: 'clientes',
  buscar: buscarClientes,
  rotulo: async (id) =>
    clienteLabel((await apiFetch<{ cliente: ClienteResumo }>(`/clientes/${encodeURIComponent(id)}`)).cliente),
};

const RECLAMADO: PartyConfig = {
  label: 'Reclamado',
  placeholder: 'Nome, razão social, CPF ou CNPJ',
  queryKeyPrefix: 'reclamados',
  buscar: buscarReclamados,
  rotulo: async (id) =>
    reclamadoLabel((await apiFetch<{ reclamado: ReclamadoResumo }>(`/reclamados/${encodeURIComponent(id)}`)).reclamado),
};

export const ClientePicker: React.FC<PartyPickerProps> = (props) => <PartyPicker {...props} config={CLIENTE} />;
export const ReclamadoPicker: React.FC<PartyPickerProps> = (props) => <PartyPicker {...props} config={RECLAMADO} />;
