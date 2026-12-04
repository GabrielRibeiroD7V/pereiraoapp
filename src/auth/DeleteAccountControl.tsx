import { useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { useNavigate } from 'react-router-dom';
import { Modal } from '../components/Modal';
import { invalidatePublicQueries } from '../marketplace/usePublicQuery';
import { useAuth } from './AuthProvider';

export function DeleteAccountControl() {
  const { session, gateway } = useAuth();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const busy = useRef(false);

  if (!session || !gateway?.deleteAccount) return null;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!gateway?.deleteAccount || busy.current) return;
    const password = new FormData(event.currentTarget).get('password');
    if (typeof password !== 'string' || !password) return;
    busy.current = true;
    setPending(true);
    setError('');
    try {
      await gateway.deleteAccount(password);
      invalidatePublicQueries();
      navigate('/', { replace: true, state: { accountDeleted: true } });
    } catch (cause) {
      const invalid = cause && typeof cause === 'object' && 'code' in cause && cause.code === 'invalid_credentials';
      setError(invalid ? 'Confira sua senha e tente novamente.' : 'Não foi possível concluir a exclusão. Tente novamente.');
    } finally {
      busy.current = false;
      setPending(false);
    }
  }

  return <section className="public-profile-section" aria-labelledby="delete-account-title">
    <h2 id="delete-account-title">Minha conta</h2>
    <button type="button" className="button button--secondary" onClick={() => { setError(''); setOpen(true); }}>Excluir minha conta</button>
    {open && <Modal title="Excluir conta permanentemente?" locked={pending} onClose={() => setOpen(false)}>
      <p>Você perderá o acesso à conta. Seu perfil pessoal, suas publicações pessoais e seus perfis profissionais exclusivos sairão do ar. Conversas compartilhadas e registros administrativos poderão ser preservados.</p>
      <form className="auth-form" onSubmit={submit} aria-busy={pending}>
        <label>Confirme sua senha <input name="password" type="password" autoComplete="current-password" required disabled={pending} /></label>
        {error && <p className="form-error" role="alert">{error}</p>}
        <div className="work-actions">
          <button type="button" className="button button--secondary" disabled={pending} onClick={() => setOpen(false)}>Cancelar</button>
          <button type="submit" className="button button--primary" disabled={pending}>{pending ? 'Excluindo…' : 'Excluir permanentemente'}</button>
        </div>
      </form>
    </Modal>}
  </section>;
}
