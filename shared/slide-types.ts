/** Slide coordinates are 960 × 540 units; personalisation never changes PDP data. */
export interface SlideElement {
  id: string;
  type: 'text' | 'image' | 'shape' | 'timeline' | 'table' | 'status';
  x: number; y: number; w: number; h: number;
  rotation?: number;
  text?: string;
  size?: number;
  font?: string;
  bold?: boolean; italic?: boolean; underline?: boolean;
  align?: 'l' | 'ctr' | 'r';
  color?: string; fill?: string; stroke?: string;
  shape?: 'rect' | 'roundRect' | 'ellipse' | 'line';
  lineStyle?: 'solid' | 'dotted';
  arrow?: boolean;
  connection?: { from: string; to: string };
  /** Built-in assets or local PNG/JPEG only. */
  asset?: 'cover-background' | 'wordmark' | 'brand';
  src?: string;
  componentId?: string;
  rows?: string[][];
  level?: number;
  label?: string;
  locked?: boolean;
  /** Resolved from SlideEdit.hiddenIds. */
  hidden?: boolean;
}
export interface SlideScene { id: string; background: string; elements: SlideElement[] }
/** Sparse replacements: untouched elements still refresh from current plan data. */
export interface SlideEdit {
  slideId: string;
  background?: string;
  elements: SlideElement[];
  removedIds: string[];
  hiddenIds?: string[];
  order: string[];
}
