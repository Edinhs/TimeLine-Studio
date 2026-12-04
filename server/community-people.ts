import type { Express, Request } from 'express';
import type { AppState, CommunityPeoplePage, CommunityPerson, CommunityPersonIdentity, CommunityPersonProject, CommunityPersonProjectsPage, Plan, User } from '../shared/types.js';
import { identity } from './auth.js';
import { access, AppError } from './domain.js';
import type { Store } from './store.js';

const names = new Intl.Collator('pt-BR', { sensitivity: 'base' });
const normalize = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('pt-BR').trim();
const invalid = (message: string) => new AppError(422, 'validation', message);

function queryFields(req: Request, allowed: string[]) {
  if (Object.keys(req.query).some(name => !allowed.includes(name))) throw invalid('Filtro de consulta desconhecido.');
}

function stringQuery(req: Request, name: string, max = 250): string | undefined {
  const value = req.query[name];
  if (value === undefined) return undefined;
  if (typeof value !== 'string' || value.length > max) throw invalid(`Filtro ${name} inválido.`);
  return value.trim();
}

function pagination(req: Request, defaultSize: number) {
  const integer = (name: string, fallback: number, max = Number.MAX_SAFE_INTEGER) => {
    const value = stringQuery(req, name, 20);
    if (value === undefined) return fallback;
    const result = Number(value);
    if (!/^\d+$/.test(value) || !Number.isSafeInteger(result) || result < 1 || result > max) throw invalid(`${name} deve ser um inteiro entre 1 e ${max}.`);
    return result;
  };
  return { page: integer('page', 1), pageSize: integer('pageSize', defaultSize, 30) };
}

function personIdentity(user: User): CommunityPersonIdentity {
  return { id: user.id, name: user.name, department: user.department.trim() };
}

function projectPreview(plan: Plan): CommunityPersonProject {
  return { id: plan.id, name: plan.name, type: plan.type, classification: plan.classification, status: plan.status, updatedAt: plan.updatedAt, version: plan.version };
}

function visibleProjects(state: AppState, user: User) {
  // Pessoas is a view of already authorized plans. It grants no access and never advertises C4.
  return state.plans.filter(plan => plan.classification !== 'C4' && access(state, user, plan).canRead)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt) || a.id.localeCompare(b.id));
}

export function registerCommunityPeople(app: Express, store: Store) {
  app.get('/api/community/people', async (req, res) => {
    const { user } = identity(req);
    queryFields(req, ['q', 'department', 'sort', 'withProjects', 'page', 'pageSize']);
    const q = normalize(stringQuery(req, 'q') ?? ''), department = stringQuery(req, 'department');
    const sort = stringQuery(req, 'sort') ?? 'projects', withProjectsValue = stringQuery(req, 'withProjects');
    if (!['projects', 'name'].includes(sort)) throw invalid('Ordenação inválida: escolha projects ou name.');
    if (withProjectsValue !== undefined && !['true', '1', 'false', '0', ''].includes(withProjectsValue)) throw invalid('Filtro withProjects inválido.');
    const withProjects = withProjectsValue === 'true' || withProjectsValue === '1';
    const { page, pageSize } = pagination(req, 10);
    const result = await store.read((state): CommunityPeoplePage => {
      const byOwner = new Map<string, Plan[]>();
      for (const plan of visibleProjects(state, user)) {
        const projects = byOwner.get(plan.ownerId) ?? [];
        projects.push(plan); byOwner.set(plan.ownerId, projects);
      }
      const people: CommunityPerson[] = state.users.filter(person => (!q || normalize(person.name).includes(q)) && (!department || person.department.trim() === department))
        .map(person => {
          const projects = byOwner.get(person.id) ?? [];
          return { ...personIdentity(person), projectCount: projects.length, projects: projects.slice(0, 6).map(projectPreview) };
        }).filter(person => !withProjects || person.projectCount > 0)
        .sort((a, b) => (sort === 'projects' ? b.projectCount - a.projectCount : 0) || names.compare(a.name, b.name) || a.id.localeCompare(b.id));
      const departments = [...new Set(state.users.map(person => person.department.trim()).filter(Boolean))].sort(names.compare);
      return { people: people.slice((page - 1) * pageSize, page * pageSize), departments, total: people.length, page, pageSize };
    });
    res.json(result);
  });

  app.get('/api/community/people/:id/projects', async (req, res) => {
    const { user } = identity(req), personId = String(req.params.id);
    queryFields(req, ['q', 'page', 'pageSize']);
    const q = normalize(stringQuery(req, 'q') ?? ''), { page, pageSize } = pagination(req, 12);
    const result = await store.read((state): CommunityPersonProjectsPage => {
      const person = state.users.find(candidate => candidate.id === personId);
      if (!person) throw new AppError(404, 'not_found', 'Pessoa não encontrada.');
      const projects = visibleProjects(state, user).filter(plan => plan.ownerId === personId && (!q || normalize(plan.name).includes(q)));
      return { person: personIdentity(person), projects: projects.slice((page - 1) * pageSize, page * pageSize).map(projectPreview), total: projects.length, page, pageSize };
    });
    res.json(result);
  });
}
