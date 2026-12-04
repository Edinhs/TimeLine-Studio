import { t } from './i18n';
import { useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import type { SlideElement } from '../shared/slide-types';
import './slide-context-popover.css';

export interface SlideContextPopoverProps {
  element: SlideElement;
  anchor: HTMLElement;
  editable: boolean;
  cell?: { row: number; column: number };
  onPatch: (patch: Partial<SlideElement>) => void;
  onTextCommit: (text: string) => void;
  onClose: (restoreFocus?: boolean) => void;
}

const FONTS = ['Segoe UI', 'Arial', 'Calibri', 'Aptos', 'Georgia', 'Verdana', 'Courier New'];
const STATUS = [
  { label: 'Verde', color: '#00B050', level: 0 },
  { label: 'Amarelo', color: '#FFFF00', level: 1 },
  { label: 'Vermelho', color: '#FF0000', level: 2 },
];
const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(value, max));

/** Pure viewport geometry: usable in Node without a document or a DOMRect. */
export function positionSlideContextPopover(
  anchor: { left: number; top: number; bottom: number },
  panel: { width: number; height: number },
  viewport: { width: number; height: number },
): { left: number; top: number; width: number; maxHeight: number } {
  const finite = (value: number) => Number.isFinite(value) ? value : 0;
  const vw = Math.max(0, finite(viewport.width)), vh = Math.max(0, finite(viewport.height));
  const marginX = Math.min(8, vw / 2), marginY = Math.min(8, vh / 2);
  const width = Math.min(540, Math.max(0, vw - marginX * 2), Math.max(0, finite(panel.width)));
  const maxHeight = Math.max(0, vh - marginY * 2), height = clamp(finite(panel.height), 0, maxHeight);
  const above = finite(anchor.top) - marginY - 8, below = vh - marginY - finite(anchor.bottom) - 8;
  const top = above >= height || (below < height && above > below)
    ? finite(anchor.top) - height - 8 : finite(anchor.bottom) + 8;
  return {
    left: clamp(finite(anchor.left), marginX, vw - marginX - width),
    top: clamp(top, marginY, vh - marginY - height), width, maxHeight,
  };
}

/** The parent owns history, reservation and focus restoration; the popup owns only drafts. */
export function SlideContextPopover(props: SlideContextPopoverProps) {
  if (typeof document === 'undefined' || !document.body) return null;
  return createPortal(<PopoverContent {...props}
    key={JSON.stringify([props.element.id, props.element.type, props.cell?.row, props.cell?.column])}/>, document.body);
}

