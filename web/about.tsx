import { PRODUCT_NAME } from '../shared/brand';
import { useApp, type Route } from './context';
import { t } from './i18n';
import { Icon, type IconName } from './ui';
import './about.css';

/** Read-only help: routing stays under the shell's existing unsaved-change guard. */
export function AboutPage() {
  const { data, navigate, ask } = useApp();
  const destinations: { page: Route['page']; icon: IconName; title: string; description: string }[] = [
    { page: 'library', icon: 'plans', title: t('Abrir planos'), description: t('Crie, consulte e organize seus PDPs.') },
    { page: 'programs', icon: 'programs', title: t('Abrir programas'), description: t('Reúna referências aos planos de cada programa.') },
    { page: 'risks', icon: 'shield', title: t('Abrir gestão de riscos'), description: t('Acompanhe riscos, responsáveis e ações de mitigação.') },
    { page: 'presentation', icon: 'presentation', title: t('Abrir apresentações'), description: t('Selecione um plano para preparar capa, cronograma e OPR.') },
    { page: 'imports', icon: 'import', title: t('Abrir importações'), description: t('Confira o original e revise a reconstrução do plano.') },
    { page: 'knowledge', icon: 'book', title: t('Abrir base de conhecimento'), description: t('Consulte documentos, termos e referências disponíveis.') },
  ];

  return <div className="about-page">
    <header className="about-hero" aria-labelledby="about-title">
      <div>
        <span className="eyebrow">{t('STELLANTIS · PLANEJAMENTO COMPARTILHADO')}</span>
        <h1 id="about-title">{t('Sobre o {0}', [PRODUCT_NAME])}</h1>
        <p className="about-lead">{t('Do plano à entrega, com contexto e responsabilidade.')}</p>
        <p>{t('{0} reúne PDPs, programas, cronogramas, riscos e entregáveis em um espaço de trabalho compartilhado.', [PRODUCT_NAME])}</p>
        <button type="button" className="secondary-button" onClick={() => ask()}><Icon name="spark" size={18}/>{t('Pedir ajuda ao assistente')}</button>
      </div>
      <aside className="about-origin" aria-labelledby="about-origin-title">
        <Icon name="timeline" size={28}/>
        <h2 id="about-origin-title">{t('Uma história de planejamento')}</h2>
        <p>{t('Nascido da organização visual do PDP no TimeLine Studio, o software conecta planos a programas e reúne o acompanhamento das entregas. Reserva e versão protegem o trabalho compartilhado.')}</p>
        <div className="about-author"><span>{t('Autoria e desenvolvimento')}</span><strong>{t('Desenvolvido por {0}', ['Ederson Siqueira dos Santos'])}</strong></div>
      </aside>
    </header>

    <section className="about-shortcuts" aria-labelledby="about-shortcuts-title">
      <div className="section-heading"><h2 id="about-shortcuts-title">{t('Onde começar')}</h2></div>
      <nav className="about-shortcut-grid" aria-label={t('Atalhos de ajuda do software')}>
        {destinations.map(destination => <button type="button" key={destination.page} className="about-shortcut" onClick={() => navigate({ page: destination.page })}>
          <span className="about-shortcut-icon"><Icon name={destination.icon}/></span>
          <span><strong>{destination.title}</strong><small>{destination.description}</small></span>
          <Icon name="arrow" size={16}/>
        </button>)}
      </nav>
    </section>

    <section className="panel about-guide" aria-labelledby="about-guide-title">
      <div className="section-heading"><div><h2 id="about-guide-title">{t('Guia de uso')}</h2><p>{t('Uma sequência para preparar o plano e acompanhar sua evolução.')}</p></div></div>
      <ol>
        <li><h3>{t('Criar ou importar um plano')}</h3><p>{t('Em Planos, use Criar PDP para começar. Para aproveitar um arquivo existente, use Importar plano e confira a reconstrução antes de confirmar. Os formatos e a leitura visual disponíveis dependem da configuração.')}</p></li>
        <li><h3>{t('Vincular o plano a um programa')}</h3><p>{t('Organize o programa e suas pastas, depois vincule o plano. Um plano pode atender mais de um programa por referência; preserve o plano de origem e avalie os impactos de cada mudança.')}</p></li>
        <li><h3>{t('Editar o PDP, as datas e os componentes')}</h3><p>{t('Abra o plano e use Editar para reservá-lo, quando tiver permissão. Revise milestones, atividades, datas, dependências e componentes na prévia. Salve conscientemente: mudanças em compromissos dependentes precisam de revisão, sem reprogramação silenciosa.')}</p></li>
        <li><h3>{t('Tratar riscos e entregáveis')}</h3><p>{t('Registre o risco, sua avaliação, responsável e ações de mitigação. Acompanhe entregáveis, prazos e evidências; sinais de atenção ajudam a decidir o próximo passo, sem substituir a avaliação da equipe.')}</p></li>
        <li><h3>{t('Preparar a apresentação')}</h3><p>{t('Em Apresentação, selecione o plano e ajuste a composição: capa Stellantis, cronograma e OPR (One Page Report) por componente, com sete cards personalizáveis. Selecione os objetos, edite textos nos pop-ups e arraste ou redimensione elementos quando o plano estiver reservado. Revise, salve e exporte o PPTX.')}</p><p className="about-note">{t('O PPTX mantém os objetos suportados editáveis. A exportação não equivale a um editor PowerPoint completo: confira o arquivo gerado, as fontes e a disposição dos elementos antes de compartilhar.')}</p></li>
        <li><h3>{t('Colaborar e preservar a origem')}</h3><p>{t('Defina leitores e editores autorizados. Confira a reserva e a versão antes de salvar; em caso de conflito, revise a versão atual. Consulte o histórico e mantenha os documentos originais como referência para importações e revisões.')}</p></li>
      </ol>
    </section>

    <div className="about-help-grid">
      <section className="panel" aria-labelledby="about-language-title">
        <span className="about-section-icon"><Icon name="settings"/></span>
        <h2 id="about-language-title">{t('Idiomas e perfil')}</h2>
        <p>{t('No cabeçalho, selecione Português, English ou Italiano. A preferência é salva automaticamente no seu perfil, sem alterar o plano, sua versão, a reserva ou o rascunho em edição.')}</p>
        <p>{t('Os rótulos automáticos dos slides acompanham o idioma escolhido. Nomes, notas e conteúdos autorais dos planos e slides permanecem no idioma em que foram digitados; documentos originais também são preservados.')}</p>
      </section>
      <section className="panel" aria-labelledby="about-assistant-title">
        <span className="about-section-icon"><Icon name="spark"/></span>
        <h2 id="about-assistant-title">{t('Assistente com revisão humana')}</h2>
        <p>{t('Consulte regras e referências, peça explicações e examine as fontes disponíveis. Para perguntas sobre um plano, abra o assistente a partir desse plano para fornecer o contexto autorizado.')}</p>
        <p>{t('Sugestões de mudança passam por proposta e revisão das diferenças. Confirme somente depois de conferir o efeito: a consulta não salva o plano e não aprova milestones corporativos. Um modelo remoto depende de configuração; o catálogo local não comprova uma integração de IA ativa.')}</p>
      </section>
    </div>

    <section className="panel about-limits" aria-labelledby="about-limits-title">
      <div className="section-heading"><div><h2 id="about-limits-title">{t('Documentação e limites do ambiente')}</h2><p>{t('Entenda o que está disponível antes de assumir um compromisso.')}</p></div><Icon name="shield" size={24}/></div>
      <p className="about-environment">{data.capabilities.demo ? t('Você está no ambiente de demonstração, com dados demonstrativos.') : t('A disponibilidade de recursos depende da configuração e das permissões deste ambiente.')}</p>
      <p>{t('A demonstração local permite explorar o fluxo do software. Uso em produção exige identidade real, permissões, persistência e recuperação verificadas, além da homologação das integrações no ambiente corporativo.')}</p>
      <p>{t('Importação visual, armazenamento de originais e serviços de IA dependem dos recursos configurados. Conectores descritos na documentação não significam integrações ativas; SharePoint, ATHENA e notificações externas não devem ser presumidos disponíveis.')}</p>
      <p>{t('Consulte a Base de conhecimento para orientações e referências disponíveis. O guia orienta o uso do software; decisões e aprovações corporativas seguem os responsáveis e processos da organização.')}</p>
      <button type="button" className="secondary-button" onClick={() => navigate({ page: 'knowledge' })}><Icon name="book" size={18}/>{t('Consultar orientações e referências')}</button>
    </section>
  </div>;
}
