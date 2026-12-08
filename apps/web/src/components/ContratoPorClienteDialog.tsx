import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { apiDownload, apiErrorMessage, apiFetch } from '../lib/api';
import { Button } from './ui/Button';
import { Modal } from './ui/Modal';

interface ContratoPorClienteDialogProps {
  cliente: { id: string; nome: string };
  onClose: () => void;
}

interface ProcessoContrato {
  processo_id: string;
  numero_processo: string | null;
  data_autua: string | null;
  area: string;
  rito: string;
  reclamado_nome: string;
}

// "2026-03-15" (ou ISO com hora) → "15/03/2026", sem passar por Date (evita fuso).
const formatDate = (iso: string): string => {
  const [y, m, d] = iso.slice(0, 10).split('-');
  return `${d}/${m}/${y}`;
};

const processoLabel = (p: ProcessoContrato): string => {
  const parts = [`${p.reclamado_nome} · ${p.area} · ${p.rito}`];
  if (p.numero_processo) parts.push(`nº ${p.numero_processo}`);
  if (p.data_autua) parts.push(`autuado em ${formatDate(p.data_autua)}`);
  return parts.join(' ');
};

export const ContratoPorClienteDialog: React.FC<ContratoPorClienteDialogProps> = ({ cliente, onClose }) => {
  const [selected, setSelected] = useState<string | null>(null);
  const { data, error, isLoading } = useQuery({
    queryKey: ['contrato-processos', cliente.id],
    queryFn: () => apiFetch<{ processos: ProcessoContrato[] }>(`/reports/contrato/${cliente.id}/processos`),
    retry: false,
  });
  const processos = data?.processos ?? [];

  const [generating, setGenerating] = useState(false);
  const [generateError, setGenerateError] = useState<string | null>(null);

  const gerar = async () => {
    if (selected === null || generating) return;
    setGenerateError(null);
    setGenerating(true);
    try {
      await apiDownload(
        `/reports/contrato/${cliente.id}?id_processo=${encodeURIComponent(selected)}`,
        `contrato_por_cliente_${cliente.id}_${selected}.pdf`,
      );
      onClose();
    } catch (err) {
      setGenerateError(apiErrorMessage(err, 'Erro ao gerar contrato por cliente'));
      setGenerating(false);
    }
  };

  let body: React.ReactNode;
  if (isLoading) {
    body = <p className="text-sm text-muted">Carregando processos...</p>;
  } else if (error) {
    body = <p className="text-error text-sm">Erro: {apiErrorMessage(error, 'Erro ao carregar processos do cliente')}</p>;
  } else if (processos.length === 0) {
    body = <p className="text-sm text-muted">Este cliente não possui processos cadastrados.</p>;
  } else {
    body = (
      <fieldset className="space-y-2">
        <legend className="text-sm font-medium text-secondary mb-2">Escolha o processo</legend>
        {processos.map((p) => (
          <label key={p.processo_id} className="flex items-start gap-2 text-sm">
            <input
              type="radio"
              name="contrato-processo"
              value={p.processo_id}
              checked={selected === p.processo_id}
              onChange={() => setSelected(p.processo_id)}
            />
            <span>{processoLabel(p)}</span>
          </label>
        ))}
      </fieldset>
    );
  }

  return (
    <Modal open onClose={onClose} title={`Contrato por Cliente — ${cliente.nome}`}>
      {body}
      {generateError && <p className="text-error text-sm mt-3">Erro: {generateError}</p>}
      <div className="flex justify-end mt-4">
        <Button variant="primary" disabled={selected === null || generating} aria-busy={generating} onClick={gerar}>
          {generating ? 'Gerando...' : 'Gerar'}
        </Button>
      </div>
    </Modal>
  );
};