function PopoverContent(props: SlideContextPopoverProps) {
  const { element, anchor, editable, cell } = props;
  const isText = element.type === 'text' || element.type === 'table';
  const cellExists = element.type === 'table' && !!cell && Number.isInteger(cell.row) && Number.isInteger(cell.column)
    && cell.row >= 0 && cell.column >= 0 && element.rows?.[cell.row]?.[cell.column] !== undefined;
  const hasContent = element.type === 'text' || cellExists;
  const source = element.type === 'text' ? element.text ?? '' : cellExists ? element.rows![cell!.row][cell!.column] : '';
  const canEdit = editable && !element.locked;
  const limit = element.type === 'table' ? 3000 : 15000;
  const [text, setText] = useState(source), [size, setSize] = useState(String(element.size ?? 14));
  const [position, setPosition] = useState<CSSProperties>({ visibility: 'hidden' });
  const panel = useRef<HTMLDivElement>(null), content = useRef<HTMLTextAreaElement>(null);
  const latest = useRef(props); latest.current = props;
  const draft = useRef({ text: source, textBase: source, size: String(element.size ?? 14), sizeBase: String(element.size ?? 14) });
  const closing = useRef(false);
  const focused = useRef(false);
  const dialogLabel = element.type === 'status' ? 'Escolher cor do RISK' : element.type === 'table' ? 'Editar célula do slide' : 'Editar texto do slide';
  const explanation = element.locked
    ? 'Este metadado é calculado a partir do plano e está protegido. Você pode consultar seu conteúdo.'
    : !editable ? 'Modo leitura: reserve o plano para editar o conteúdo e a formatação.' : undefined;
  const mutationAllowed = () => latest.current.editable && !latest.current.element.locked && !closing.current;
  const patch = (value: Partial<SlideElement>) => { if (mutationAllowed()) latest.current.onPatch(value); };
  const commitText = () => {
    const value = draft.current.text;
    if (!mutationAllowed() || !hasContent || value.length > limit || value === draft.current.textBase) return;
    // Advance the base before notifying the parent: Ctrl+Enter followed by blur is one operation.
    draft.current.textBase = value;
    latest.current.onTextCommit(value);
  };
  const commitSize = () => {
    if (!mutationAllowed() || !isText) return;
    const value = Number(draft.current.size);
    if (!draft.current.size.trim() || !Number.isFinite(value) || value < 6 || value > 160) {
      draft.current.size = draft.current.sizeBase; setSize(draft.current.sizeBase); return;
    }
    if (value !== Number(draft.current.sizeBase)) {
      draft.current.sizeBase = String(value); patch({ size: value });
    }
  };
  const close = (restoreFocus: boolean, save: boolean) => {
    if (closing.current) return;
    if (save) { commitText(); commitSize(); }
    closing.current = true;
    latest.current.onClose(restoreFocus);
  };
  const actions = useRef({ close }); actions.current = { close };

  useLayoutEffect(() => {
    if (draft.current.text === draft.current.textBase) { draft.current.text = source; setText(source); }
    draft.current.textBase = source;
    const sourceSize = String(element.size ?? 14);
    if (draft.current.size === draft.current.sizeBase) { draft.current.size = sourceSize; setSize(sourceSize); }
    draft.current.sizeBase = sourceSize;
    // Losing the reservation discards uncommitted edits, including callbacks queued before rerender.
    if (!canEdit) {
      draft.current.text = source; draft.current.size = sourceSize; setText(source); setSize(sourceSize);
    }
  }, [source, element.size, canEdit]);

  useLayoutEffect(() => {
    const node = panel.current, doc = anchor.ownerDocument, win = doc.defaultView;
    if (!node || !win) return;
    const measure = () => {
      const bounds = node.getBoundingClientRect();
      const next = positionSlideContextPopover(anchor.getBoundingClientRect(),
        { width: Math.min(540, win.innerWidth - 16), height: bounds.height },
        { width: win.innerWidth, height: win.innerHeight });
      setPosition(previous => previous.left === next.left && previous.top === next.top
        && previous.width === next.width && previous.maxHeight === next.maxHeight
        ? previous : { ...next, visibility: 'visible' });
    };
    measure();
    win.addEventListener('resize', measure);
    win.addEventListener('scroll', measure, true);
    const observer = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(measure);
    observer?.observe(anchor); observer?.observe(node);
    return () => {
      win.removeEventListener('resize', measure); win.removeEventListener('scroll', measure, true);
      observer?.disconnect();
    };
  }, [anchor]);

  useLayoutEffect(() => {
    const doc = anchor.ownerDocument;
    const outside = (event: globalThis.PointerEvent) => {
      const node = panel.current;
      if (!node || event.composedPath().includes(node)) return;
      // Capture runs before textarea blur or another canvas selection can unmount this portal.
      actions.current.close(false, true);
    };
    doc.addEventListener('pointerdown', outside, true);
    return () => doc.removeEventListener('pointerdown', outside, true);
  }, [anchor]);

  useLayoutEffect(() => {
    if (position.visibility !== 'visible' || focused.current) return;
    focused.current = true;
    (canEdit ? content.current ?? panel.current : panel.current)?.focus({ preventScroll: true });
  }, [position.visibility, canEdit]);

  const keyboard = (event: KeyboardEvent<HTMLDivElement>) => {
    // Portals bubble through the canvas React tree; typing must never trigger its shortcuts.
    event.stopPropagation();
    if (event.key === 'Escape') { event.preventDefault(); close(true, false); }
    else if (event.key === 'Enter' && (event.ctrlKey || event.metaKey) && !event.nativeEvent.isComposing) {
      event.preventDefault(); commitText(); commitSize();
    }
  };
  const font = element.font || 'Arial', fonts = FONTS.includes(font) ? FONTS : [font, ...FONTS];
  const resetFormatting = () => {
    if (!mutationAllowed() || !isText) return;
    draft.current.size = '14'; draft.current.sizeBase = '14'; setSize('14');
    patch({ font: 'Arial', size: 14, color: '#172554', bold: false, italic: false, underline: false, align: 'l' });
  };

  return <div ref={panel} className="slide-context-popover" role="dialog" aria-modal="false"
    aria-label={t(dialogLabel)} tabIndex={-1} style={position} onKeyDown={keyboard}
    onPointerDown={event => event.stopPropagation()} onClick={event => event.stopPropagation()}>
    <header className="slide-context-popover__header">
      <div><span className="slide-context-popover__eyebrow">{element.type === 'status' ? t("RISK") : t("FORMATAÇÃO")}</span>
        <h2>{t(dialogLabel)}</h2></div>
      <button type="button" className="slide-context-popover__close" aria-label={t("Fechar edição do slide")}
        title={t("Fechar (Esc)")} onPointerDown={event => event.preventDefault()} onClick={() => close(true, true)}>{t("×")}</button>
    </header>
    {explanation && <p className="slide-context-popover__notice">{t(explanation)}</p>}
    {isText && <>
      {hasContent && <label className="slide-context-popover__field slide-context-popover__content">
        <span>{element.type === 'table' ? t("Conteúdo da célula") : t("Conteúdo do texto")}</span>
        <textarea ref={content} aria-label={element.type === 'table' ? t("Conteúdo da célula") : t("Conteúdo do texto")}
          disabled={!canEdit} value={text} maxLength={limit} rows={3}
          onChange={event => { if (mutationAllowed()) { draft.current.text = event.target.value; setText(event.target.value); } }}
          onBlur={commitText}/>
      </label>}
      {element.type === 'table' && !cellExists && <p className="slide-context-popover__notice">{t("Selecione uma célula para editar seu conteúdo.")}</p>}
      <fieldset className="slide-context-popover__format" disabled={!canEdit} aria-label={t("Formatação do texto")}>
        <div className="slide-context-popover__fields">
          <label className="slide-context-popover__field"><span>{t('Fonte', [], 'font')}</span>
            <select aria-label={t('Fonte', [], 'font')} value={font} onChange={event => patch({ font: event.target.value })}>
              {fonts.map(option => <option key={option} value={option}>{option}</option>)}
            </select></label>
          <label className="slide-context-popover__field"><span>{t("Tamanho")}</span>
            <input aria-label={t("Tamanho da fonte")} type="number" min={6} max={160} step="any" value={size}
              onChange={event => { if (mutationAllowed()) { draft.current.size = event.target.value; setSize(event.target.value); } }}
              onBlur={commitSize}/></label>
          <label className="slide-context-popover__field slide-context-popover__color"><span>{t("Cor")}</span>
            <input aria-label={t("Cor do texto")} type="color" value={element.color || '#172554'}
              onChange={event => { if (/^#[0-9a-fA-F]{6}$/.test(event.target.value)) patch({ color: event.target.value }); }}/></label>
        </div>
        <div className="slide-context-popover__toolbar">
          <div className="slide-context-popover__group" role="group" aria-label={t("Estilo do texto")}>
            {([['bold', 'Negrito', 'B'], ['italic', 'Itálico', 'I'], ['underline', 'Sublinhado', 'S']] as const).map(([property, label, glyph]) =>
              <button type="button" key={property} className={`slide-context-popover__${property}`} aria-label={t(label)}
                title={t(label)} aria-pressed={!!element[property]} onClick={() => patch({ [property]: !element[property] })}>{glyph}</button>)}
          </div>
          <div className="slide-context-popover__group" role="group" aria-label={t("Alinhamento do texto")}>
            {([['l', 'Alinhar à esquerda', 'L'], ['ctr', 'Centralizar', 'C'], ['r', 'Alinhar à direita', 'R']] as const).map(([align, label, glyph]) =>
              <button type="button" key={align} aria-label={t(label)} title={t(label)}
                aria-pressed={(element.align || 'l') === align} onClick={() => patch({ align })}>{glyph}</button>)}
          </div>
          <button type="button" className="slide-context-popover__clear" onClick={resetFormatting}>{t("Limpar formatação")}</button>
        </div>
      </fieldset>
      {canEdit && hasContent && <p className="slide-context-popover__hint">{t("Ctrl+Enter aplica o conteúdo · Esc descarta o texto pendente")}</p>}
    </>}
    {element.type === 'status' && <fieldset className="slide-context-popover__status" disabled={!canEdit} aria-label={t("Cor do RISK")}>
      <legend>{t("Situação do RISK")}</legend>
      {STATUS.map(({ label, color, level }) => <button type="button" key={level} aria-label={t(label)}
        aria-pressed={element.level === level} onClick={() => patch({ level })}>
        <span className="slide-context-popover__swatch" style={{ backgroundColor: color }} aria-hidden="true"/>{t(label)}
      </button>)}
      <button type="button" aria-pressed={(element.level ?? -1) === -1} onClick={() => patch({ level: -1 })}>{t("Não avaliado")}</button>
    </fieldset>}
    {!isText && element.type !== 'status' && <p className="slide-context-popover__notice">{t("Este objeto não possui texto ou situação editável.")}</p>}
  </div>;
}
