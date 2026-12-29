import React from 'react';
import { Link } from 'react-router-dom';
import { useOfficeLink } from '../../contexts/OfficeContext';
import type { Movimento } from '../../types/api';
import { Badge } from '../../ui/Badge';

/** Marca a Movimentação do DJEN e leva à sua Publicação. Na digitada, nada. */
export const OrigemDjen: React.FC<{
  movimento: Pick<Movimento, 'publicacao_id' | 'publicacao_cancelada'>;
}> = ({ movimento }) => {
  const officeLink = useOfficeLink();
  if (!movimento.publicacao_id) return null;
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Badge tone="info">DJEN</Badge>
      {movimento.publicacao_cancelada && <Badge tone="danger">Cancelada</Badge>}
      <Link
        to={officeLink(`/publicacoes/${movimento.publicacao_id}`)}
        // Numa tabela, o clique não pode abrir também a linha.
        onClick={(e) => e.stopPropagation()}
        className="text-sm font-medium text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded"
      >
        Ver publicação
      </Link>
    </div>
  );
};
