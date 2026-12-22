import React from 'react';
import { useOfficeLink } from '../../contexts/OfficeContext';
import { areaLabel } from '../processos/processoOptions';
import { STATUS_FILTER_ATIVOS } from '../processos/processoStatus';
import { BarChartLinks } from './BarChartLinks';
import { DashboardBlock } from './DashboardBlock';
import type { Painel } from './painel';
import { processosCount } from './texts';

/**
 * Visão geral → Processos ativos por Área: as cinco Áreas, zero incluído; cada
 * barra abre a lista filtrada pela Área e por Status Ativos (o mesmo número).
 */
export const ProcessosPorAreaBlock: React.FC<{ painel: Painel }> = ({ painel }) => {
  const officeLink = useOfficeLink();
  const items = painel.por_area.map(({ area, total }) => ({
    label: areaLabel(area),
    value: total,
    to: officeLink(`/processos?${new URLSearchParams({ area, status: STATUS_FILTER_ATIVOS })}`),
    ariaLabel: `${areaLabel(area)}: ${processosCount(total, 'ativo')}`,
  }));
  return (
    <DashboardBlock title="Processos ativos por Área">
      <BarChartLinks items={items} />
    </DashboardBlock>
  );
};
