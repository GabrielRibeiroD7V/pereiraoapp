import { useId, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Ellipsis, Flag } from 'lucide-react';
import { useAuth } from '../auth/AuthProvider';
import { supabase } from '../lib/supabase';
import { Modal } from './Modal';

export function ReportContent({ kind, id }: { kind: 'business' | 'post' | 'personal_post'; id: string }) {
  const { session } = useAuth();
  const location = useLocation();
  const menuId = useId();
  const trigger = useRef<HTMLButtonElement>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState('');

  function closeMenu() {
    trigger.current?.focus();
    setMenuOpen(false);
  }

  async function report() {
    if (!supabase) {
      setMessage('Indisponível neste momento.');
      return;
    }
    setPending(true);
    try {
      const { error } = await supabase.rpc('report_content', { kind, target: id, reason: reason.trim() });
      if (error) throw error;
      setMessage('Denúncia registrada.');
    } catch {
      setMessage('Não foi possível enviar. Confirme seu e-mail e tente novamente mais tarde.');
    } finally {
      setPending(false);
    }
  }

  return <>
    <div className="content-options"
      onBlur={event => {
        if (!event.currentTarget.contains(event.relatedTarget)) setMenuOpen(false);
      }}
      onKeyDown={event => {
        if (event.key === 'Escape' && menuOpen) {
          event.stopPropagation();
          closeMenu();
        }
      }}>
      <button ref={trigger} type="button" className="content-options__trigger" aria-label="Mais opções"
        aria-expanded={menuOpen} aria-controls={menuId} onClick={() => {
          trigger.current?.focus();
          setMenuOpen(value => !value);
        }}>
        <Ellipsis aria-hidden="true" />
      </button>
      <div id={menuId} hidden={!menuOpen}>
        {session
          ? <button type="button" className="content-options__report" aria-haspopup="dialog" onClick={() => { closeMenu(); setOpen(true); }}>
            <Flag size={16} aria-hidden="true" />Denunciar conteúdo
          </button>
          : <Link className="content-options__report" to={`/entrar?next=${encodeURIComponent(location.pathname + location.search)}`}>
            <Flag size={16} aria-hidden="true" />Entrar para denunciar conteúdo
          </Link>}
      </div>
    </div>
    {open && <Modal title="Denunciar conteúdo" locked={pending} onClose={() => setOpen(false)}>
      <p>A denúncia será analisada pela moderação. Não inclua dados pessoais desnecessários.</p>
      <label>Motivo<textarea value={reason} onChange={event => setReason(event.target.value)} maxLength={1000} /></label>
      {message && <p role="status">{message}</p>}
      <button type="button" className="button button--primary" disabled={pending || reason.trim().length < 10} onClick={() => void report()}>
        Enviar denúncia
      </button>
    </Modal>}
  </>;
}
