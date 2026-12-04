import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { isValidElement, type ReactElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ts from 'typescript';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { demoSeed } from '../fixtures/demo-seed';
import type { Bootstrap } from '../../shared/types';
import type { AppContextValue } from '../../web/context';
import { AboutPage } from '../../web/about';
import { catalog } from '../../web/locales/about';
import { getLocale, setLocale, t, translations, type Locale } from '../../web/i18n';

const app = vi.hoisted(() => ({ current: null as AppContextValue | null }));
vi.mock('../../web/context', async original => ({
  ...await original<typeof import('../../web/context')>(),
  useApp: () => app.current!,
}));

type Element = ReactElement<Record<string, any>>;
function elements(node: ReactNode): Element[] {
  if (Array.isArray(node)) return node.flatMap(elements);
  if (!isValidElement(node)) return [];
  const element = node as Element;
  return [element, ...elements(element.props.children)];
}
function text(node: ReactNode): string {
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(text).join('');
  return isValidElement(node) ? text((node as Element).props.children) : '';
}
function freeze<T>(value: T): T {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    Object.freeze(value);
    Object.values(value).forEach(freeze);
  }
  return value;
}
function fixture(demo = true): Bootstrap {
  const seed = demoSeed();
  return { ...seed, user: seed.users[0], incompleteCoverage: false, capabilities: { demo, storage: 'sqlite', ai: { enabled: false, mode: 'rules-only' }, visualImport: false, leaseSeconds: 120, maxUploadBytes: 1000000, warnings: [] } };
}
let context: AppContextValue;
let before: Bootstrap;
const fetch = vi.fn();

beforeEach(() => {
  const data = fixture(); before = structuredClone(data);
  context = { data: freeze(data), navigate: vi.fn(() => true), ask: vi.fn(), refresh: vi.fn(), notify: vi.fn(), createPlan: vi.fn(), importFile: vi.fn() };
  app.current = context;
  fetch.mockReset(); vi.stubGlobal('fetch', fetch);
  vi.stubGlobal('localStorage', { getItem: vi.fn(), setItem: vi.fn() });
  setLocale('pt-BR');
});
afterEach(() => {
  setLocale('pt-BR');
  vi.unstubAllGlobals();
});

const languages: readonly Locale[] = ['pt-BR', 'en', 'it'];
const destinations = [
  ['Abrir planos', 'library'], ['Abrir programas', 'programs'], ['Abrir gestão de riscos', 'risks'],
  ['Abrir apresentações', 'presentation'], ['Abrir importações', 'imports'], ['Abrir base de conhecimento', 'knowledge'],
] as const;

