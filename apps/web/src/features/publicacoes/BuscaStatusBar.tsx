import React, { useEffect, useRef } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { formatDiaMes, formatMomento } from '../../lib/format';
import { BuscarAgora } from './BuscarAgora';
import { DJEN_SITE, useBuscaStatus, type BuscaStatus, type OabDeAdvogado } from './buscaStatus';
import { invalidatePublicacoes } from './publicacaoData';

const ConfiraNoDjen: React.FC = () => (
  <>
    <a href={DJEN_SITE} target="_blank" rel="noopener noreferrer" className="font-semibold underline">
      Confira no DJEN
    </a>
    .
  </>
);

const nomes = (oabs: OabDeAdvogado[]) => oabs.map(({ nome, oab }) => `${nome} (${oab})`).join(', ');

const FALHOU = 'A última busca falhou. O sistema vai tentar de novo em até 30 minutos.';

/** A última busca falhou e não há outra em curso. */
const parouNaFalha = (busca: BuscaStatus) => busca.falhou && !busca.busca_em_curso;

const mensagem = (busca: BuscaStatus): React.ReactNode => {
  switch (busca.estado) {
    case 'em_dia':
      return `Atualizado ${formatMomento(busca.atualizado_em)}.`;
    case 'buscando': {
      const ultima = busca.atualizado_em ? ` Última atualização: ${formatMomento(busca.atualizado_em)}.` : '';
      return parouNaFalha(busca)
        ? <>{FALHOU}{ultima} <ConfiraNoDjen /></>
        : `Buscando publicações…${ultima}`;
    }
    case 'atrasada':
      return (
        <>
          Não foi possível buscar publicações desde {formatDiaMes(busca.desde)}. <ConfiraNoDjen />
          {busca.busca_em_curso && ' Buscando publicações…'}
          {parouNaFalha(busca) && ` ${FALHOU}`}
        </>
      );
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

/** O status da busca com "Buscar agora". Quando uma busca em curso termina, atualiza a lista. */
export const BuscaStatusBar: React.FC = () => {
  const queryClient = useQueryClient();
  const { data: busca, isError } = useBuscaStatus({ acompanhar: true });

  const emCurso = busca?.busca_em_curso ?? false;
  const estavaEmCurso = useRef(false);
  useEffect(() => {
    // Também quando falha: as páginas lidas antes da falha já foram gravadas.
    if (estavaEmCurso.current && !emCurso) void invalidatePublicacoes(queryClient);
    estavaEmCurso.current = emCurso;
  }, [emCurso, queryClient]);

  return (
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div className="min-w-0 flex-1"><Situacao busca={busca} isError={isError} /></div>
      <BuscarAgora busca={busca} />
    </div>
  );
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
  const semProblema = busca.estado === 'em_dia' || (busca.estado === 'buscando' && !parouNaFalha(busca));
  if (semProblema && invalidas.length === 0) {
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
