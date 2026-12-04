import { useEffect, useRef, useState } from 'react';
import type { User } from '../shared/types';
import type { UserPreferences } from '../shared/locale';
import { getLocale, isLocale, subscribeLocale, t } from './i18n';
import { saveUserLanguage } from './user-language';

export function LanguageSelector({ user, onSaved, onError }: { user?: User; onSaved?: (userId: string, preferences: UserPreferences) => void; onError?: (text: string) => void }) {
  const [locale, update] = useState(getLocale);
  const [saving, setSaving] = useState(false);
  const request = useRef<symbol | undefined>(undefined);
  useEffect(() => subscribeLocale(update), []);
  useEffect(() => { request.current = undefined; setSaving(false); return () => { request.current = undefined; }; }, [user?.id]);
  return <label className="language-selector"><span>{t('Idioma')}</span><select aria-label={t('Idioma da interface')} aria-busy={saving} disabled={!user || saving} value={locale} onChange={async event => {
    const value = event.target.value;
    if (!user || request.current || !isLocale(value)) return;
    const token = Symbol('selector-request'); request.current = token; setSaving(true);
    try { const preferences = await saveUserLanguage(user.id, value); if (preferences && request.current === token) onSaved?.(user.id, preferences); }
    catch { if (request.current === token) onError?.(t('Não foi possível salvar o idioma. A preferência anterior foi restaurada. Tente novamente.')); }
    finally { if (request.current === token) { request.current = undefined; setSaving(false); } }
  }}>
    <option value="pt-BR" lang="pt-BR">Português</option><option value="en" lang="en">English</option><option value="it" lang="it">Italiano</option>
  </select><span className="sr-only" role="status">{saving ? t('Salvando idioma no perfil…') : ''}</span></label>;
}
