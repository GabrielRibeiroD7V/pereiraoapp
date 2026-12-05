export function Pagination({ page, hasNext, onChange, label, buttonLabels }: {
  page: number; hasNext: boolean; onChange: (page: number) => void; label: string;
  buttonLabels?: { previous: string; next: string };
}) {
  if (page === 1 && !hasNext) return null;
  return <div className="public-pagination" role="group" aria-label={`Paginação de ${label}`}>
    <button type="button" className="button button--secondary" aria-label={buttonLabels?.previous ?? `Anterior — ${label}`} disabled={page === 1} onClick={() => onChange(page - 1)}>{buttonLabels?.previous ?? 'Anterior'}</button>
    <span aria-live="polite">Página {page}</span>
    <button type="button" className="button button--secondary" aria-label={buttonLabels?.next ?? `Próxima — ${label}`} disabled={!hasNext} onClick={() => onChange(page + 1)}>{buttonLabels?.next ?? 'Próxima'}</button>
  </div>;
}
