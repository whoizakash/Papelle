export type ThemeMode = 'system' | 'light' | 'dark';

export type MainTool = 'edit-text' | 'annotate' | 'pages' | 'more';

export type AnnotateSubTool =
  | 'highlight'
  | 'underline'
  | 'strikeout'
  | 'squiggly'
  | 'note'
  | 'pen'
  | 'eraser'
  | 'rect'
  | 'ellipse'
  | 'line'
  | 'arrow'
  | 'callout'
  | 'stamp'
  | 'add-text'
  | 'add-image'
  | 'whiteout'
  | 'redact'
  | 'signature'
  | 'link'
  | 'delete-image'
  | 'symbol-check'
  | 'symbol-cross'
  | 'symbol-dot';

export type ZoomMode = 'custom' | 'fit-width' | 'fit-page';

export interface PageMeta {
  index: number; // 0-based index in current PDF
  widthPt: number;
  heightPt: number;
  rotation: number; // 0, 90, 180, 270
  label?: string;
}

export interface GraphicBarrier {
  x: number; // PDF points from left
  y: number; // PDF points from top (top-down)
  width: number;
  height: number;
}

export interface RawTextItem {
  id: string;
  str: string;
  dir: 'ltr' | 'rtl' | 'ttb';
  transform: [number, number, number, number, number, number]; // PDF user space [a,b,c,d,e,f]
  width: number; // in PDF points
  height: number; // in PDF points
  fontName: string; // pdf.js internal fontName
  pdfJsFontName?: string; // preserved pdf.js FontFace family (e.g. g_d0_f1)
  fontFamily?: string; // resolved PDF font name (e.g., ABCDEE+Calibri-Bold)
  embeddedFontKey?: string; // clean font name if /FontFile2 is reusable
  standard14Font?: string; // Standard-14 font key if matched
  cssFontFamily?: string; // exact CSS @font-face name if registered in browser
  fontWeight?: number;
  isItalic?: boolean;
  isMonospace?: boolean;
  isSerif?: boolean;
  letterSpacing?: number;
  exactBaselineY?: number;
  exactFontSize?: number;
  color: string; // hex #RRGGBB
  hasEOL: boolean;
}

export interface TextLine {
  id: string;
  items: RawTextItem[];
  text: string;
  x: number; // PDF points from left
  y: number; // PDF points from top (screen-oriented top-down)
  baselineY: number; // PDF points from bottom (PDF native coordinate)
  width: number;
  height: number;
  fontSize: number;
  fontFamily: string;
  matchedFont: string;
  embeddedFontKey?: string;
  standard14Font?: string;
  cssFontFamily?: string;
  pdfJsFontName?: string;
  isSubstituted: boolean;
  fontWeight: number;
  isItalic: boolean;
  color: string;
  letterSpacing: number;
  angleDeg: number;
  dir: 'ltr' | 'rtl';
  isSuperscript?: boolean;
  isSubscript?: boolean;
}

export interface TextBlock {
  id: string;
  pageIndex: number;
  lines: TextLine[];
  text: string;
  x: number; // PDF points from left
  y: number; // PDF points from top
  width: number;
  height: number;
  fontSize: number;
  lineHeight: number;
  fontFamily: string;
  matchedFont: string;
  embeddedFontKey?: string;
  standard14Font?: string;
  cssFontFamily?: string;
  pdfJsFontName?: string;
  isSubstituted: boolean;
  fontWeight: number;
  isItalic: boolean;
  isUnderline?: boolean;
  color: string;
  letterSpacing: number;
  align: 'left' | 'center' | 'right';
  angleDeg: number;
  dir: 'ltr' | 'rtl';
  isOcr?: boolean;
  isNew?: boolean;
  bgColor?: string;
  boxResized?: boolean;
}

export interface PdfLinkInfo {
  id: string;
  pageIndex: number;
  rect: [number, number, number, number];
  uri: string;
  source: 'embedded' | 'detected';
  linkIndex?: number;
}

export interface TextEditDraft {
  blockId: string;
  pageIndex: number;
  originalText: string;
  newText: string;
  x: number;
  y: number;
  width: number;
  height: number;
  fontSize: number;
  lineHeight: number;
  fontFamily: string;
  embeddedFontKey?: string;
  standard14Font?: string;
  cssFontFamily?: string;
  pdfJsFontName?: string;
  fontWeight: number;
  isItalic: boolean;
  isUnderline: boolean;
  color: string;
  align: 'left' | 'center' | 'right';
  letterSpacing: number;
  angleDeg: number;
  dir: 'ltr' | 'rtl';
  isOcr?: boolean;
  isNew?: boolean;
  bgColor?: string;
  boxResized?: boolean;
}

export interface PdfLinkInfo {
  id: string;
  pageIndex: number;
  rect: [number, number, number, number];
  uri: string;
  source: 'embedded' | 'detected';
  linkIndex?: number;
}

export interface OverlayObject {
  id: string;
  pageIndex: number;
  kind: 'text' | 'image' | 'signature' | 'shape' | 'symbol' | 'ink' | 'whiteout' | 'redact' | 'note' | 'stamp' | 'callout' | 'link';
  x: number; // PDF points from left
  y: number; // PDF points from top
  width: number;
  height: number;
  // Endpoints for line / arrow overlays in top-down PDF points
  x1?: number;
  y1?: number;
  x2?: number;
  y2?: number;
  rotation?: number;
  opacity?: number;
  color?: string;
  fillColor?: string;
  strokeWidth?: number;
  // text / note / stamp
  text?: string;
  fontFamily?: string;
  fontSize?: number;
  fontWeight?: number;
  isItalic?: boolean;
  isUnderline?: boolean;
  align?: 'left' | 'center' | 'right';
  // image / signature
  dataUrl?: string;
  aspectLocked?: boolean;
  // shape
  shapeType?: 'rect' | 'ellipse' | 'line' | 'arrow' | 'callout';
  // symbol
  symbolType?: 'check' | 'cross' | 'dot';
  // ink
  points?: Array<{ x: number; y: number }[]>;
  // link
  url?: string;
  targetPage?: number;
  // grouping
  groupId?: string;
}

export interface OutlineNode {
  title: string;
  pageIndex: number | null;
  url?: string;
  items: OutlineNode[];
}

export interface FormFieldInfo {
  id: string;
  pageIndex: number;
  name: string;
  label: string;
  fieldType: 'text' | 'checkbox' | 'radio' | 'choice' | 'button' | 'unknown';
  rect: [number, number, number, number]; // top-down [x, y, w, h] in PDF pts
  value: string;
  options?: string[];
  readOnly: boolean;
  multiline?: boolean;
}

export interface CustomFontEntry {
  name: string;
  bytes: Uint8Array;
  familyCss: string;
}

export interface SearchHit {
  pageIndex: number;
  text: string;
  matchIndex: number;
  rects: Array<{ x: number; y: number; width: number; height: number }>;
}

export interface DocumentCommand {
  id: string;
  label: string;
  beforeBytes: Uint8Array;
  afterBytes: Uint8Array;
  beforeOverlays?: OverlayObject[];
  afterOverlays?: OverlayObject[];
}
