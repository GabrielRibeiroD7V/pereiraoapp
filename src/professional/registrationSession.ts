import type { RegistrationBackup } from './registrationBackup';
import type { ProfessionalCatalog } from './types';

const key = (uid: string) => `pereirao:registration-session:v1:${uid}`;
// A cópia offline fica nesta sessão da aba e é removida após a publicação.
type RegistrationSession = { backup: RegistrationBackup; catalog: ProfessionalCatalog; pending: boolean };

export function readRegistrationSession(uid: string): RegistrationSession | null {
  if (!uid) return null;
  try {
    const value = JSON.parse(sessionStorage.getItem(key(uid)) ?? 'null') as RegistrationSession | null;
    return value?.backup?.input && Array.isArray(value.catalog?.cities) && Array.isArray(value.catalog.categories) ? value : null;
  } catch { return null; }
}

export function writeRegistrationSession(uid: string, value: RegistrationSession): boolean {
  if (!uid) return false;
  try {
    sessionStorage.setItem(key(uid), JSON.stringify(value));
    return true;
  } catch { return false; }
}

export function clearRegistrationSession(uid: string) {
  try { if (uid) sessionStorage.removeItem(key(uid)); } catch { /* Storage can be unavailable. */ }
}
