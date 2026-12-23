import { useReportDownload } from '../../hooks/useReportDownload';
import type { ActionMenuItem } from '../../ui/ActionMenu';
import { useToast } from '../../ui/Toast';

/** O que um `ActionMenu` precisa para gerar os documentos de um Reclamado. */
export interface ReclamadoDocumentosMenu {
  heading: string;
  items: ActionMenuItem[];
  busy: boolean;
}

export interface ReclamadoDocumentos {
  /** Props do menu "Gerar documento" para o Reclamado `reclamadoId`. */
  menuFor: (reclamadoId: string) => ReclamadoDocumentosMenu;
}

/**
 * Documentos de um Reclamado, usados pela linha da lista e pela página do Reclamado.
 * Um documento por vez na tela: enquanto um é gerado, todos os itens ficam
 * desabilitados e só o menu do Reclamado em questão fica ocupado. Falhas viram aviso de erro.
 */
export function useReclamadoDocumentos(): ReclamadoDocumentos {
  const toast = useToast();
  const { downloading, download } = useReportDownload({ onError: toast.error });

  const menuFor = (reclamadoId: string): ReclamadoDocumentosMenu => ({
    heading: 'Gerar documento',
    busy: downloading === reclamadoId,
    items: [
      {
        key: 'processos',
        label: 'Processos',
        disabled: downloading !== null,
        onSelect: () => {
          void download(
            reclamadoId,
            `/reports/processos-por-reclamado/${reclamadoId}`,
            `processos_por_reclamado_${reclamadoId}.pdf`,
            'Erro ao gerar relatório de processos por reclamado',
          );
        },
      },
    ],
  });

  return { menuFor };
}
