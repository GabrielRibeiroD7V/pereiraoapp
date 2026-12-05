import { useEffect, useId, useRef, useState } from 'react';

export function WorkCaption({ description, title }: { description: string; title: string }) {
  const caption = useRef<HTMLParagraphElement>(null);
  const captionId = useId();
  const [expanded, setExpanded] = useState(false);
  const [overflow, setOverflow] = useState(false);
  const hasCaption = Boolean(description.trim());

  useEffect(() => {
    const element = caption.current;
    if (!element || expanded) return;
    const measure = () => setOverflow(element.scrollHeight > element.clientHeight + 1);
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [description, expanded, hasCaption]);

  if (!hasCaption) return null;

  return <div className="work-caption">
    <p ref={caption} id={captionId} className={expanded ? undefined : 'work-caption__excerpt'}>{description}</p>
    {(overflow || expanded) && <button type="button" className="work-caption__toggle" aria-expanded={expanded}
      aria-controls={captionId} aria-label={(expanded ? 'Recolher legenda' : 'Expandir legenda') + (title ? ` de ${title}` : '')}
      onClick={() => setExpanded(value => !value)}>
      {expanded ? 'Menos' : 'Mais'}
    </button>}
  </div>;
}
