import React from 'react';
import { useOfficeLink } from '../../contexts/OfficeContext';
import { areaLabel } from '../processos/processoOptions';
import { BarChartLinks } from './BarChartLinks';
import { DashboardBlock } from './DashboardBlock';
import type { Painel } from './painel';

const processosAtivos = (total: number) => `${total} ${total === 1 ? 'processo ativo' : 'processos ativos'}`;

/**
 * Visão geral → Processos ativos por Área: as cinco Áreas, zero incluído; cada
 * barra abre a lista filtrada pela Área e por Status Ativos (o mesmo número).
 */
export const ProcessosPorAreaBlock: React.FC<{ painel: Painel }> = ({ painel }) => {
  const officeLink = useOfficeLink();
  const items = painel.por_area.map(({ area, total }) => ({
    label: areaLabel(area),
    value: total,
    to: officeLink(`/processos?${new URLSearchParams({ area, status: 'ativos' })}`),
    ariaLabel: `${areaLabel(area)}: ${processosAtivos(total)}`,
  }));
  return (
    <DashboardBlock title="Processos ativos por Área">
      <BarChartLinks items={items} />
    </DashboardBlock>
  );
};
