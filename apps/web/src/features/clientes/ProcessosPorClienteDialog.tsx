import React from 'react';
import type { ReclamadoProcessosPorCliente, ReclamadosProcessosPorClienteResponse } from '../../types/api';
import { ClienteReportDialog, type ClienteReportDialogConfig, type ClienteReportDialogProps } from './ClienteReportDialog';

const reclamadoLabel = (r: ReclamadoProcessosPorCliente): string =>
  `${r.nome} · ${r.quantidade_processos} ${r.quantidade_processos === 1 ? 'processo' : 'processos'}`;

const CONFIG: ClienteReportDialogConfig<ReclamadosProcessosPorClienteResponse> = {
  reportName: 'Processos por Cliente',
  formId: 'processos-por-cliente-form',
  queryKey: (clienteId) => ['processos-por-cliente-reclamados', clienteId],
  optionsPath: (clienteId) => `/reports/processos-por-cliente/${clienteId}/reclamados`,
  toOptions: (data) => data.reclamados.map((r) => ({ value: r.reclamado_id, label: reclamadoLabel(r) })),
  field: { name: 'reclamado_id', id: 'processos-por-cliente-reclamado', label: 'Escolha o reclamado' },
  texts: {
    loading: 'Carregando reclamados...',
    loadError: 'Erro ao carregar reclamados do cliente',
    empty: 'Este cliente não possui processos cadastrados.',
    generateError: 'Erro ao gerar relatório de processos por cliente',
  },
  downloadPath: (clienteId, reclamadoId) =>
    `/reports/processos-por-cliente/${clienteId}?id_reclamado=${encodeURIComponent(reclamadoId)}`,
  fallbackFilename: (clienteId, reclamadoId) => `processos_por_cliente_${clienteId}_${reclamadoId}.pdf`,
};

export const ProcessosPorClienteDialog: React.FC<ClienteReportDialogProps> = (props) => (
  <ClienteReportDialog {...props} config={CONFIG} />
);
