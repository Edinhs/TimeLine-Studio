import type { User } from '../shared/types';
import { isLocale, userLocale, type Locale, type UserPreferences } from '../shared/locale';
import { patch } from './api';
import { getLocale, setLocale } from './i18n';

let activeUserId: string | undefined;
let pending: { userId: string; token: symbol } | undefined;

/** The authenticated profile is authoritative; browser storage is only a boot cache. */
export function activateUserLanguage(user: User): void {
  const changedUser = activeUserId !== user.id;
  activeUserId = user.id;
  if (changedUser) pending = undefined;
  if (changedUser || pending?.userId !== user.id) setLocale(userLocale(user.preferences));
}

export async function saveUserLanguage(userId: string, language: Locale): Promise<UserPreferences | undefined> {
  if (activeUserId !== userId || !isLocale(language)) throw new Error('Inactive language profile');
  const previous = getLocale(), token = Symbol('language-request');
  pending = { userId, token };
  setLocale(language);
  try {
    const result = await patch<{ preferences: UserPreferences }>('/me/preferences', { language });
    if (!isLocale(result.preferences?.language) || result.preferences.language !== language) throw new Error('Invalid language response');
    if (activeUserId !== userId || pending?.token !== token) return;
    setLocale(result.preferences.language);
    return result.preferences;
  } catch (error) {
    if (activeUserId === userId && pending?.token === token) setLocale(previous);
    throw error;
  } finally {
    if (pending?.token === token) pending = undefined;
  }
}