describe('Sobre: orientação trilingue e ações reais sem gravação', () => {
  it.each(languages)('renderiza o guia completo em %s preservando marca e autoria', locale => {
    setLocale(locale);
    const tree = AboutPage(), html = renderToStaticMarkup(tree);
    const copy = text(tree);
    for (const source of ['Sobre o {0}', 'Guia de uso', 'Idiomas e perfil', 'Assistente com revisão humana', 'Documentação e limites do ambiente']) {
      expect(copy).toContain(t(source, ['TimeLine Studio']));
    }
    const nodes = elements(tree);
    expect(nodes.filter(node => node.type === 'h1')).toHaveLength(1);
    expect(nodes.filter(node => node.type === 'li')).toHaveLength(6);
    expect(html).toContain('STELLANTIS'); expect(html).toContain('TimeLine Studio');
    expect(html).toContain('Ederson Siqueira dos Santos'); expect(html).toContain('One Page Report');
    expect(html).toContain('PPTX'); expect(html).toContain('SharePoint'); expect(html).toContain('ATHENA');
    // Every rendered text, including nested shortcut copy, is explicitly localized.
    for (const [source, pair] of Object.entries(catalog)) {
      if (!source.includes('{') && copy.includes(source) && locale !== 'pt-BR') {
        expect(pair[locale === 'en' ? 0 : 1]).toBe(source);
      }
    }
    expect(context.navigate).not.toHaveBeenCalled(); expect(context.ask).not.toHaveBeenCalled();
    expect(context.data).toEqual(before); expect(fetch).not.toHaveBeenCalled();
  });

  it.each(languages)('aciona as seis rotas suportadas e o assistente em %s sem salvar', locale => {
    setLocale(locale);
    const buttons = elements(AboutPage()).filter(node => node.type === 'button');
    for (const [label, page] of destinations) {
      const button = buttons.find(node => text(node.props.children).startsWith(t(label)));
      expect(button, label).toBeDefined(); button!.props.onClick();
      expect(context.navigate).toHaveBeenLastCalledWith({ page });
    }
    buttons.find(node => text(node.props.children) === t('Consultar orientações e referências'))!.props.onClick();
    expect(context.navigate).toHaveBeenLastCalledWith({ page: 'knowledge' });
    expect(context.navigate).toHaveBeenCalledTimes(7);
    buttons.find(node => text(node.props.children) === t('Pedir ajuda ao assistente'))!.props.onClick();
    expect(context.ask).toHaveBeenCalledExactlyOnceWith();
    for (const callback of [context.createPlan, context.importFile, context.refresh, context.notify]) expect(callback).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled(); expect(context.data).toEqual(before);
  });

  it('respeita a recusa da navegação sem escrever diretamente no hash ou no armazenamento', () => {
    const location = freeze({ hash: '#/about' }); vi.stubGlobal('location', location);
    vi.mocked(context.navigate).mockReturnValue(false);
    const storage = globalThis.localStorage;
    vi.mocked(storage.setItem).mockClear();
    const button = elements(AboutPage()).find(node => node.type === 'button' && text(node.props.children).startsWith(t('Abrir planos')))!;
    expect(() => button.props.onClick()).not.toThrow();
    expect(context.navigate).toHaveBeenCalledExactlyOnceWith({ page: 'library' });
    expect(location.hash).toBe('#/about'); expect(storage.setItem).not.toHaveBeenCalled();
    expect(context.data).toEqual(before); expect(fetch).not.toHaveBeenCalled();
  });

  it.each(languages)('descreve ambiente não demonstrativo sem afirmar produção homologada em %s', locale => {
    context.data = freeze(fixture(false)); setLocale(locale);
    const copy = text(AboutPage());
    expect(copy).toContain(t('A disponibilidade de recursos depende da configuração e das permissões deste ambiente.'));
    expect(copy).not.toContain(t('Você está no ambiente de demonstração, com dados demonstrativos.'));
    expect(copy).toContain(t('A demonstração local permite explorar o fluxo do software. Uso em produção exige identidade real, permissões, persistência e recuperação verificadas, além da homologação das integrações no ambiente corporativo.'));
  });

  it('troca o idioma do guia sem alterar planos, conteúdo autoral, versão ou preferência do usuário', () => {
    const original = context.data.plans[0];
    const authorContent = original.document.components.map(component => component.name);
    for (const locale of languages) {
      setLocale(locale); AboutPage(); expect(getLocale()).toBe(locale);
      expect(context.data.plans[0].version).toBe(original.version);
      expect(context.data.plans[0].document.components.map(component => component.name)).toEqual(authorContent);
      expect(context.data.user.preferences).toEqual(before.user.preferences);
    }
    expect(context.data).toEqual(before); expect(context.navigate).not.toHaveBeenCalled();
    expect(context.refresh).not.toHaveBeenCalled(); expect(fetch).not.toHaveBeenCalled();
  });

  it('cobre todas as chamadas t da página por AST e proíbe cópia JSX literal', () => {
    const source = ts.createSourceFile('about.tsx', readFileSync(resolve('web/about.tsx'), 'utf8'), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    const missing: string[] = [], raw: string[] = [];
    let translatedCalls = 0;
    const visit = (node: ts.Node) => {
      if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === 't') {
        const key = node.arguments[0];
        expect(key && ts.isStringLiteralLike(key)).toBe(true);
        if (key && ts.isStringLiteralLike(key)) {
          translatedCalls++;
          if (!catalog[key.text]) missing.push(key.text);
        }
      }
      if (ts.isJsxText(node) && node.text.trim()) raw.push(node.text.trim());
      if (ts.isJsxAttribute(node) && ['aria-label', 'title', 'placeholder', 'alt'].includes(node.name.getText(source)) && node.initializer && ts.isStringLiteral(node.initializer)) raw.push(node.initializer.text);
      ts.forEachChild(node, visit);
    };
    visit(source);
    expect(translatedCalls).toBeGreaterThan(45); expect(missing).toEqual([]); expect(raw).toEqual([]);
  });

  it('mantém pares EN/IT completos e placeholders idênticos aos usados pelo catálogo global', () => {
    const tokens = (value: string) => [...value.matchAll(/\{\d+\}/g)].map(match => match[0]).sort();
    for (const [key, pair] of Object.entries(catalog)) {
      expect(pair).toHaveLength(2);
      for (const translated of pair) { expect(translated.trim(), key).not.toBe(''); expect(tokens(translated), key).toEqual(tokens(key)); }
      expect(translations[key], key).toEqual(pair);
    }
  });
});
