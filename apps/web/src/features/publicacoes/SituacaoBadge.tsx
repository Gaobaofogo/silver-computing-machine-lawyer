import React from 'react';
import { Badge } from '../../ui/Badge';
import type { PublicacaoItem } from './publicacaoData';

/** Situação da Publicação para o Escritório, igual para todos os usuários. */
export const SituacaoBadge: React.FC<{ publicacao: Pick<PublicacaoItem, 'tratada_em' | 'cancelada_em' | 'historico'> }> = ({
  publicacao,
}) => (
  <>
    {publicacao.cancelada_em && <Badge tone="danger">Cancelada</Badge>}
    {publicacao.tratada_em ? <Badge tone="success">Tratada</Badge> : <Badge tone="warning">Pendente</Badge>}
    {publicacao.historico && <Badge tone="neutral">Histórico</Badge>}
  </>
);
