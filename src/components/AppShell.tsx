import { PullToRefresh } from './PullToRefresh';
import {PushInvitation,PushSafetyNotice} from '../push/PushViews';
import {usePostScrollReturn} from '../posts/postReturn';
import { Suspense, useEffect, useRef } from 'react';
import { Outlet, useLocation } from 'react-router-dom';
import { RouteBoundary } from './RouteBoundary';
import { LoadingState } from './LoadingState';
import { Brand } from './Brand';
import { MainNavigation } from './MainNavigation';
import { InstallInvitation, VersionDiagnostics } from '../pwa/PwaProvider';
import { HomeHero } from './HomeHero';

export function AppShell() {
  usePostScrollReturn();
  const { pathname, search } = useLocation();
  const home = pathname === '/';
  const conversation = /^\/mensagens\/[^/]/.test(pathname);
  const viewportShell = useRef<HTMLDivElement>(null);
  const previousPath = useRef(pathname);

  useEffect(() => {
    const shell = viewportShell.current;
    if (!conversation || !shell) return;
    const viewport = window.visualViewport;
    const fitViewport = () => {
      const height = viewport?.height ?? window.innerHeight;
      shell.style.setProperty('--chat-viewport-height', `${height}px`);
      shell.style.setProperty('--chat-viewport-top', `${viewport?.offsetTop ?? 0}px`);
      shell.toggleAttribute('data-chat-compact', height < 500);
    };
    fitViewport();
    viewport?.addEventListener('resize', fitViewport);
    viewport?.addEventListener('scroll', fitViewport, { passive: true });
    window.addEventListener('resize', fitViewport);
    return () => {
      viewport?.removeEventListener('resize', fitViewport);
      viewport?.removeEventListener('scroll', fitViewport);
      window.removeEventListener('resize', fitViewport);
    };
  }, [conversation]);

  useEffect(() => {
    if (previousPath.current === pathname) return;
    previousPath.current = pathname;
    const main = document.getElementById('main-content');
    const focusTitle = () => {
      const title = document.getElementById('page-title');
      title?.focus();
      return Boolean(title);
    };
    if (focusTitle() || !main) return;
    // A rota lazy ainda pode estar mostrando o fallback; transfere o foco após montar.
    const observer = new MutationObserver(() => { if (focusTitle()) observer.disconnect(); });
    observer.observe(main, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, [pathname]);

  const content = (
    <>
      {!conversation && <PullToRefresh key={pathname} />}
      <a className="skip-link" href="#main-content">Pular para o conteúdo</a>
      <div className={home ? 'home-masthead' : conversation ? 'chat-masthead' : undefined}>
        <header className={`app-header${home ? ' app-header--home' : ''}`}>
          <div className="app-header__inner">
            <Brand inverse />
          </div>
        </header>
        {home && <HomeHero />}
      </div>
      {!conversation && <MainNavigation />}<PushSafetyNotice />
      <main id="main-content" className={`page-container${home ? ' page-container--home' : ''}`} tabIndex={-1}><RouteBoundary key={pathname}><Suspense fallback={<LoadingState>Carregando página…</LoadingState>}><Outlet /></Suspense></RouteBoundary></main>
      {conversation && <MainNavigation />}
      <InstallInvitation /><PushInvitation />
      {new URLSearchParams(search).get('pwa-diagnostico') === '1' && <VersionDiagnostics />}
    </>
  );
  return conversation ? <div ref={viewportShell} className="chat-viewport">{content}</div> : content;
}
