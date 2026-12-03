import type { Location } from '../businessPresence/model';
import type { WorkingHours } from '../hours/model';
import type { Presentation } from '../presentation/model';
import type { Checkpoint } from './checkpoint';
import type { RegistrationInput } from './types';

export interface RegistrationBackup {
  input: RegistrationInput;
  step: number;
  hours: WorkingHours;
  attendance: Location | null;
  presentation: Presentation;
  presentationDirty: boolean;
  checkpoint: Checkpoint | null;
}

export interface RegistrationBackupRepository {
  read(uid: string): Promise<RegistrationBackup | null>;
  save(uid: string, value: RegistrationBackup): Promise<void>;
  clear(uid: string): Promise<void>;
}
