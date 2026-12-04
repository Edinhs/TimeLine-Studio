import { beforeEach, describe, expect, it, vi } from 'vitest';
import { demoSeed } from '../fixtures/demo-seed';
import { getLocale, setLocale } from '../../web/i18n';
import { patch } from '../../web/api';
import { activateUserLanguage, saveUserLanguage } from '../../web/user-language';

vi.mock('../../web/api', () => ({ patch: vi.fn() }));
const [alice, bob] = demoSeed().users;
beforeEach(() => { vi.mocked(patch).mockReset(); activateUserLanguage({ ...bob, preferences: { language: 'pt-BR' } }); activateUserLanguage({ ...alice, preferences: { language: 'pt-BR' } }); });

describe('idioma do perfil autenticado', () => {
  it('perfil prevalece sobre cache local e novo usuário não herda idioma anterior', () => {
    setLocale('it'); activateUserLanguage(alice); expect(getLocale()).toBe('pt-BR');
    activateUserLanguage({ ...bob, preferences: { language: 'en' } }); expect(getLocale()).toBe('en');
    activateUserLanguage({ ...alice, preferences: { language: 'it' } }); expect(getLocale()).toBe('it');
  });
  it('salva no perfil sem enviar userId e sem alterar plano, versão ou perfil em memória', async () => {
    const before = JSON.stringify(alice); vi.mocked(patch).mockResolvedValue({ preferences: { language: 'it' } });
    expect(await saveUserLanguage(alice.id, 'it')).toEqual({ language: 'it' }); expect(getLocale()).toBe('it');
    expect(patch).toHaveBeenCalledExactlyOnceWith('/me/preferences', { language: 'it' }); expect(JSON.stringify(alice)).toBe(before);
  });
  it('falha restaura escolha anterior e não afirma salvar', async () => {
    vi.mocked(patch).mockRejectedValue(new Error('offline'));
    await expect(saveUserLanguage(alice.id, 'en')).rejects.toThrow('offline'); expect(getLocale()).toBe('pt-BR');
  });
  it('não aceita resposta inconsistente como preferência salva', async () => {
    vi.mocked(patch).mockResolvedValue({ preferences: { language: 'fr' } });
    await expect(saveUserLanguage(alice.id, 'en')).rejects.toThrow('Invalid language response'); expect(getLocale()).toBe('pt-BR');
  });
  it('bootstrap do mesmo usuário não interrompe escolha em trânsito', async () => {
    let done!: (value: unknown) => void; vi.mocked(patch).mockImplementation(() => new Promise(resolve => { done = resolve; }));
    const saved = saveUserLanguage(alice.id, 'it'); expect(getLocale()).toBe('it');
    activateUserLanguage(alice); expect(getLocale()).toBe('it'); done({ preferences: { language: 'it' } }); await saved;
  });
  it.each([true, false])('resposta tardia de outra sessão não altera o idioma atual: sucesso=%s', async success => {
    let done!: (value: unknown) => void, fail!: (error: unknown) => void;
    vi.mocked(patch).mockImplementation(() => new Promise((resolve, reject) => { done = resolve; fail = reject; }));
    const saved = saveUserLanguage(alice.id, 'it'); const settled = saved.catch(() => undefined);
    activateUserLanguage({ ...bob, preferences: { language: 'en' } });
    if (success) done({ preferences: { language: 'it' } }); else fail(new Error('offline'));
    expect(await settled).toBeUndefined(); expect(getLocale()).toBe('en');
  });
  it('não deixa gravação antiga prevalecer após trocar e voltar à sessão', async () => {
    let done!: (value: unknown) => void; vi.mocked(patch).mockImplementation(() => new Promise(resolve => { done = resolve; }));
    const saved = saveUserLanguage(alice.id, 'it'); activateUserLanguage(bob); activateUserLanguage({ ...alice, preferences: { language: 'en' } });
    done({ preferences: { language: 'it' } }); expect(await saved).toBeUndefined(); expect(getLocale()).toBe('en');
  });
  it('nega gravação para perfil que não está ativo', async () => {
    await expect(saveUserLanguage(bob.id, 'en')).rejects.toThrow('Inactive language profile'); expect(patch).not.toHaveBeenCalled();
  });
});
