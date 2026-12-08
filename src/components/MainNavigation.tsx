import { BriefcaseBusiness, House, Search, MessageCircle, UserRound } from 'lucide-react';
import { Link, useLocation } from 'react-router-dom';
import { routes } from '../app/routes';
import { useMessageStatus } from '../messages/MessagesProvider';
const items = [
  { to: routes.home, label: 'Início', Icon: House, iconOnly: false },
  { to: routes.search, label: 'Buscar', Icon: Search, iconOnly: false },
  { to: routes.conversations, label: 'Conversas', Icon: MessageCircle, iconOnly: false },
  { to: routes.management, label: 'Gestão', Icon: BriefcaseBusiness, iconOnly: false },
  { to: routes.account, label: 'Conta', Icon: UserRound, iconOnly: false },
] as const;

export function MainNavigation() {
  const { pathname } = useLocation();
  const {unreadCount}=useMessageStatus();
  const accountPage = ['/entrar', '/criar-conta', '/recuperar-senha', '/redefinir-senha', '/auth/retorno'].includes(pathname);
  const publicProfile = pathname.startsWith('/prestadores/') || pathname.startsWith('/trabalhos/');
  const selected = publicProfile ? routes.search : accountPage ? routes.account : pathname;
  const managementPage = selected === routes.management || selected.startsWith(`${routes.management}/`);
  return (
    <nav className="main-nav" aria-label="Navegação principal">
      {items.map(({ to, label, Icon, iconOnly }) => {
        const active = managementPage ? to === routes.management : selected === to || (to !== routes.home && selected.startsWith(`${to}/`));
        return <Link key={to} to={to} aria-current={active ? 'page' : undefined}
          onClick={(event) => {
            // A reselect on the tab root is a scroll action, not a navigation.
            // Nested routes retain their existing return-to-tab behavior.
            if (pathname !== to || event.defaultPrevented || event.button !== 0 ||
              event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
            event.preventDefault();
            const behavior = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
            window.scrollTo({ top: 0, behavior });
            const main = document.getElementById('main-content');
            if (main && main.scrollTop > 0) main.scrollTo({ top: 0, behavior });
          }}
          className={`main-nav__link${iconOnly ? ' main-nav__link--icon-only' : ''}${active ? ' main-nav__link--active' : ''}`}>
          <Icon size={iconOnly ? 27 : 22} strokeWidth={1.8} aria-hidden="true" />
          {to===routes.conversations&&unreadCount>0&&<span className="main-nav__badge" aria-label={`${unreadCount} ${unreadCount===1?'mensagem não lida':'mensagens não lidas'}`}>{unreadCount>99?'99+':unreadCount}</span>}
          <span className={iconOnly ? 'visually-hidden' : undefined}>{label}</span>
        </Link>;
      })}
    </nav>
  );
}
