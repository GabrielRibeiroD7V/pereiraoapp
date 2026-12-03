import { useCallback, useEffect, useRef, useState } from 'react';
import type { RegistrationBackup, RegistrationBackupRepository } from './registrationBackup';

export function useRegistrationBackup(uid: string, repository?: RegistrationBackupRepository) {
  const lastSaved = useRef('');
  const queued = useRef('');
  const queue = useRef(Promise.resolve());
  const closed = useRef(false);
  const [status, setStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');

  const initialize = useCallback((value: RegistrationBackup, restored: boolean, pending = false) => {
    lastSaved.current = pending ? '' : JSON.stringify(value);
    setStatus(restored && !pending ? 'saved' : 'idle');
  }, []);

  const persist = useCallback((value: RegistrationBackup) => {
    if (!repository || !uid || closed.current) return;
    const payload = JSON.stringify(value);
    if (payload === queued.current || (!queued.current && payload === lastSaved.current)) return;
    queued.current = payload;
    setStatus('saving');
    queue.current = queue.current.then(async () => {
      if (queued.current !== payload) return;
      try {
        await repository.save(uid, value);
        lastSaved.current = payload;
        if (queued.current === payload) setStatus('saved');
      } catch {
        if (queued.current === payload) setStatus('error');
      } finally {
        if (queued.current === payload) queued.current = '';
      }
    });
  }, [repository, uid]);

  const finish = useCallback(async () => {
    closed.current = true;
    await queue.current;
    if (repository && uid) await repository.clear(uid);
  }, [repository, uid]);

  const hasUnsavedChanges = useCallback((value: RegistrationBackup) => (
    Boolean(repository && uid && !closed.current && JSON.stringify(value) !== lastSaved.current)
  ), [repository, uid]);

  return { initialize, persist, finish, status, hasUnsavedChanges };
}

export function useRegistrationBackupAutosave(
  snapshot: RegistrationBackup | null,
  persist: (value: RegistrationBackup) => void,
  hasUnsavedChanges: (value: RegistrationBackup) => boolean,
) {
  const latest = useRef(snapshot);
  useEffect(() => { latest.current = snapshot; }, [snapshot]);
  useEffect(() => () => { if (latest.current) persist(latest.current); }, [persist]);
  useEffect(() => {
    if (!snapshot) return;
    const flush = () => persist(snapshot);
    const onVisibility = () => { if (document.visibilityState === 'hidden') flush(); };
    const beforeUnload = (event: BeforeUnloadEvent) => {
      if (!hasUnsavedChanges(snapshot)) return;
      flush();
      event.preventDefault();
      event.returnValue = '';
    };
    const timer = setTimeout(flush, 450);
    window.addEventListener('beforeunload', beforeUnload);
    window.addEventListener('pagehide', flush);
    window.addEventListener('online', flush);
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('beforeunload', beforeUnload);
      window.removeEventListener('pagehide', flush);
      window.removeEventListener('online', flush);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [snapshot, persist, hasUnsavedChanges]);
}
