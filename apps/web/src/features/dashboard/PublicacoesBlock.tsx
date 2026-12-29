import React from 'react';
import { Link } from 'react-router-dom';
import { useOfficeLink } from '../../contexts/OfficeContext';
import { BuscaParadaAviso } from '../publicacoes/BuscaStatusBar';
import { COUNT_LINK_CLASS, DashboardBlock } from './DashboardBlock';
import type { Painel } from './painel';

const pendentesText = (total: number) => (total === 1 ? 'publicação pendente' : 'publicações pendentes');
const naoLidasText = (total: number) => `${total} ${total === 1 ? 'não lida' : 'não lidas'} por você`;

/** Precisa de atenção → Publicações pendentes, e se a busca no DJEN não está trazendo novas. */
export const PublicacoesBlock: React.FC<{ painel: Painel }> = ({ painel }) => {
  const officeLink = useOfficeLink();
  const { pendentes, nao_lidas: naoLidas } = painel.publicacoes;
  return (
    <DashboardBlock title="Publicações">
      <div className="space-y-2">
        <BuscaParadaAviso />
        {pendentes === 0 ? (
          <p className="text-sm text-muted">Nenhuma publicação pendente.</p>
        ) : (
          <>
            <Link
              to={officeLink('/publicacoes')}
              className={COUNT_LINK_CLASS}
              aria-label={`${pendentes} ${pendentesText(pendentes)}`}
            >
              <span className="text-3xl font-bold text-primary">{pendentes}</span>{' '}
              <span className="text-sm text-muted">{pendentesText(pendentes)}</span>
            </Link>
            {naoLidas === 0 ? (
              <p className="px-2 text-sm text-muted">Nenhuma não lida por você.</p>
            ) : (
              <Link
                to={officeLink('/publicacoes?nao_lidas=true')}
                className={`${COUNT_LINK_CLASS} text-sm font-semibold text-primary`}
              >
                {naoLidasText(naoLidas)}
              </Link>
            )}
          </>
        )}
      </div>
    </DashboardBlock>
  );
};
