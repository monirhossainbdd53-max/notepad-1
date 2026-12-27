import { UserAccount } from '../types/notes';
import { APP_CONFIG } from '../config/appConfig';

export const ADMIN_EMAIL = APP_CONFIG.adminEmail;

export type FirestoreSyncState = 'synced' | 'loading' | 'error' | 'unconfigured';

export function isAdminAccount(
  account: Pick<UserAccount, 'email' | 'isGuest' | 'emailVerified'>
): boolean {
  return (
    account.isGuest === false &&
    account.emailVerified === true &&
    account.email.trim().toLowerCase() === ADMIN_EMAIL
  );
}
