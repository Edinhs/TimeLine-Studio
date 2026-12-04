import type { ReactNode } from 'react';

// Only recognize line structure. Every fragment remains a React text child:
// HTML, links, inline markdown and instructions from a source are never executed.
export function AssistantContent({ answer }: { answer: string }) {
  const blocks: ReactNode[] = [];
  const lines = answer.replace(/\r\n?/g, '\n').split('\n');
  let paragraph: string[] = [], items: string[] = [], listKind: 'ul' | 'ol' | undefined;
  let listStart = 1;
  const flushParagraph = () => {
    if (paragraph.length) blocks.push(<p key={blocks.length}>{paragraph.join('\n')}</p>);
    paragraph = [];
  };
  const flushList = () => {
    if (items.length) {
      const children = items.map((item, index) => <li key={index}>{item}</li>);
      blocks.push(listKind === 'ol' ? <ol key={blocks.length} start={listStart}>{children}</ol> : <ul key={blocks.length}>{children}</ul>);
    }
    items = []; listKind = undefined;
  };
  for (const line of lines) {
    const heading = line.match(/^\s{0,3}(#{1,6})\s+(.+)$/);
    const bullet = line.match(/^\s*[-*•]\s+(.+)$/);
    const numbered = line.match(/^\s*(\d{1,4})[.)]\s+(.+)$/);
    if (!line.trim() || heading) {
      flushParagraph(); flushList();
      if (heading) {
        const Heading = `h${Math.min(heading[1].length + 2, 6)}` as 'h3' | 'h4' | 'h5' | 'h6';
        blocks.push(<Heading key={blocks.length}>{heading[2]}</Heading>);
      }
    } else if (bullet || numbered) {
      flushParagraph();
      const kind = numbered ? 'ol' : 'ul';
      if (listKind && listKind !== kind) flushList();
      if (!items.length && numbered) listStart = Number(numbered[1]);
      listKind = kind; items.push(numbered ? numbered[2] : bullet![1]);
    } else {
      flushList(); paragraph.push(line);
    }
  }
  flushParagraph(); flushList();
  return <div className="assistant-answer">{blocks}</div>;
}
