import React from 'react';
import { useQuery } from '@tanstack/react-query';
import { apiFetch } from '../../lib/api';
import { Button } from '../../ui/Button';
import { Modal } from '../../ui/Modal';
import type { ReclamadosProcessosPorClienteResponse } from '../../types/api';

interface ProcessosPorClienteDialogProps {
  cliente: { id: string; nome: string };
  onClose: () => void;
}

export const ProcessosPorClienteDialog: React.FC<ProcessosPorClienteDialogProps> = ({ cliente, onClose }) => {
  useQuery({
    queryKey: ['processos-por-cliente-reclamados', cliente.id],
    queryFn: () => apiFetch<ReclamadosProcessosPorClienteResponse>(`/reports/processos-por-cliente/${cliente.id}/reclamados`),
  });

  return (
    <Modal
      open
      onClose={onClose}
      title={`Processos por Cliente — ${cliente.nome}`}
      footer={<Button type="button" variant="outline" onClick={onClose}>Cancelar</Button>}
    >
      {null}
    </Modal>
  );
};
