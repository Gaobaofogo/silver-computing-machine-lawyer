/**
 * TabbedPage — página com abas, em que cada aba é uma rota.
 *
 * É a rota-mãe das listas que junta: mostra o título, as abas e, no painel, a
 * rota filha ativa. Não conhece o domínio; a tabela de rotas em `App.tsx` diz
 * quais listas ficam juntas. A aba ativa vem do caminho, e selecionar outra
 * acrescenta uma entrada no histórico.
 *
 * Voltar a uma aba pelas abas reabre a última query string dela (filtros e página).
 * Ela fica só na memória deste componente, porque pode ter nome ou CPF (LGPD): sair da
 * página ou trocar de Escritório o desmonta e a esquece. O endereço sempre vence.
 */
import React, { useEffect, useRef } from 'react';
import { matchPath, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { ESCRITORIO_PARAM, NOVO_PARAM } from '../lib/addressParams';
import { Tabs } from '../ui/Tabs';
import { RouteErrorBoundary } from './RouteErrorBoundary';

interface TabbedPageProps {
  title: string;
  tabs: ReadonlyArray<{ label: string; path: string }>;
}

/** O que não é filtro da lista: diálogo aberto e Escritório ativo (o contexto o acrescenta). */
const NOT_REMEMBERED = [NOVO_PARAM, ESCRITORIO_PARAM];

const rememberedSearch = (search: string): string => {
  const params = new URLSearchParams(search);
  NOT_REMEMBERED.forEach((name) => params.delete(name));
  return params.toString();
};

// A chave separa uma página com abas da outra: o React Router troca uma rota-mãe pela
// outra na mesma posição, e sem ela a memória de uma sobreviveria à ida para a outra.
export const TabbedPage: React.FC<TabbedPageProps> = (props) => <Page key={props.title} {...props} />;

const Page: React.FC<TabbedPageProps> = ({ title, tabs }) => {
  const navigate = useNavigate();
  const location = useLocation();
  const active = tabs.find(({ path }) => matchPath(path, location.pathname))?.path;

  const searches = useRef<Record<string, string>>({});
  useEffect(() => {
    if (active) searches.current[active] = rememberedSearch(location.search);
  }, [active, location.search]);

  // Um clique do mouse avisa duas vezes (mousedown e foco) antes de a rota mudar:
  // só o primeiro aviso navega, para que um Voltar desfaça a troca.
  const opening = useRef<string | null>(null);
  useEffect(() => { opening.current = null; }, [location]);
  const open = (path: string) => {
    if (opening.current === path) return;
    opening.current = path;
    navigate({ pathname: path, search: searches.current[path] });
  };

  // Um erro numa lista fica no painel: as abas continuam na tela e a outra lista abre.
  const panel = <RouteErrorBoundary><Outlet /></RouteErrorBoundary>;

  return (
    <section className="p-6 space-y-4">
      <h1 className="text-2xl font-semibold text-primary">{title}</h1>
      <Tabs
        label={title}
        tabs={tabs.map(({ label, path }) => ({ id: path, label, content: panel }))}
        value={active}
        onValueChange={open}
      />
    </section>
  );
};
