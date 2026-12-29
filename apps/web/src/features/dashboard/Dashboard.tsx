import React from 'react';
import { Link } from 'react-router-dom';
import { useOfficeLink } from '../../contexts/OfficeContext';
import { Button, buttonClassName, Card, Skeleton } from '../../ui';
import { painelVazio, usePainel, type Painel } from './painel';
import { PublicacoesBlock } from './PublicacoesBlock';
import { SemNumeroCnjBlock } from './SemNumeroCnjBlock';
import { ProcessosParadosBlock } from './ProcessosParadosBlock';
import { TotaisBlock } from './TotaisBlock';
import { UltimasMovimentacoesBlock } from './UltimasMovimentacoesBlock';
import { ProcessosPorStatusBlock } from './ProcessosPorStatusBlock';
import { ValorTotalEmCausaBlock } from './ValorTotalEmCausaBlock';
import { ProcessosPorAreaBlock } from './ProcessosPorAreaBlock';
import { NovosPorMesBlock } from './NovosPorMesBlock';

type DashboardBlockComponent = React.FC<{ painel: Painel }>;

/**
 * Seções na ordem final (spec dashboard-visao-do-escritorio): o que pede ação
 * primeiro, depois a visão geral. Cada bloco é um componente que recebe a
 * resposta de `/painel`.
 */
const SECTIONS: { title: string; blocks: DashboardBlockComponent[] }[] = [
  { title: 'Precisa de atenção', blocks: [PublicacoesBlock, ProcessosParadosBlock, SemNumeroCnjBlock] },
  { title: 'Atividade recente', blocks: [UltimasMovimentacoesBlock] },
  { title: 'Visão geral', blocks: [TotaisBlock, ProcessosPorStatusBlock, ValorTotalEmCausaBlock, ProcessosPorAreaBlock, NovosPorMesBlock] },
];

const SHORTCUTS = [
  { label: 'Novo Processo', to: '/processos/novo' },
  { label: 'Novo Cliente', to: '/clientes/novo' },
  { label: 'Novo Reclamado', to: '/reclamados/novo' },
];

const Shortcuts: React.FC = () => {
  const officeLink = useOfficeLink();
  return (
    <div className="flex flex-wrap gap-2">
      {SHORTCUTS.map(({ label, to }) => (
        <Link key={to} to={officeLink(to)} className={buttonClassName('primary')}>
          {label}
        </Link>
      ))}
    </div>
  );
};

const Sections: React.FC<{ painel?: Painel }> = ({ painel }) => (
  <>
    {SECTIONS.map(({ title, blocks }) => (
      <section key={title} className="space-y-4">
        <h2 className="text-xl font-semibold text-primary">{title}</h2>
        {blocks.map((Block, i) =>
          painel ? <Block key={i} painel={painel} /> : <Skeleton key={i} className="h-24" />,
        )}
      </section>
    ))}
  </>
);

export const Dashboard: React.FC = () => {
  const { data, isLoading, isError, refetch } = usePainel();

  const vazio = !isLoading && !!data && painelVazio(data);
  let body: React.ReactNode;
  if (isError) {
    body = (
      <Card className="p-4 flex flex-wrap items-center justify-between gap-4">
        <p className="text-error">Não foi possível carregar o Dashboard.</p>
        <Button type="button" variant="secondary" onClick={() => refetch()}>
          Tentar novamente
        </Button>
      </Card>
    );
  } else if (vazio) {
    body = (
      <Card className="p-8 flex flex-col items-center gap-4 text-center">
        <p className="text-muted">Ainda não há registros neste escritório.</p>
        <Shortcuts />
      </Card>
    );
  } else {
    body = <Sections painel={data} />;
  }

  return (
    <div className="p-6 max-w-6xl mx-auto space-y-8">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-2xl font-semibold text-primary">Dashboard</h1>
        {/* No estado vazio os atalhos ficam só no cartão, uma vez. */}
        {!vazio && <Shortcuts />}
      </header>
      {body}
    </div>
  );
};

export default Dashboard;
