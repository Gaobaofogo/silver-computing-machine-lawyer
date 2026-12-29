/**
 * DTOs da API (spec §2.4 / ADR-0009). Espelham os contratos do backend
 * (apps/api/src/main.py): respostas com `{ status: "...", ... }`.
 */

export enum Area {
  Trabalhista = 'Trabalhista',
  Civel = 'Civel',
  Previdenciario = 'Previdenciario',
  Tributario = 'Tributario',
  Penal = 'Penal',
}

export enum Rito {
  Ordinario = 'Ordinario',
  Sumario = 'Sumario',
  Especial = 'Especial',
}

/** Rótulos legíveis (com acentos) das Áreas; o valor enviado à API é o do enum. */
export const AREA_LABELS: Record<Area, string> = {
  [Area.Trabalhista]: 'Trabalhista',
  [Area.Civel]: 'Cível',
  [Area.Previdenciario]: 'Previdenciário',
  [Area.Tributario]: 'Tributário',
  [Area.Penal]: 'Penal',
};

/** Rótulos legíveis (com acentos) dos Ritos; o valor enviado à API é o do enum. */
export const RITO_LABELS: Record<Rito, string> = {
  [Rito.Ordinario]: 'Ordinário',
  [Rito.Sumario]: 'Sumário',
  [Rito.Especial]: 'Especial',
};

/** Corpo de `POST /processos`: opcionais são omitidos quando vazios; `status` nunca é enviado. */
export interface CriarProcessoPayload {
  id_cliente: string;
  id_reclamado: string;
  id_area: Area;
  id_rito: Rito;
  numero_processo?: string;
  data_autua?: string;
  /** Decimal simples (`"10000.00"`); só advogado e admin enviam. */
  valor_causa?: string;
  observacao?: string;
}

export const UFS = [
  'AC','AL','AP','AM','BA','CE','DF','ES','GO','MA','MT','MS','MG','PA','PB','PR','PE','PI','RJ','RN','RS','RO','RR','SC','SP','SE','TO',
] as const;
export type UF = (typeof UFS)[number];
/** As UFs como opções de `SelectField`. */
export const UF_OPTIONS = UFS.map((uf) => ({ value: uf, label: uf }));

export enum StatusProcesso {
  Cadastrado = 'Cadastrado',
  EmAndamento = 'Em Andamento',
  Concluido = 'Concluido',
  Arquivado = 'Arquivado',
}

/** Resposta de /me: { sub, nome, role } */
export interface UserOut {
  sub: string;
  nome: string;
  role: string;
}

export interface Endereco {
  logradouro: string;
  numero: string;
  bairro: string;
  cidade: string;
  uf: UF | string;
  cep: string;
}

/** Cliente como o backend devolve (`cliente_to_dict`). */
export interface Cliente {
  cliente_id: string;
  nome_completo: string;
  cpf: string;
  estado_civil: string;
  telefone?: string | null;
  email?: string | null;
  endereco: Endereco;
  status?: string;
  observacao?: string | null;
}

/** Reclamado como o backend devolve (`reclamado_to_dict`). */
export interface Reclamado {
  reclamado_id: string;
  tipo: 'pf' | 'pj';
  cpf?: string | null;
  cnpj?: string | null;
  razao?: string | null;
  nome?: string | null;
  endereco: Endereco;
}

export interface Movimento {
  movimento_id: string;
  processo_id: string;
  /** Só em GET /movimentos (lista): número do Processo dono do movimento. */
  numero_processo?: string | null;
  tipo: string;
  descricao?: string | null;
  data_movimento: string;
  status_novo?: StatusProcesso | string | null;
  /** Publicação que gerou a Movimentação do DJEN; vazio na digitada. */
  publicacao_id?: string | null;
  publicacao_cancelada?: boolean;
}

// Item de GET /processos (lista paginada).
export interface ProcessoListItem {
  processo_id: string;
  id_cliente?: string | null;
  id_reclamado?: string | null;
  /** Nome de exibição do Cliente (regra dos relatórios); "" se ausente. */
  nome_cliente?: string;
  /** Nome de exibição do Reclamado (nome ou razão social pelo tipo); "" se ausente. */
  nome_reclamado?: string;
  numero_processo: string;
  data_autua?: string | null;
  /** Omitido para assistentes. */
  valor_causa?: string | null;
  id_area: Area;
  id_rito: Rito;
  status: string;
}

export interface ProcessosListResponse { status: string; processos: ProcessoListItem[]; total: number }

// Processo selecionável no diálogo do Contrato por Cliente
// (GET /reports/contrato/{id_cliente}/processos): só rótulos de exibição.
export interface ProcessoContrato {
  processo_id: string;
  numero_processo: string | null;
  data_autua: string | null;
  area: string;
  rito: string;
  reclamado_nome: string;
}

export interface LogAcesso {
  log_id: string;
  ts: string | null;
  ip: string | null;
  user_id: string | null;
  role: string | null;
  escritorio_id: string | null;
  op: string;
  path: string;
  status_code: number | null;
}

export interface ProcessosContratoResponse { processos: ProcessoContrato[] }

// Reclamado selecionável no diálogo do Processos por Cliente
// (GET /reports/processos-por-cliente/{id_cliente}/reclamados): só rótulos de exibição.
export interface ReclamadoProcessosPorCliente {
  reclamado_id: string;
  nome: string;
  quantidade_processos: number;
}

export interface ReclamadosProcessosPorClienteResponse { reclamados: ReclamadoProcessosPorCliente[] }
export interface LogsResponse extends StatusResponse { logs: LogAcesso[]; total: number }
export interface ResetSenhaResponse extends StatusResponse { login: string; senha_temporaria: string }

// Respostas { status, ... }
export interface StatusResponse { status: string }
export interface MeResponse extends UserOut {
  /** O usuário tem uma OAB que dá para comparar com a das Publicações. */
  tem_oab_valida?: boolean;
}
export interface ClienteResponse extends StatusResponse { cliente: Cliente }
export interface ReclamadoResponse extends StatusResponse { reclamado: Reclamado }
