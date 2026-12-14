export interface AuthSession {
  pushSessionId?: string;
  user: { id: string; email: string | null; displayName: string };
}
export interface PersonalProfile { displayName: string; avatarUrl: string | null }
export type AuthListener = (session: AuthSession | null) => void;
export interface AuthGateway {
  getProfile?(): Promise<PersonalProfile>;
  updateProfile?(displayName: string): Promise<void>;
  getSession(): Promise<AuthSession | null>;
  subscribe(listener: AuthListener): () => void;
  signIn(email: string, password: string): Promise<void>;
  signUp(email: string, password: string, displayName: string, next?: string): Promise<{ confirmationRequired: boolean }>;
  requestReset(email: string, next?: string): Promise<void>;
  updatePassword(password: string): Promise<void>;
  deleteAccount?(password: string): Promise<void>;
  signOut(): Promise<void>;
  completeCallback(code: string, options?: { recovery: boolean; flowId?: string }): Promise<void>;
  confirmRecovery?(tokenHash: string): Promise<void>;
  hasRecoverySession?(session: AuthSession | null): boolean;
  endRecoverySession?(): Promise<void>;
  confirmSignup?(tokenHash: string): Promise<void>;
}
