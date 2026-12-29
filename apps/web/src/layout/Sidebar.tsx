// Sidebar — layout lateral fixo com estilo Apple HIG (glass effect, rounded corners, shadow).
// Substitui o antigo Sidebar e o NavBar (desktop + mobile sidebar unificado).
// Recebe children (conteúdo das rotas) e os renderiza dentro da área principal.
import React, { useState } from 'react';
import { Link, matchPath, useLocation } from 'react-router-dom';
import { useAuth } from '../features/auth/useAuth';
import { useCurrentOffice, useOfficeLink, type Office } from '../contexts/OfficeContext';
import { usePendentes } from '../features/publicacoes/pendentes';
import { controlClass } from '../fields';
import { escritorioLogoSrc } from '../lib/escritorioLogo';
import { VINCULO_PAPEL_LABEL } from '../lib/format';
import { Badge } from '../ui/Badge';
import {
  BriefcaseIcon,
  DashboardIcon,
  FolderIcon,
  NewspaperIcon,
  ScalesIcon,
  ShieldIcon,
  UserIcon,
  UsersIcon,
} from './icons';

interface SidebarProps {
  children: React.ReactNode;
}

/** Publicações pendentes do Escritório, ao lado do item. Sem nenhuma, ou sem saber, não aparece. */
const PendentesBadge: React.FC = () => {
  const pendentes = usePendentes();
  if (!pendentes) return null;
  return (
    <>
      {' '}
      <Badge tone="info" className="ml-auto">
        {pendentes}
        <span className="sr-only">{pendentes === 1 ? ' pendente' : ' pendentes'}</span>
      </Badge>
    </>
  );
};

const NAV_LINKS: ReadonlyArray<{
  path: string;
  /** Segundo caminho do item (a outra aba da página): nele, como em `path`, o item fica ativo. */
  alsoOwns?: string;
  label: string;
  icon: React.FC<{ className?: string }>;
  admin?: boolean;
  /** O que aparece no fim do item. */
  badge?: React.FC;
}> = [
  { path: '/dashboard', label: 'Dashboard', icon: DashboardIcon },
  { path: '/publicacoes', label: 'Publicações', icon: NewspaperIcon, badge: PendentesBadge },
  { path: '/processos', alsoOwns: '/movimentacoes', label: 'Processos', icon: FolderIcon },
  { path: '/clientes', alsoOwns: '/reclamados', label: 'Partes', icon: UserIcon },
  { path: '/admin/escritorios', label: 'Escritórios', icon: BriefcaseIcon, admin: true },
  { path: '/admin/auditoria', label: 'Auditoria', icon: ShieldIcon, admin: true },
  { path: '/admin/usuarios', label: 'Usuários', icon: UsersIcon, admin: true },
];

// Destaque do link: o link ativo usa exatamente os tokens do hover (ficam lado a lado para
// não divergirem). Strings literais porque o Tailwind só gera classes que lê no código-fonte.
const HIGHLIGHT = {
  hover: 'hover:bg-primary/5 hover:text-primary',
  active: 'bg-primary/5 text-primary',
} as const;
const NAV_LINK_BASE =
  'flex items-center gap-3 px-3 py-2 rounded-lg font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary';

const navLinkClass = (isActive: boolean) =>
  `${NAV_LINK_BASE} ${HIGHLIGHT.hover} ${isActive ? HIGHLIGHT.active : 'text-text'}`;

/** O endereço é o caminho dado ou um detalhe dele. */
const isUnder = (path: string, pathname: string) => matchPath({ path, end: false }, pathname) !== null;

/** Nome do Escritório na sidebar (cartão e seletor): nome fantasia → razão social → id. */
const officeDisplayName = (office: Office): string =>
  office.nome_fantasia || office.razao_social || office.escritorio_id;

const LOGO_SQUARE = 'h-14 w-14 shrink-0 rounded-lg border border-border bg-card';

