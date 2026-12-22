import React from 'react';
import { useOfficeLink } from '../../contexts/OfficeContext';
import { BarChartLinks } from './BarChartLinks';
import { DashboardBlock } from './DashboardBlock';
import type { Painel } from './painel';

const MESES = [
  'janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho',
  'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro',
];

const processos = (total: number) => `${total} ${total === 1 ? 'processo' : 'processos'}`;

/** "AAAA-MM" → rótulos do mês e o primeiro e o último dia (AAAA-MM-DD). */
const mes = (aaaaMm: string) => {
  const [ano, numero] = aaaaMm.split('-').map(Number);
  const nome = MESES[numero - 1];
  const ultimoDia = new Date(Date.UTC(ano, numero, 0)).getUTCDate();
  return {
    curto: `${nome.slice(0, 3)}/${ano}`,
    longo: `${nome} de ${ano}`,
    de: `${aaaaMm}-01`,
    ate: `${aaaaMm}-${String(ultimoDia).padStart(2, '0')}`,
  };
};

/**
 * Visão geral → Novos processos por mês: os últimos 12 meses pela data de
 * autuação; cada coluna abre a lista filtrada do primeiro ao último dia do mês.
 */
export const NovosPorMesBlock: React.FC<{ painel: Painel }> = ({ painel }) => {
  const officeLink = useOfficeLink();
  const items = painel.novos_por_mes.map(({ mes: aaaaMm, total }) => {
    const { curto, longo, de, ate } = mes(aaaaMm);
    return {
      label: curto,
      value: total,
      to: officeLink(`/processos?${new URLSearchParams({ data_autuacao_de: de, data_autuacao_ate: ate })}`),
      ariaLabel: `${longo}: ${processos(total)}`,
    };
  });
  return (
    <DashboardBlock title="Novos processos por mês">
      <BarChartLinks items={items} columns />
      <p className="mt-2 text-sm text-muted">Processos sem data de autuação não entram neste gráfico.</p>
    </DashboardBlock>
  );
};
