import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from './AuthProvider';

import { safeReturnPath } from './returnPath';
export { safeReturnPath } from './returnPath';

export function RequireAuth({ loginPath = "/entrar" }: { loginPath?: string }) {
  const { session, loading, error } = useAuth();
  const { pathname } = useLocation();
  if (loading) return <p role="status">Verificando sua sessão…</p>;
  if (error) return <p role="alert">{error} Recarregue a página para tentar novamente.</p>;
  if (!session) return <Navigate to={`${loginPath}?${new URLSearchParams({ next: safeReturnPath(pathname) })}`} replace />;
  // Drop private component state on account changes; keep forms on same-user refresh.
  return <Outlet key={session.user.id} />;
}
