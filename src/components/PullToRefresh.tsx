import { useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import { invalidatePublicQueries } from '../marketplace/usePublicQuery';

const threshold = 72;
const editable = 'input, textarea, select, [contenteditable]';
const controls = `form, a, button, label, summary, [role="button"], [role="tab"], ${editable}`;

export function PullToRefresh() {
  const [distance, setDistance] = useState(0);
  const [refreshing, setRefreshing] = useState(false);

  useEffect(() => {
    let start: { x: number; y: number } | null = null;
    let pulled = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;

    function clear() {
      start = null;
      pulled = 0;
      setDistance(0);
    }

    function touchStart(event: TouchEvent) {
      if (start) clear();
      const touch = event.touches[0];
      const target = event.target;
      if (timer || !touch || event.touches.length !== 1 || window.scrollY > 0 ||
        document.querySelector('dialog[open], [aria-modal="true"]') ||
        !(target instanceof Element) || target.closest(controls) || document.activeElement?.matches(editable)) return;
      for (let node: Element | null = target; node && node !== document.body; node = node.parentElement) {
        if (node.scrollHeight > node.clientHeight && /^(auto|scroll)$/.test(getComputedStyle(node).overflowY)) return;
      }
      start = { x: touch.clientX, y: touch.clientY };
    }

    function touchMove(event: TouchEvent) {
      if (!start) return;
      const touch = event.touches[0];
      if (!touch || event.touches.length !== 1 || window.scrollY > 0) {
        clear();
        return;
      }
      const down = touch.clientY - start.y;
      const across = Math.abs(touch.clientX - start.x);
      if (down < -8 || (across > 12 && across > down)) {
        clear();
        return;
      }
      if (down < 10) return;
      if (event.cancelable) event.preventDefault();
      pulled = Math.min(112, down * .7);
      setDistance(pulled);
    }

    function touchEnd() {
      const shouldRefresh = pulled >= threshold;
      clear();
      if (!shouldRefresh) return;
      setRefreshing(true);
      invalidatePublicQueries();
      timer = setTimeout(() => {
        setRefreshing(false);
        timer = undefined;
      }, 850);
    }

    window.addEventListener('touchstart', touchStart, { passive: true });
    window.addEventListener('touchmove', touchMove, { passive: false });
    window.addEventListener('touchend', touchEnd);
    window.addEventListener('touchcancel', clear);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('touchstart', touchStart);
      window.removeEventListener('touchmove', touchMove);
      window.removeEventListener('touchend', touchEnd);
      window.removeEventListener('touchcancel', clear);
    };
  }, []);

  if (!refreshing && distance < 12) return null;
  return <div className="pull-refresh" style={{ top: distance || 36 }} role={refreshing ? 'status' : undefined}>
    <RefreshCw size={20} aria-hidden="true" className={refreshing ? 'pull-refresh__spinner' : undefined} />
    {refreshing && <span className="sr-only">Atualizando conteúdo…</span>}
  </div>;
}
