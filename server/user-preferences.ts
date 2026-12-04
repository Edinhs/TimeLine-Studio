import type { Express } from 'express';
import { isLocale, userLocale, type UserPreferences } from '../shared/locale.js';
import type { AppState, User } from '../shared/types.js';
import { identity } from './auth.js';
import { AppError } from './domain.js';
import type { Store } from './store.js';

function currentUser(state: AppState, userId: string): User {
  const user = state.users.find(candidate => candidate.id === userId);
  if (!user) throw new AppError(401, 'unauthenticated', 'Usuário autenticado não está disponível.');
  return user;
}

function parsePreferences(body: unknown): UserPreferences {
  if (!body || typeof body !== 'object' || Array.isArray(body)
    || Object.keys(body).length !== 1 || !Object.hasOwn(body, 'language')
    || !isLocale((body as Record<string, unknown>).language)) {
    throw new AppError(422, 'validation', 'Informe somente language: pt-BR, en ou it.');
  }
  return { language: (body as UserPreferences).language };
}

/** Register after the app's origin, JSON and authentication middleware. */
export function registerUserPreferences(app: Express, store: Store): void {
  app.get('/api/me/preferences', async (req, res) => {
    const { user } = identity(req);
    const preferences = await store.read(state => ({ language: userLocale(currentUser(state, user.id).preferences) }));
    res.json({ preferences });
  });

  app.patch('/api/me/preferences', async (req, res) => {
    const { user } = identity(req), input = parsePreferences(req.body);
    const preferences = await store.transact(state => {
      const current = currentUser(state, user.id);
      current.preferences = input;
      return current.preferences;
    });
    res.json({ preferences });
  });
}
