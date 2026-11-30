import { useEffect, useState } from 'react';

import { INSTALL_DELAY_MS } from './installPolicy';

/** Apenas uma preferência local de interface; não lê sessão, tokens ou dados pessoais. */
export function useInstallOpportunity(pathname: string, visit = 0) {
  const publicPage = pathname === "/conta" || pathname === '/mensagens' || /^\/conta\/profissional\/[^/]+\/perfil$/.test(pathname) || pathname === '/' || pathname === '/buscar' || pathname.startsWith('/prestadores/') || pathname.startsWith('/trabalhos/');
  const [readyVisit, setReadyVisit] = useState<number|null>(null);
  const [obstructed, setObstructed] = useState(false);
  useEffect(() => {
    setReadyVisit(null);
    if (!publicPage) return;
    const timer = window.setTimeout(() => setReadyVisit(visit), INSTALL_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [publicPage, visit]);
  useEffect(() => {
    let importantUntil=0, idle: ReturnType<typeof setTimeout> | undefined;
    const check = (event?:Event) => {
      const active = document.activeElement;
      const editing = active?.matches('input,textarea,select,[contenteditable=true]') ?? false;
      const actionFocused = Boolean(active?.matches('button,a') && active.closest('main') && !active.closest('.pwa-install'));
      if(event?.type==='focusin' && actionFocused){importantUntil=Date.now()+3000;clearTimeout(idle);idle=setTimeout(check,3001);}
      const importantAction = actionFocused && Date.now()<importantUntil;
      const viewport = window.visualViewport;
      const keyboard = Boolean(viewport && window.innerHeight - viewport.height > 150);
      const overlay = [...document.querySelectorAll('dialog[open], [role="dialog"], [aria-busy="true"]')].some(node => !node.closest(".pwa-install-help"));
      setObstructed(editing || importantAction || keyboard || overlay || document.visibilityState === "hidden");
    };
    check();
    const observer = new MutationObserver(()=>check());
    observer.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["open", "aria-busy"] });
    document.addEventListener("visibilitychange", check);
    document.addEventListener('focusin', check);
    document.addEventListener('focusout', check);
    window.visualViewport?.addEventListener('resize', check);
    return () => {
      clearTimeout(idle);observer.disconnect();
      document.removeEventListener("visibilitychange", check);
      document.removeEventListener('focusin', check);
      document.removeEventListener('focusout', check);
      window.visualViewport?.removeEventListener('resize', check);
    };
  }, []);
  return publicPage && readyVisit === visit && !obstructed;
}
