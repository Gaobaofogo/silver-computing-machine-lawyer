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

export enum EstadoCivil {
  Solteiro = 'Solteiro',
  Casado = 'Casado',
  Divorciado = 'Divorciado',
  Viuvo = 'Viuvo',
  UniaoEstavel = 'Uniao Estavel',
}

export const UFS = [
  'AC','AL','AP','AM','BA','CE','DF','ES','GO','MA','MT','MS','MG','PA','PB','PR','PE','PI','RJ','RN','RS','RO','RR','SC','SP','SE','TO',
] as const;
export type UF = (typeof UFS)[number];

export enum StatusProcesso {
  Cadastrado = 'Cadastrado',
  EmAndamento = 'Em Andamento',
  Concluido = 'Concluido',
  Arquivado = 'Arquivado',
}

export interface User {
  id: string;
  nome: string;
  login: string;
  role: 'advogado' | 'assistente' | 'admin';
  oab_numero?: string | null;
  oab_uf?: UF | null;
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

export interface Cliente {
  id: string;
  nome_completo: string;
  cpf: string;
  estado_civil: EstadoCivil | string;
  telefone?: string | null;
  email?: string | null;
  endereco: Endereco;
  profissao?: string | null;
  ctps?: string | null;
  serie?: string | null;
  pis_pasep?: string | null;
  rg?: string | null;
  orgao?: string | null;
}

export interface Reclamado {
  id: string;
  tipo: 'pf' | 'pj';
  cpf?: string | null;
  cnpj?: string | null;
  razao?: string | null;
  nome?: string | null;
  estado_civil?: EstadoCivil | string | null;
  telefone?: string | null;
  email?: string | null;
  endereco: Endereco;
}

export interface Processo {
  id: string;
  numero_processo?: string | null;
  data_autua?: string | null;
  id_area: Area | string;
  id_rito: Rito | string;
  status: StatusProcesso | string;
  valor_causa: string | null;
  cliente_id?: string | null;
  reclamado_id?: string | null;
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
}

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
export interface LogsResponse extends StatusResponse { logs: LogAcesso[]; total: number }
export interface AdminUser { id?: string; login: string; nome: string; role: 'advogado' | 'assistente' | 'admin' | string; ativo: boolean }
export interface UsersResponse extends StatusResponse { users: AdminUser[] }
export interface ResetSenhaResponse extends StatusResponse { login: string; senha_temporaria: string }

// Respostas { status, ... }
export interface StatusResponse { status: string }
export interface LoginResponse extends StatusResponse { }
export interface MeResponse extends UserOut { }
export interface ProcessoResponse extends StatusResponse { processo: Processo }
export interface ProcessosResponse extends StatusResponse { processos: Processo[] }
export interface MovimentosResponse extends StatusResponse { movimentos: Movimento[] }
export interface MovimentoResponse extends StatusResponse { movimento: Movimento }
export interface ClienteResponse extends StatusResponse { cliente: Cliente }
export interface ReclamadoResponse extends StatusResponse { reclamado: Reclamado }
export interface LogAcessoResponse extends StatusResponse { logs: LogAcesso[] }
export interface ClienteResponse extends StatusResponse { cliente: Cliente }
export interface ReclamadoResponse extends StatusResponse { reclamado: Reclamado }
