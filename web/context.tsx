import { t } from './i18n';
import { createContext, useContext } from 'react';
import type { Bootstrap } from '../shared/types';
export type Route = { page: 'home' | 'management' | 'risks' | 'community' | 'programs' | 'library' | 'presentation' | 'imports' | 'knowledge' | 'tasks' | 'notifications' | 'audit' | 'plan' | 'program' | 'about'; id?: string; tab?: string };

export function routePlanId(route: Route): string | undefined {
  return route.page === 'plan' || route.page === 'presentation' ? route.id || undefined : undefined;
}
export function samePlanWorkspace(current: Route, next: Route): boolean {
  const id = routePlanId(current);
  return !!id && id === routePlanId(next);
}
export function isPresentationRoute(route: Route): boolean {
  return route.page === 'presentation' || route.page === 'plan' && (route.tab === 'presentation' || route.tab === 'opr');
}
export function activeNavigationPage(route: Route): Route['page'] {
  if (isPresentationRoute(route)) return 'presentation';
  if (route.page === 'plan') return 'library';
  if (route.page === 'program' || route.page === 'management') return 'programs';
  return route.page;
}
export interface AppContextValue { data: Bootstrap; refresh: () => Promise<void>; navigate: (route: Route) => boolean; notify: (text: string, kind?: 'success' | 'error') => void; createPlan: (programId?: string) => void; importFile: () => void; ask: (planId?: string) => void }
export const AppContext = createContext<AppContextValue | null>(null);
export function useApp() { const context = useContext(AppContext); if (!context) throw new Error(t('Contexto da aplicação ausente.')); return context; }
