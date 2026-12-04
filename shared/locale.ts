export const LANGUAGES = ['pt-BR', 'en', 'it'] as const;
export type Locale = typeof LANGUAGES[number];
export interface UserPreferences { language: Locale }
export function isLocale(value: unknown): value is Locale { return value === 'pt-BR' || value === 'en' || value === 'it'; }
export function userLocale(preferences?: Partial<UserPreferences>): Locale { return isLocale(preferences?.language) ? preferences.language : 'pt-BR'; }
export function languageTag(locale: Locale): string { return { 'pt-BR': 'pt-BR', en: 'en-US', it: 'it-IT' }[locale]; }
