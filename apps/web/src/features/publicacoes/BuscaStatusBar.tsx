import React, { useEffect, useRef } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { formatDiaMes, formatMomento } from '../../lib/format';
import { BuscarAgora } from './BuscarAgora';
import { HoraDaBusca } from './HoraDaBusca';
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
const numeros = (oabs: OabDeAdvogado[]) => oabs.map(({ oab }) => oab).join(', ');

/** A última busca falhou e não há outra em curso. */
const parouNaFalha = (busca: BuscaStatus) => busca.falhou && !busca.busca_em_curso;

const mensagem = (busca: BuscaStatus): React.ReactNode => {
  // A lista na tela é do Escritório todo; ao advogado, o texto diz que fala só das dele.
  const propria = busca.visao === 'propria';
  const publicacoes = propria ? 'suas publicações' : 'publicações';
  const falhou = `A última busca${propria ? ' das suas publicações' : ''} falhou. O sistema vai tentar de novo em até 30 minutos.`;
  const buscando = `Buscando ${publicacoes}…`;

  switch (busca.estado) {
    case 'em_dia':
      return `${propria ? 'Suas publicações: atualizadas' : 'Atualizado'} ${formatMomento(busca.atualizado_em)}.`;
    case 'buscando': {
      const ultima = busca.atualizado_em ? ` Última atualização: ${formatMomento(busca.atualizado_em)}.` : '';
      return parouNaFalha(busca)
        ? <>{falhou}{ultima} <ConfiraNoDjen /></>
        : `${buscando}${ultima}`;
    }
    case 'atrasada':
      return (
        <>
          Não foi possível buscar {publicacoes} desde {formatDiaMes(busca.desde)}. <ConfiraNoDjen />
          {busca.busca_em_curso && ` ${buscando}`}
          {parouNaFalha(busca) && ` ${falhou}`}
        </>
      );
    case 'sem_oab':
      return propria ? (
        <>
          Suas publicações não podem ser buscadas: você não tem uma OAB válida cadastrada. Peça a um
          administrador para cadastrar ou corrigir sua OAB. <ConfiraNoDjen />
        </>
      ) : (
        <>
          A busca de publicações não pode ser feita: nenhum advogado do escritório tem uma OAB válida
          cadastrada. <ConfiraNoDjen />
        </>
      );
    case 'desligada':
      return (
        <>
          A busca de publicações está desligada nesta instalação: nenhuma publicação
          nova{propria && ' sua'} vai chegar. <ConfiraNoDjen />
        </>
      );
  }
};

/** De quem são as OABs com problema; ao advogado, que só vê as próprias, bastam os números. */
const OabsComProblema: React.FC<{ busca: BuscaStatus }> = ({ busca }) => {
  const { advogados_afetados: afetados, oabs_invalidas: invalidas } = busca;
  const uma = invalidas.length === 1;
  if (busca.visao === 'propria') {
    return (
      <>
        {afetados.length > 0 && <p>Suas OABs afetadas: {numeros(afetados)}.</p>}
        {invalidas.length > 0 && (
          <p>
            {uma ? 'Sua OAB inválida' : 'Suas OABs inválidas'}, fora da busca: {numeros(invalidas)}.
            {/* Em `sem_oab` a mensagem já diz a quem pedir. */}
            {busca.estado !== 'sem_oab' && ' Peça a um administrador para corrigir.'}
          </p>
        )}
      </>
    );
  }
  return (
    <>
      {afetados.length > 0 && <p>OABs afetadas: {nomes(afetados)}.</p>}
      {invalidas.length > 0 && <p>{uma ? 'OAB inválida' : 'OABs inválidas'}, fora da busca: {nomes(invalidas)}.</p>}
    </>
  );
};

/** O status da busca, com a hora e "Buscar agora" para o advogado. Quando uma busca em curso termina, atualiza a lista. */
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
      <div className="min-w-0 flex-1 space-y-1">
        <Situacao busca={busca} isError={isError} />
        {busca?.hora_busca && (
          <HoraDaBusca hora={busca.hora_busca} proxima={busca.proxima_busca_em} extra={busca.busca_extra_em !== null} />
        )}
      </div>
      {busca?.visao === 'propria' && <BuscarAgora busca={busca} />}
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

  const semProblema = busca.estado === 'em_dia' || (busca.estado === 'buscando' && !parouNaFalha(busca));
  if (semProblema && busca.oabs_invalidas.length === 0) {
    return <p role="status" className="text-sm text-muted">{mensagem(busca)}</p>;
  }
  return (
    <Aviso>
      <p>{mensagem(busca)}</p>
      <OabsComProblema busca={busca} />
    </Aviso>
  );
};

const Aviso: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div role="alert" className="space-y-1 rounded border border-warning bg-warning/10 p-3 text-sm text-text">
    {children}
  </div>
);
