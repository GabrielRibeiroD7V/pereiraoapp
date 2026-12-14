import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '../auth/AuthProvider';
import { authErrorMessage, recoveryErrorMessage } from '../auth/errors';
import { PageHeader } from '../components/PageHeader';
import { safeReturnPath } from '../auth/returnPath';
import { clearAuthReturn, readAuthReturn } from '../auth/flowState';

export function AuthCallbackPage() {
  const { gateway } = useAuth();
  const [params] = useSearchParams();
  const location = useLocation();
  const code = params.get('code');
  const recovery = params.get('flow') === 'recovery';
  const tokenHash = !recovery && params.get('type') === 'email' ? params.get('token_hash') : null;
  const flowId = params.get('flow_id') ?? undefined;
  const fragment = new URLSearchParams(location.hash.slice(1));
  const recoveryToken = recovery && !code && fragment.get('type') === 'recovery' ? fragment.get('token_hash') : null;
  const [confirming, setConfirming] = useState(false);
  const inFlight = useRef(false);
  const [next] = useState(() => params.has('next') ? safeReturnPath(params.get('next')) : readAuthReturn());
  const [error, setError] = useState<string | null>(null);
  const navigate = useNavigate();
  useEffect(() => { if (recoveryToken) setError(null); }, [recoveryToken]);
  useEffect(() => {
    let live = true;
    if (!gateway || (!code && !tokenHash)) return;
    const completion = tokenHash && gateway.confirmSignup
      ? gateway.confirmSignup(tokenHash)
      : code ? (recovery || flowId ? gateway.completeCallback(code, { recovery, flowId }) : gateway.completeCallback(code))
        : Promise.reject({ code: 'otp_expired' });
    void completion.then(() => {
      if (live) {
        clearAuthReturn();
        if (recovery) {
          navigate(`/redefinir-senha?${new URLSearchParams({ next })}`, { replace: true });
        } else if (next === '/conta' || next === '/') {
          navigate('/', { replace: true, state: { emailConfirmed: true } });
        } else {
          navigate(next, { replace: true });
        }
      }
    }).catch((cause: unknown) => { if (live) setError(recovery ? recoveryErrorMessage(cause) : authErrorMessage(cause)); });
    return () => { live = false; };
  }, [gateway, code, tokenHash, recovery, flowId, next, navigate]);

  async function confirmRecovery() {
    if (!gateway?.confirmRecovery || !recoveryToken || inFlight.current) return;
    inFlight.current = true;
    setConfirming(true);
    setError(null);
    try {
      await gateway.confirmRecovery(recoveryToken);
      clearAuthReturn();
      navigate(`/redefinir-senha?${new URLSearchParams({ next })}`, { replace: true });
    } catch (cause) {
      const code = typeof cause === 'object' && cause !== null && 'code' in cause ? cause.code : null;
      if (code === 'otp_expired' || code === 'validation_failed' || code === 'recovery_session_missing') {
        navigate('/auth/retorno?flow=recovery', { replace: true });
      }
      setError(recoveryErrorMessage(cause));
    } finally {
      inFlight.current = false;
      setConfirming(false);
    }
  }

  const message = error ?? (!gateway ? 'O acesso à conta ainda está sendo preparado.' :
    !code && !tokenHash && !recoveryToken ? authErrorMessage({ code: recovery ? 'invalid_recovery_link' : 'otp_expired' }) : null);
  const canConfirm = Boolean(recoveryToken && gateway?.confirmRecovery);
  const retryPath = '/recuperar-senha?' + new URLSearchParams({ next });
  return <div className="auth-page">
    <PageHeader title={recovery ? 'Recuperar senha' : 'Confirmar acesso'} />
    {message && <><p role="alert" className="form-error">{message}</p>
      {recovery ? <Link className="button button--secondary" to={retryPath}>Solicitar novo link</Link>
         : <Link className="button button--primary" to={'/entrar?' + new URLSearchParams({ next })}>Entrar no Pereirão</Link>}
    </>}
    {canConfirm ? <>
      <p>Confirme a recuperação para definir sua nova senha.</p>
      <button type="button" className="button button--primary" disabled={confirming} onClick={() => void confirmRecovery()}>
        {confirming ? 'Validando link…' : 'Continuar para redefinir senha'}
      </button>
    </> : !message && <p role="status">Confirmando seu acesso…</p>}
  </div>;
}