/** Quadrado do logo: a imagem do Escritório ou, sem logo, a balança. */
const OfficeLogo: React.FC<{ src: string | null; officeName: string }> = ({ src, officeName }) => {
  // Guarda a URL que falhou, não um booleano: outra URL (troca de Escritório, logo novo) tenta de novo.
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  if (src && src !== failedSrc) {
    return (
      <img
        src={src}
        alt={`Logo de ${officeName}`}
        onError={() => setFailedSrc(src)}
        className={`${LOGO_SQUARE} object-contain p-1`}
      />
    );
  }
  return (
    <div
      role="img"
      aria-label={`${officeName || 'Escritório'} sem logo`}
      className={`${LOGO_SQUARE} flex items-center justify-center text-primary`}
    >
      <ScalesIcon className="h-8 w-8" />
    </div>
  );
};

export const Sidebar: React.FC<SidebarProps> = ({ children }) => {
  // Todos os hooks antes de qualquer return condicional (regras de hooks).
  const { user } = useAuth();
  const { offices, currentOffice, currentVinculo, loading: officeLoading, error: officeError, setCurrentOffice } =
    useCurrentOffice();
  const officeLink = useOfficeLink();
  const { pathname } = useLocation();
  if (!user) return <>{children}</>;

  const isAdmin = user.role === 'admin';
  const officeName = currentOffice ? officeDisplayName(currentOffice) : '';
  const logoSrc = escritorioLogoSrc(currentOffice);

  if (officeLoading) {
    return (
      <>
        <div className="flex items-center gap-2 mb-6 p-4">
          <span className="text-xl font-bold text-primary">Judis</span>
        </div>
        <div className="min-h-screen p-6 text-muted text-center">Carregando escritórios...</div>
      </>
    );
  }

  return (
    <div className="flex h-screen overflow-hidden">
      <aside className="w-64 flex flex-col bg-card/80 backdrop-blur-sm border-r border-border shadow-sm p-4">
        <div className="flex items-center gap-2 mb-6">
          <span className="text-xl font-bold text-primary">Judis</span>
        </div>

        <div className="mb-6 space-y-3">
          <OfficeLogo src={logoSrc} officeName={officeName} />
          <select
            aria-label="Selecionar escritório"
            value={currentOffice?.escritorio_id ?? ''}
            onChange={(e) => setCurrentOffice(e.target.value)}
            className={controlClass}
          >
            {currentOffice ? null : <option value="">Escolho o escritorio</option>}
            {offices.map((o) => (
              <option key={o.escritorio_id} value={o.escritorio_id}>
                {officeDisplayName(o)}
              </option>
            ))}
          </select>
          <div className="flex flex-wrap gap-2">
            {/* Sem Vínculo e com erro, não se sabe se há um: nenhum papel é mostrado. */}
            {(currentVinculo || !officeError) && (
              <Badge tone="info">{currentVinculo ? VINCULO_PAPEL_LABEL[currentVinculo.role] : 'Sem vínculo'}</Badge>
            )}
            {isAdmin && <Badge tone="neutral">Admin</Badge>}
          </div>
        </div>

        <nav className="space-y-2">
          {NAV_LINKS.filter((l) => !l.admin || isAdmin).map(({ path, alsoOwns, label, icon: Icon, badge: ItemBadge }) => {
            const isActive = isUnder(path, pathname) || (alsoOwns !== undefined && isUnder(alsoOwns, pathname));
            return (
              <Link key={path} to={officeLink(path)} aria-current={isActive ? 'page' : undefined} className={navLinkClass(isActive)}>
                <Icon className="h-5 w-5 shrink-0" />
                <span>{label}</span>
                {ItemBadge && <ItemBadge />}
              </Link>
            );
          })}
        </nav>
      </aside>

      <main className="flex-1 overflow-y-auto bg-background p-6">
        {children}
      </main>
    </div>
  );
};
