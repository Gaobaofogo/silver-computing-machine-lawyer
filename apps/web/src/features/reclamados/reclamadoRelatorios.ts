import { useReportDownload } from '../../hooks/useReportDownload';
import { GERAR_DOCUMENTO } from '../../lib/gerarDocumento';
import type { ActionMenuContent } from '../../ui/ActionMenu';
import { useToast } from '../../ui/Toast';

export interface ReclamadoRelatorios {
  /** Props do menu "Gerar Documento" para o Reclamado `reclamadoId`. */
  menuFor: (reclamadoId: string) => ActionMenuContent;
}

/**
 * Relatórios de um Reclamado, usados pela linha da lista e pela página do Reclamado.
 * Um documento por vez na tela: enquanto um é gerado, todos os itens ficam
 * desabilitados e só o menu do Reclamado em questão fica ocupado. Falhas viram aviso de erro.
 */
export function useReclamadoRelatorios(): ReclamadoRelatorios {
  const toast = useToast();
  const { downloading, download } = useReportDownload({ onError: toast.error });

  const menuFor = (reclamadoId: string): ActionMenuContent => ({
    ...GERAR_DOCUMENTO,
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
