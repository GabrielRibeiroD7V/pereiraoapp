import { useCallback, useEffect, useRef, useState } from 'react';
import { UserRound } from 'lucide-react';
import { useMarketplace } from './MarketplaceProvider';
import { usePublicQuery } from './usePublicQuery';
export function PublicImage({ businessId, path, alt, avatar = false, defer = false }: { businessId: string; path: string; alt: string; avatar?: boolean; defer?: boolean }) {
  const slot = useRef<HTMLSpanElement>(null);
  const [visible, setVisible] = useState(!defer || typeof IntersectionObserver === 'undefined');
  useEffect(() => {
    if (visible || !slot.current) return;
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) {
        setVisible(true);
        observer.disconnect();
      }
    }, { rootMargin: '160px' });
    observer.observe(slot.current);
    return () => observer.disconnect();
  }, [visible]);
  if (!visible) return <span ref={slot} className="public-avatar-fallback"><UserRound aria-hidden="true" /></span>;
  return <SignedPublicImage businessId={businessId} path={path} alt={alt} avatar={avatar} />;
}

function SignedPublicImage({ businessId, path, alt, avatar }: { businessId: string; path: string; alt: string; avatar: boolean }) {
  const repository = useMarketplace();
  const [failed, setFailed] = useState<string | null>(null);
  const retried = useRef<string | null>(null);
  const load = useCallback(() => repository ? repository.getImageUrl(businessId, path) : Promise.reject(new Error('Unavailable')), [repository, businessId, path]);
  const state = usePublicQuery(`public-image:${businessId}:${path}`, load, true, 240_000, { cacheScope: repository ?? undefined });
  if (!state.data || failed === state.data) return <span className={avatar ? 'public-avatar-fallback' : 'public-image-fallback'}>{avatar ? <UserRound aria-hidden="true" /> : state.loading ? 'Carregando imagem…' : 'Imagem indisponível'}</span>;
  return <img src={state.data} alt={alt} loading="eager" decoding="async" referrerPolicy="no-referrer" onError={() => {
    const key = `${businessId}:${path}`;
    if (retried.current !== key) { retried.current = key; state.retry(); }
    else setFailed(state.data!);
  }} />;
}
