import React from 'react';
import { formatDiaMes, formatMomento } from '../../lib/format';
import { DJEN_SITE, useBuscaStatus, type BuscaStatus, type OabDeAdvogado } from './buscaStatus';

const ConfiraNoDjen: React.FC = () => (
  <>
    <a href={DJEN_SITE} target="_blank" rel="noopener noreferrer" className="font-semibold underline">
      Confira no DJEN
    </a>
    .
  </>
);

const nomes = (oabs: OabDeAdvogado[]) => oabs.map(({ nome, oab }) => `${nome} (${oab})`).join(', ');

const mensagem = (busca: BuscaStatus): React.ReactNode => {
  switch (busca.estado) {
    case 'em_dia':
      return `Atualizado ${formatMomento(busca.atualizado_em)}.`;
    case 'buscando':
      return `Buscando publicações…${
        busca.atualizado_em ? ` Última atualização: ${formatMomento(busca.atualizado_em)}.` : ''}`;
    case 'atrasada':
      return <>Não foi possível buscar publicações desde {formatDiaMes(busca.desde)}. <ConfiraNoDjen /></>;
    case 'sem_oab':
      return (
        <>
          A busca de publicações não pode ser feita: nenhum advogado do escritório tem uma OAB válida
          cadastrada. <ConfiraNoDjen />
        </>
      );
    case 'desligada':
      return (
        <>
          A busca de publicações está desligada nesta instalação: nenhuma publicação nova vai
          chegar. <ConfiraNoDjen />
        </>
      );
  }
};

export const BuscaStatusBar: React.FC = () => {
  const { data: busca, isError } = useBuscaStatus();
  return <Situacao busca={busca} isError={isError} />;
};

const PARADA: ReadonlyArray<BuscaStatus['estado']> = ['atrasada', 'sem_oab', 'desligada'];

/** Para fora da lista: aparece só quando a busca não traz publicações ou não dá para saber. */
export const BuscaParadaAviso: React.FC = () => {
  const { data: busca, isError } = useBuscaStatus();
  if (!isError && !(busca && PARADA.includes(busca.estado))) return null;
  return <Situacao busca={busca} isError={isError} />;
};

/** Se a lista está atualizada. Nunca parece em dia quando não está ou quando não dá para saber. */
const Situacao: React.FC<{ busca?: BuscaStatus; isError: boolean }> = ({ busca, isError }) => {
  if (isError) {
    return (
      <Aviso>
        <p>Não foi possível verificar se as publicações estão atualizadas. <ConfiraNoDjen /></p>
      </Aviso>
    );
  }
  if (!busca) return <p role="status" className="text-sm text-muted">Verificando a busca de publicações…</p>;

  const { advogados_afetados: afetados, oabs_invalidas: invalidas } = busca;
  if ((busca.estado === 'em_dia' || busca.estado === 'buscando') && invalidas.length === 0) {
    return <p role="status" className="text-sm text-muted">{mensagem(busca)}</p>;
  }
  return (
    <Aviso>
      <p>{mensagem(busca)}</p>
      {afetados.length > 0 && <p>OABs afetadas: {nomes(afetados)}.</p>}
      {invalidas.length > 0 && (
        <p>{invalidas.length === 1 ? 'OAB inválida' : 'OABs inválidas'}, fora da busca: {nomes(invalidas)}.</p>
      )}
    </Aviso>
  );
};

const Aviso: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div role="alert" className="space-y-1 rounded border border-warning bg-warning/10 p-3 text-sm text-text">
    {children}
  </div>
);
