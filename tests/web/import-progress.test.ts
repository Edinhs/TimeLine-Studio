import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { ImportProgressBar } from '../../web/import-progress';

describe('barra de carregamento da importação', () => {
  it('renderiza progresso acessível e etapas de leitura', () => {
    const html = renderToStaticMarkup(
      createElement(ImportProgressBar, {
        filename: 'cronograma.pptx',
        percent: 65,
        stage: 'Identificando marcos, datas e atividades',
        tone: 'active',
      }),
    );
    expect(html).toContain('role="progressbar"');
    expect(html).toContain('aria-valuenow="65"');
    expect(html).toContain('cronograma.pptx');
    expect(html).toContain('Identificando marcos, datas e atividades');
    expect(html).toContain('65%');
    expect(html).toContain('Envio do arquivo');
    expect(html).toContain('Leitura do conteúdo');
    expect(html).toContain('Montagem do plano');
  });

  it('limita o percentual entre 0 e 100 e aplica classe de erro', () => {
    const html = renderToStaticMarkup(
      createElement(ImportProgressBar, {
        filename: 'invalido.pdf',
        percent: 140,
        stage: 'Não foi possível ler o arquivo',
        tone: 'error',
      }),
    );
    expect(html).toContain('aria-valuenow="100"');
    expect(html).toContain('import-progress-error');
    expect(html).toContain('Não foi possível ler o arquivo');
  });
});
