/**
 * Seletores de Cliente e Reclamado da tela de Relatórios: busca no servidor
 * (nome ou documento, com atraso enquanto o usuário digita) e, com um id já
 * escolhido (ex.: vindo da URL), mostram o rótulo carregado pelo id.
 */
import React, { useEffect, useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { apiFetch } from '../../lib/api';
import { maskCnpjLgpd, maskCpfLgpd } from '../../lib/masks';
import type { Cliente, Reclamado } from '../../types/api';
import { Combobox, type ComboboxOption } from '../../ui/Combobox';

/** Atraso da busca enquanto o usuário digita. */
const DEBOUNCE_MS = 300;
/** Opções por busca. */
const LIMIT = '20';

type ClienteResumo = Pick<Cliente, 'cliente_id' | 'nome_completo' | 'cpf'>;
type ReclamadoResumo = Pick<Reclamado, 'reclamado_id' | 'tipo' | 'nome' | 'razao' | 'cpf' | 'cnpj'>;

export const clienteLabel = (c: ClienteResumo) => `${c.nome_completo} — ${maskCpfLgpd(c.cpf)}`;
/** Linhas legadas podem não ter nome nem razão social: o rótulo nunca fica vazio. */
export const reclamadoLabel = (r: ReclamadoResumo) =>
  r.tipo === 'pj' || (!r.nome && r.razao)
    ? `${r.razao || '(sem nome)'} — ${maskCnpjLgpd(r.cnpj)}`
    : `${r.nome || '(sem nome)'} — ${maskCpfLgpd(r.cpf)}`;

/** Texto que parece documento (só dígitos e pontuação de CPF/CNPJ) vira busca por documento. */
const termoDocumento = (termo: string) => (/^[\d.\-/\s]+$/.test(termo) ? termo.replace(/\D/g, '') : '');

function useDebounced(value: string, ms: number) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(value), ms);
    return () => clearTimeout(timer);
  }, [value, ms]);
  return debounced;
}

const withParams = (path: string, params: Record<string, string>) =>
  `${path}?${new URLSearchParams({ ...params, limit: LIMIT }).toString()}`;

async function buscarClientes(termo: string): Promise<ComboboxOption[]> {
  const doc = termoDocumento(termo);
  const params: Record<string, string> = doc ? { cpf: doc } : termo ? { nome_completo: termo } : {};
  const body = await apiFetch<{ clientes: ClienteResumo[] }>(withParams('/clientes', params));
  return body.clientes.map((c) => ({ value: c.cliente_id, label: clienteLabel(c) }));
}

/**
 * Os filtros de `GET /reclamados` combinam com AND: o termo vai em duas buscas
 * (nome e razão social, ou CPF e CNPJ) e os resultados são unidos.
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
  /** Id escolhido ('' quando nenhum). */
  value: string;
  onChange: (id: string) => void;
}

interface PartyConfig {
  label: string;
  placeholder: string;
  key: string;
  buscar: (termo: string) => Promise<ComboboxOption[]>;
  /** Rótulo da parte pelo id; `null` quando não existe no Escritório. */
  rotulo: (id: string) => Promise<string | null>;
}

const semRotulo = () => null;

const PartyPicker: React.FC<PartyPickerProps & { config: PartyConfig }> = ({ value, onChange, config }) => {
  const [termo, setTermo] = useState('');
  const debounced = useDebounced(termo.trim(), DEBOUNCE_MS);

  const opcoes = useQuery({
    queryKey: [config.key, 'opcoes-relatorio', debounced],
    queryFn: () => config.buscar(debounced),
    placeholderData: keepPreviousData,
  });
  const escolhido = useQuery({
    queryKey: [config.key, 'rotulo', value],
    queryFn: () => config.rotulo(value).catch(semRotulo),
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
  key: 'clientes',
  buscar: buscarClientes,
  rotulo: async (id) =>
    clienteLabel((await apiFetch<{ cliente: ClienteResumo }>(`/clientes/${encodeURIComponent(id)}`)).cliente),
};

const RECLAMADO: PartyConfig = {
  label: 'Reclamado',
  placeholder: 'Nome, razão social, CPF ou CNPJ',
  key: 'reclamados',
  buscar: buscarReclamados,
  rotulo: async (id) =>
    reclamadoLabel((await apiFetch<{ reclamado: ReclamadoResumo }>(`/reclamados/${encodeURIComponent(id)}`)).reclamado),
};

export const ClientePicker: React.FC<PartyPickerProps> = (props) => <PartyPicker {...props} config={CLIENTE} />;
export const ReclamadoPicker: React.FC<PartyPickerProps> = (props) => <PartyPicker {...props} config={RECLAMADO} />;
