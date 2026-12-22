import React from 'react';
import { formatBRL } from '../../lib/format';
import { DashboardBlock } from './DashboardBlock';
import type { Painel } from './painel';

/**
 * Visão geral → Valor total em causa dos Processos ativos. Só aparece quando a
 * API manda `valor_ativo` (ela o omite para assistente); a tela não olha o papel.
 */
export const ValorTotalEmCausaBlock: React.FC<{ painel: Painel }> = ({ painel }) => {
  const valor = formatBRL(painel.valor_ativo);
  if (valor === null) return null;
  return (
    <DashboardBlock title="Valor total em causa">
      <p className="text-3xl font-bold text-primary">{valor}</p>
      <p className="text-sm text-muted">soma dos processos ativos</p>
    </DashboardBlock>
  );
};
