import React, { useState } from 'react';
import { useReportDownload } from '../../hooks/useReportDownload';
import type { ActionMenuItem } from '../../ui/ActionMenu';
import { useToast } from '../../ui/Toast';
import type { ClienteRef } from './ClienteReportDialog';
import { ContratoPorClienteDialog } from './ContratoPorClienteDialog';
import { ProcessosPorClienteDialog } from './ProcessosPorClienteDialog';

/** O que um `ActionMenu` precisa para gerar os documentos de um Cliente. */
export interface ClienteDocumentosMenu {
  heading: string;
  items: ActionMenuItem[];
  busy: boolean;
}

export interface ClienteDocumentos {
  /** Props do menu "Gerar documento" para o Cliente (o nome vai no título dos diálogos). */
  menuFor: (cliente: ClienteRef) => ClienteDocumentosMenu;
  /** Diálogos de Contrato e Processos; renderize uma vez na tela que usa `menuFor`. */
  dialogs: React.ReactNode;
}

// PDFs baixados direto, sem diálogo. O nome do arquivo vem do Content-Disposition
// do backend; o nome padrão só é usado se o header faltar.
const DOWNLOADS = [
  {
    key: 'hipossuficiencia',
    label: 'Declaração de Hipossuficiência',
    path: (id: string) => `/reports/hipossufencia/${id}`,
    fallbackName: (id: string) => `declaracao_hipossufencia_${id}.pdf`,
    errorMessage: 'Erro ao gerar declaração de hipossuficiência',
  },
  {
    key: 'procuracao',
    label: 'Procuração',
    path: (id: string) => `/reports/procuracao/${id}`,
    fallbackName: (id: string) => `procuracao_por_cliente_${id}.pdf`,
    errorMessage: 'Erro ao gerar procuração por cliente',
  },
] as const;

// PDFs gerados depois de escolher algo num diálogo (Processo ou Reclamado).
type DialogKind = 'contrato' | 'processos';

const DIALOGS: { kind: DialogKind; label: string }[] = [
  { kind: 'contrato', label: 'Contrato…' },
  { kind: 'processos', label: 'Processos…' },
];

/**
 * Documentos de um Cliente, usados pela linha da lista e pela página do Cliente.
 * Um documento por vez na tela: enquanto um é gerado (download direto ou diálogo
 * gerando), todos os itens ficam desabilitados e só o menu do Cliente em questão
 * fica ocupado. Falhas de download direto viram aviso de erro; as do diálogo ficam nele.
 */
export function useClienteDocumentos(): ClienteDocumentos {
  const toast = useToast();
  const { downloading, download } = useReportDownload({ onError: toast.error });
  const [dialog, setDialog] = useState<{ kind: DialogKind; cliente: ClienteRef } | null>(null);
  const [dialogGerando, setDialogGerando] = useState(false);
  const anyBusy = downloading !== null || dialogGerando;

  const menuFor = (cliente: ClienteRef): ClienteDocumentosMenu => ({
    heading: 'Gerar documento',
    busy: downloading === cliente.id || (dialogGerando && dialog?.cliente.id === cliente.id),
    items: [
      ...DOWNLOADS.map((d) => ({
        key: d.key,
        label: d.label,
        disabled: anyBusy,
        onSelect: () => {
          void download(cliente.id, d.path(cliente.id), d.fallbackName(cliente.id), d.errorMessage);
        },
      })),
      ...DIALOGS.map((d) => ({
        key: d.kind,
        label: d.label,
        disabled: anyBusy,
        onSelect: () => setDialog({ kind: d.kind, cliente }),
      })),
    ],
  });

  const closeDialog = () => {
    setDialog(null);
    setDialogGerando(false);
  };
  const Dialog = dialog?.kind === 'contrato' ? ContratoPorClienteDialog : ProcessosPorClienteDialog;
  const dialogs = dialog && (
    <Dialog key={dialog.kind} cliente={dialog.cliente} onClose={closeDialog} onGeneratingChange={setDialogGerando} />
  );

  return { menuFor, dialogs };
}
