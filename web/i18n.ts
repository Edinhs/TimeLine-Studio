import { catalog as shell } from './locales/shell';
import { catalog as planning } from './locales/planning';
import { catalog as controls } from './locales/risk-controls';
import { catalog as community } from './locales/risk-community';
import { catalog as presentation } from './locales/presentation';
import { catalog as operations } from './locales/operations';
import { catalog as core } from './locales/core';
import { catalog as about } from './locales/about';
import { catalog as assistantWorkflow } from './locales/assistant-workflow';
import { catalog as milestonePresets } from './locales/milestone-presets';
import { catalog as studio } from './locales/studio';

export type Locale = 'pt-BR' | 'en' | 'it';
export type TranslationCatalog = Record<string, readonly [string, string]>;
export const LANGUAGE_STORAGE_KEY = 'timeline-studio-language';
export const translations: TranslationCatalog = { ...shell, ...planning, ...controls, ...community, ...presentation, ...operations, ...core, ...about, ...assistantWorkflow, ...milestonePresets, ...studio,
  'Sobre': ['About', 'Informazioni'],
  'Salvando idioma no perfil…': ['Saving profile language…', 'Salvataggio della lingua del profilo…'],
  'Não foi possível salvar o idioma. A preferência anterior foi restaurada. Tente novamente.': ['Could not save the language. Your previous preference was restored. Please try again.', 'Impossibile salvare la lingua. La preferenza precedente è stata ripristinata. Riprova.'],
};
let selected: Locale | undefined;
const listeners = new Set<(locale: Locale) => void>();
export function isLocale(value: unknown): value is Locale { return value === 'pt-BR' || value === 'en' || value === 'it'; }
export function getLocale(): Locale {
  if (!selected) {
    let saved: string | null = null;
    try { saved = globalThis.localStorage?.getItem(LANGUAGE_STORAGE_KEY); } catch { /* Private/blocked storage: use Portuguese. */ }
    selected = isLocale(saved) ? saved : 'pt-BR';
  }
  return selected;
}
export function setLocale(locale: Locale): void {
  if (!isLocale(locale)) return;
  const previous = getLocale();
  selected = locale;
  try { globalThis.localStorage?.setItem(LANGUAGE_STORAGE_KEY, locale); } catch { /* In-memory preference remains usable. */ }
  if (previous !== locale) listeners.forEach(listener => listener(locale));
}
export function subscribeLocale(listener: (locale: Locale) => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
export function localeTag(): string { return { 'pt-BR': 'pt-BR', en: 'en-US', it: 'it-IT' }[getLocale()]; }
/** Only explicit UI copy belongs here. Never pass user-authored plan or slide content. */
export function t(source: string, params: readonly unknown[] = [], context?: string): string {
  return translate(getLocale(), source, params, context);
}
export function translate(locale: Locale, source: string, params: readonly unknown[] = [], context?: string): string {
  const key = source.trim();
  const pair = (context ? translations[`${context}:${key}`] : undefined) || translations[key];
  const translation = locale === 'pt-BR' ? undefined : pair?.[locale === 'en' ? 0 : 1];
  const text = translation === undefined ? source : source.slice(0, source.length - source.trimStart().length) + translation + source.slice(source.trimEnd().length);
  return text.replace(/\{(\d+)\}/g, (token, index: string) => Number(index) < params.length ? String(params[Number(index)] ?? '') : token);
}
