import React from 'react';
import { formatDate } from '../../lib/format';
import type { ProcessoContrato, ProcessosContratoResponse } from '../../types/api';
import { ClienteReportDialog, type ClienteReportDialogConfig, type ClienteReportDialogProps } from './ClienteReportDialog';

const processoLabel = (p: ProcessoContrato): string => {
  const parts = [`${p.reclamado_nome} · ${p.area} · ${p.rito}`];
  if (p.numero_processo) parts.push(`nº ${p.numero_processo}`);
  if (p.data_autua) parts.push(`autuado em ${formatDate(p.data_autua)}`);
  return parts.join(' ');
};

const CONFIG: ClienteReportDialogConfig<ProcessosContratoResponse> = {
  reportName: 'Contrato por Cliente',
  formId: 'contrato-por-cliente-form',
  queryKey: (clienteId) => ['contrato-processos', clienteId],
  optionsPath: (clienteId) => `/reports/contrato/${clienteId}/processos`,
  toOptions: (data) => data.processos.map((p) => ({ value: p.processo_id, label: processoLabel(p) })),
  field: { name: 'processo_id', id: 'contrato-processo', label: 'Escolha o processo' },
  texts: {
    loading: 'Carregando processos...',
    loadError: 'Erro ao carregar processos do cliente',
    empty: 'Este cliente não possui processos cadastrados.',
    generateError: 'Erro ao gerar contrato por cliente',
  },
  downloadPath: (clienteId, processoId) => `/reports/contrato/${clienteId}?id_processo=${encodeURIComponent(processoId)}`,
  fallbackFilename: (clienteId, processoId) => `contrato_por_cliente_${clienteId}_${processoId}.pdf`,
};

export const ContratoPorClienteDialog: React.FC<ClienteReportDialogProps> = (props) => (
  <ClienteReportDialog {...props} config={CONFIG} />
);
