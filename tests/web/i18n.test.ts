import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import ts from 'typescript';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';
import { getLocale, isLocale, LANGUAGE_STORAGE_KEY, localeTag, setLocale, subscribeLocale, t, translations } from '../../web/i18n';
import { WorkspaceFooter } from '../../web/workspace-footer';
import { LanguageSelector } from '../../web/language-selector';
import { fmtDate, fmtTime, today } from '../../web/api';
import { translateBuilderError } from '../../web/builder-error-copy';

afterEach(() => { setLocale('pt-BR'); vi.unstubAllGlobals(); });
const tokens = (value: string) => [...value.matchAll(/\{\d+\}/g)].map(match => match[0]).sort();
describe('interface trilingue sem alterar os dados do plano', () => {
  it('mantém português como padrão e aceita somente os três idiomas', () => {
    expect(getLocale()).toBe('pt-BR');
    expect(['pt-BR', 'en', 'it'].every(isLocale)).toBe(true);
    expect(isLocale('fr')).toBe(false);
    setLocale('fr' as any); expect(getLocale()).toBe('pt-BR');
  });
  it.each(['en', 'it'] as const)('preserva todos os placeholders do catálogo em %s', locale => {
    setLocale(locale);
    expect(Object.keys(translations).length).toBeGreaterThan(1700);
    const invalid = Object.entries(translations).filter(([key, pair]) => pair.length !== 2 || pair.some(value => !value.trim() || JSON.stringify(tokens(value)) !== JSON.stringify(tokens(key))));
    expect(invalid.map(([key]) => key)).toEqual([]);
  });
  it('cobre todas as chamadas literais t da interface', () => {
    const missing: string[] = [];
    for (const name of readdirSync(resolve('web')).filter(name => /\.tsx?$/.test(name))) {
      const file = ts.createSourceFile(name, readFileSync(resolve('web', name), 'utf8'), ts.ScriptTarget.Latest, true, name.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
      const visit = (node: ts.Node) => {
        if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === 't') {
          const first = node.arguments[0];
          if (first && ts.isStringLiteralLike(first) && first.text.trim() && !translations[first.text.trim()]) missing.push(`${name}: ${first.text.trim()}`);
        }
        ts.forEachChild(node, visit);
      };
      visit(file);
    }
    expect(missing).toEqual([]);
  });
  it('usa interpolação segura, preserva espaços e não traduz conteúdos desconhecidos', () => {
    setLocale('en'); expect(t('Salvar')).toBe('Save');
    expect(t('Início')).toBe('Start'); expect(t('Início', [], 'navigation')).toBe('Home');
    expect(t('Fonte')).toBe('Source'); expect(t('Fonte', [], 'font')).toBe('Font');
    expect(t(' Assistente ')).toBe(' Assistant ');
    expect(t('Abrir {0}', ['<img src=x>'])).toBe('Open <img src=x>');
    const userContent = 'Meu projeto especial — componente ABC';
    expect(t(userContent)).toBe(userContent);
    expect(t('tokens {7}')).toBe('tokens {7}');
  });
  it('persiste preferência local e notifica sem modificar rota ou dados', () => {
    const storage = { getItem: vi.fn(), setItem: vi.fn() };
    vi.stubGlobal('localStorage', storage);
    const listener = vi.fn(), unsubscribe = subscribeLocale(listener);
    setLocale('it'); expect(localeTag()).toBe('it-IT');
    expect(storage.setItem).toHaveBeenCalledWith(LANGUAGE_STORAGE_KEY, 'it');
    expect(listener).toHaveBeenCalledExactlyOnceWith('it');
    setLocale('it'); expect(listener).toHaveBeenCalledTimes(1);
    unsubscribe(); setLocale('en'); expect(listener).toHaveBeenCalledTimes(1);
  });
  it('funciona quando o armazenamento do navegador está indisponível', () => {
    vi.stubGlobal('localStorage', { setItem() { throw new Error('blocked'); } });
    expect(() => setLocale('it')).not.toThrow(); expect(t('Salvar')).toBe('Salva');
  });
  it.each(['en', 'it', 'pt-BR', 'fr', null])('lê e valida a preferência inicial salva: %s', async saved => {
    vi.resetModules();
    vi.stubGlobal('localStorage', { getItem: vi.fn(() => saved), setItem: vi.fn() });
    const fresh = await import('../../web/i18n');
    expect(fresh.getLocale()).toBe(isLocale(saved) ? saved : 'pt-BR');
  });
  it('inicializa em português quando até a leitura do armazenamento falha', async () => {
    vi.resetModules();
    vi.stubGlobal('localStorage', { getItem() { throw new Error('blocked'); } });
    expect((await import('../../web/i18n')).getLocale()).toBe('pt-BR');
  });
  it('formata datas sem mudar o fuso de trabalho ou a data ISO', () => {
    const date = today(); setLocale('en');
    expect(fmtDate('2026-10-05')).toMatch(/Oct/); expect(fmtDate()).toBe('Not set');
    expect(fmtTime('2026-10-05T15:00:00Z')).toContain('12:00'); expect(today()).toBe(date);
    setLocale('it'); expect(fmtDate('2026-10-05')).toMatch(/ott/); expect(fmtDate()).toBe('Non definita');
  });
  it('mantém autoria e marca sem contagem ou destino no rodapé', () => {
    const pt = renderToStaticMarkup(WorkspaceFooter());
    expect(pt).toContain('STELLANTIS'); expect(pt).toContain('Ederson Siqueira dos Santos');
    expect(pt).not.toContain('projeto ·'); expect(pt).not.toContain('sem destino'); expect(pt).not.toContain('footer-context');
    expect(pt).toContain('IDEIAS EM MOVIMENTO. UM FUTURO EM CONSTRUÇÃO.');
    for (const locale of ['en', 'it'] as const) { setLocale(locale); const markup = renderToStaticMarkup(WorkspaceFooter()); expect(markup).toContain('STELLANTIS'); expect(markup).toContain('Ederson Siqueira dos Santos'); expect(markup).not.toContain('footer-context'); }
  });
  it('traduz somente erros determinísticos conhecidos e preserva nomes da atividade', () => {
    setLocale('en');
    expect(translateBuilderError('Informe o nome do plano (até 250 caracteres).')).not.toContain('Informe');
    expect(translateBuilderError('A atividade Meu nome em português termina antes de começar.')).toContain('Meu nome em português');
    expect(translateBuilderError('A atividade Meu nome em português termina antes de começar.')).not.toContain('termina antes de começar');
    expect(translateBuilderError('Erro externo não reconhecido — preservar exatamente')).toBe('Erro externo não reconhecido — preservar exatamente');
    setLocale('pt-BR'); expect(translateBuilderError('A atividade Meu nome termina antes de começar.')).toBe('A atividade Meu nome termina antes de começar.');
  });
  it('exibe opções com os próprios nomes em todos os idiomas', () => {
    const markup = renderToStaticMarkup(createElement(LanguageSelector));
    expect(markup).toContain('Português'); expect(markup).toContain('English'); expect(markup).toContain('Italiano');
    expect(markup).toContain('language-selector-icon');
    expect(markup).toContain('<span>PT</span>');
    expect(markup).toContain('aria-label="Idioma da interface"');
    setLocale('en');
    const english = renderToStaticMarkup(createElement(LanguageSelector));
    expect(english).toContain('<span>EN</span>');
    expect(english).toContain('aria-label="Interface language"');
    expect(t('Cronograma e próximos passos')).toBe('Schedule and next steps');
    expect(t('Testes / Engenharia')).toBe('Testing / Engineering');
  });
});
