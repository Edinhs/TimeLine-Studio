import { lazy } from 'react';
import { t } from './i18n';
import { ErrorBox } from './ui';

// Load workspace styles with the shell so opening a plan preserves the cascade.
import './milestone-presets.css';
import './toolbar-reorder.css';
import './studio/pdp-studio.css';
import './slide-context-popover.css';
import './slide-editor.css';
import './plan-presentation.css';
import './presentation-template.css';
import './presentation-workspace.css';

function WorkspaceLoadError() {
  return <>
    <ErrorBox error={t("Não foi possível carregar o plano.")}/>
    <button className="primary-button" onClick={() => window.location.reload()}>{t("Tentar novamente")}</button>
  </>;
}

export const PlanWorkspace = lazy(() => import('./workspace').then(
  module => ({ default: module.PlanWorkspace }),
  () => ({ default: WorkspaceLoadError }),
));
