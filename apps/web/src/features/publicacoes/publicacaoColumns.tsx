import React from 'react';
import { formatDate } from '../../lib/format';
import { Badge } from '../../ui/Badge';
import type { DataTableColumn } from '../../ui/DataTable';
import { isNaoLida, type PublicacaoItem } from './publicacaoData';
import { SituacaoBadge } from './SituacaoBadge';

type Coluna = DataTableColumn<PublicacaoItem>;

const DATA_E_TIPO: Coluna[] = [
  { header: 'Data', cell: (p) => formatDate(p.data_disponibilizacao) },
  { header: 'Tipo', cell: (p) => p.tipo || '—' },
];

const PROCESSO: Coluna = {
  header: 'Processo', cell: (p) => p.numero_processo || '—', className: 'whitespace-nowrap',
};

const DEMAIS: Coluna[] = [
  {
    header: 'Tribunal e órgão',
    cell: (p) => [p.tribunal, p.orgao].filter(Boolean).join(' · ') || '—',
  },
  { header: 'Trecho', cell: (p) => p.trecho || '—', className: 'max-w-md' },
  {
    header: 'Situação',
    cell: (p) => (
      <div className="flex flex-wrap gap-1">
        {isNaoLida(p) && <Badge tone="info">Não lida</Badge>}
        <SituacaoBadge publicacao={p} />
      </div>
    ),
  },
];

/** Colunas da lista do Escritório. */
export const publicacaoColumns: Coluna[] = [...DATA_E_TIPO, PROCESSO, ...DEMAIS];

/** As mesmas, dentro da página de um Processo. */
export const publicacaoColumnsDoProcesso: Coluna[] = [...DATA_E_TIPO, ...DEMAIS];
