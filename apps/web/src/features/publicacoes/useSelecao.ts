import { useState } from 'react';
import type { EntityList } from '../../hooks/useEntityList';
import type { FilterName } from './filtrosDaLista';
import type { PublicacaoItem } from './publicacaoData';

export type ListaDePublicacoes = EntityList<PublicacaoItem, FilterName>;

export interface Selecao {
  /** `false` na lista das tratadas: não há o que tratar. */
  disponivel: boolean;
  /** Ids marcados entre as linhas na tela. */
  marcadas: ReadonlySet<string>;
  /** Todas as filtradas, em todas as páginas. */
  todas: boolean;
  marcar: (ids: ReadonlySet<string>) => void;
  marcarTodas: () => void;
  limpar: () => void;
}

const NENHUMA: ReadonlySet<string> = new Set();

/** As Publicações marcadas na lista. Mudar os filtros ou a página desfaz a seleção. */
export const useSelecao = ({ rows, filters, page }: ListaDePublicacoes): Selecao => {
  const lista = JSON.stringify([filters, page]);
  const [listaAnterior, setListaAnterior] = useState(lista);
  const [escolha, setEscolha] = useState<ReadonlySet<string> | 'todas'>(NENHUMA);
  // Durante o render, e não num efeito: a seleção antiga nunca aparece sobre a lista nova.
  if (lista !== listaAnterior) {
    setListaAnterior(lista);
    setEscolha(NENHUMA);
  }

  // Só o que está na tela: uma linha que saiu numa atualização não segue marcada às escondidas.
  const naTela = rows.map((p) => p.publicacao_id);
  return {
    disponivel: filters.situacao !== 'tratadas',
    marcadas: new Set(escolha === 'todas' ? naTela : naTela.filter((id) => escolha.has(id))),
    todas: escolha === 'todas',
    marcar: setEscolha,
    marcarTodas: () => setEscolha('todas'),
    limpar: () => setEscolha(NENHUMA),
  };
};
