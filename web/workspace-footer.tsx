import { t } from './i18n';

/** Footer metadata is UI-only: never included in a slide, plan mutation or export. */
export function WorkspaceFooter() {
  return <footer className="workspace-footer" aria-label={t('Rodapé do projeto')}>
    <span className="footer-brand">STELLANTIS</span>
    <span className="footer-motto">“{t('IDEIAS EM MOVIMENTO. UM FUTURO EM CONSTRUÇÃO.')}”</span>
    <span className="footer-credit">Developed by Ederson Siqueira dos Santos</span>
  </footer>;
}
