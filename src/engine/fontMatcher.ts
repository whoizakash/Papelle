import fontkit from '@pdf-lib/fontkit';
import { StandardFonts } from 'pdf-lib';
import type { CustomFontEntry } from '../types/papelle';
import { sanitizeCssFontFamily } from './fileValidation';

export type BundledFontFamily =
  | 'Liberation Sans'
  | 'Liberation Serif'
  | 'Liberation Mono'
  | 'Carlito'
  | 'Caladea';

export interface FontMatchResult {
  originalName: string;
  cleanName: string;
  matchedFamily: BundledFontFamily | string;
  cssFamily: string;
  ttfFile: string | null;
  standard14Font?: keyof typeof StandardFonts;
  weight: number;
  isItalic: boolean;
  isSubstituted: boolean;
  isCustom: boolean;
  reason: string;
}

export const BUNDLED_FONT_FAMILIES: BundledFontFamily[] = [
  'Liberation Sans',
  'Liberation Serif',
  'Liberation Mono',
  'Carlito',
  'Caladea',
];

export interface EditorFontOption {
  value: string;
  label: string;
  bundled: BundledFontFamily;
  cssStack: string;
}

export const EDITOR_FONT_OPTIONS: EditorFontOption[] = [
  { value: 'Arial', label: 'Arial', bundled: 'Liberation Sans', cssStack: '"Arial", "Liberation Sans", sans-serif' },
  { value: 'Calibri', label: 'Calibri', bundled: 'Carlito', cssStack: '"Calibri", "Carlito", sans-serif' },
  { value: 'Cambria', label: 'Cambria', bundled: 'Caladea', cssStack: '"Cambria", "Caladea", serif' },
  { value: 'Courier New', label: 'Courier New', bundled: 'Liberation Mono', cssStack: '"Courier New", "Liberation Mono", monospace' },
  { value: 'Georgia', label: 'Georgia', bundled: 'Caladea', cssStack: '"Georgia", "Caladea", serif' },
  { value: 'Helvetica', label: 'Helvetica', bundled: 'Liberation Sans', cssStack: '"Helvetica", "Liberation Sans", sans-serif' },
  { value: 'Times New Roman', label: 'Times New Roman', bundled: 'Liberation Serif', cssStack: '"Times New Roman", "Liberation Serif", serif' },
  { value: 'Verdana', label: 'Verdana', bundled: 'Liberation Sans', cssStack: '"Verdana", "Liberation Sans", sans-serif' },
];

const BUNDLED_TO_DISPLAY: Record<BundledFontFamily, string> = {
  'Liberation Sans': 'Arial',
  Carlito: 'Calibri',
  Caladea: 'Cambria',
  'Liberation Serif': 'Times New Roman',
  'Liberation Mono': 'Courier New',
};

export function toDisplayFontOption(fontFamily: string): string {
  if (EDITOR_FONT_OPTIONS.some((o) => o.value === fontFamily)) return fontFamily;
  if (fontFamily in BUNDLED_TO_DISPLAY) {
    return BUNDLED_TO_DISPLAY[fontFamily as BundledFontFamily];
  }
  return fontFamily;
}

export function resolveBundledFontFamily(family: string): BundledFontFamily {
  if (BUNDLED_FONT_FAMILIES.includes(family as BundledFontFamily)) {
    return family as BundledFontFamily;
  }
  const opt = EDITOR_FONT_OPTIONS.find((o) => o.value.toLowerCase() === family.toLowerCase());
  return opt?.bundled ?? 'Liberation Sans';
}

export function resolveEditorFontCssStack(family: string): string {
  const safeFamily = sanitizeCssFontFamily(family);
  const opt = EDITOR_FONT_OPTIONS.find((o) => o.value.toLowerCase() === safeFamily.toLowerCase());
  if (opt) return opt.cssStack;
  if (safeFamily === 'Carlito') return '"Carlito", "Calibri", sans-serif';
  if (safeFamily === 'Caladea') return '"Caladea", "Cambria", serif';
  if (safeFamily === 'Liberation Serif') return '"Liberation Serif", "Times New Roman", serif';
  if (safeFamily === 'Liberation Mono') return '"Liberation Mono", "Courier New", monospace';
  if (safeFamily === 'Liberation Sans') return '"Liberation Sans", "Arial", sans-serif';
  return `"${safeFamily}", "Liberation Sans", sans-serif`;
}

const TTF_MAP: Record<BundledFontFamily, { regular: string; bold: string; italic: string; bolditalic: string }> = {
  'Liberation Sans': {
    regular: 'liberationsans-regular.ttf',
    bold: 'liberationsans-bold.ttf',
    italic: 'liberationsans-italic.ttf',
    bolditalic: 'liberationsans-bolditalic.ttf',
  },
  'Liberation Serif': {
    regular: 'liberationserif-regular.ttf',
    bold: 'liberationserif-bold.ttf',
    italic: 'liberationserif-italic.ttf',
    bolditalic: 'liberationserif-bolditalic.ttf',
  },
  'Liberation Mono': {
    regular: 'liberationmono-regular.ttf',
    bold: 'liberationmono-bold.ttf',
    italic: 'liberationmono-italic.ttf',
    bolditalic: 'liberationmono-bolditalic.ttf',
  },
  Carlito: {
    regular: 'carlito-regular.ttf',
    bold: 'carlito-bold.ttf',
    italic: 'carlito-italic.ttf',
    bolditalic: 'carlito-bolditalic.ttf',
  },
  Caladea: {
    regular: 'caladea-regular.ttf',
    bold: 'caladea-bold.ttf',
    italic: 'caladea-italic.ttf',
    bolditalic: 'caladea-bolditalic.ttf',
  },
};

export function stripSubsetPrefix(pdfFontName: string): string {
  const withoutId = (pdfFontName || '').replace(/-\d+$/, '');
  const plusIdx = withoutId.indexOf('+');
  if (plusIdx === 6 && /^[A-Z]{6}$/.test(withoutId.slice(0, 6))) {
    return withoutId.slice(7);
  }
  return withoutId;
}

export function detectStandard14Font(
  cleanName: string,
  weight: number,
  isItalic: boolean
): keyof typeof StandardFonts | undefined {
  const lower = cleanName.toLowerCase().replace(/\s+/g, '');
  const bold = weight >= 600;

  if (/^helvetica(mt|ps|neue)?(-?(bold|oblique|italic|boldoblique|bolditalic|regular))?$/.test(lower)) {
    if (bold && isItalic) return 'HelveticaBoldOblique';
    if (bold) return 'HelveticaBold';
    if (isItalic) return 'HelveticaOblique';
    return 'Helvetica';
  }
  if (/^times(-?roman|-?bold|-?italic|-?bolditalic)?$/.test(lower)) {
    if (bold && isItalic) return 'TimesRomanBoldItalic';
    if (bold) return 'TimesRomanBold';
    if (isItalic) return 'TimesRomanItalic';
    return 'TimesRoman';
  }
  if (/^courier(-?(bold|oblique|italic|boldoblique|bolditalic))?$/.test(lower)) {
    if (bold && isItalic) return 'CourierBoldOblique';
    if (bold) return 'CourierBold';
    if (isItalic) return 'CourierOblique';
    return 'Courier';
  }
  return undefined;
}

export function canEmbedTtfForText(ttfBytes: Uint8Array, text: string): boolean {
  try {
    const font = fontkit.create(ttfBytes as Parameters<typeof fontkit.create>[0]);
    const cmap = (font as unknown as { cmap?: { tables?: unknown[] } }).cmap;
    if (!cmap || !Array.isArray(cmap.tables) || cmap.tables.length === 0) {
      return false;
    }
    for (const ch of text) {
      if (ch === '\n' || ch === '\r' || ch === '\t') continue;
      const cp = ch.codePointAt(0);
      if (cp !== undefined && !font.hasGlyphForCodePoint(cp)) {
        return false;
      }
    }
    return true;
  } catch {
    return false;
  }
}

const registeredEmbeddedCss = new Map<string, string>();

export async function registerEmbeddedFontInBrowser(
  cleanName: string,
  ttfBytes: Uint8Array
): Promise<string | undefined> {
  const existing = registeredEmbeddedCss.get(cleanName);
  if (existing) return existing;
  if (typeof FontFace === 'undefined' || typeof document === 'undefined') return undefined;

  if (!canEmbedTtfForText(ttfBytes, ' ')) {
    // Only register fonts that carry a usable cmap table so browser rendering never falls back to tofu
    return undefined;
  }

  const cssName = `PapelleEmb-${cleanName.replace(/[^a-zA-Z0-9_-]/g, '_')}`;
  try {
    const copy = new Uint8Array(ttfBytes);
    const face = new FontFace(cssName, copy);
    await face.load();
    document.fonts.add(face);
    registeredEmbeddedCss.set(cleanName, cssName);
    return cssName;
  } catch {
    return undefined;
  }
}

export function getTtfFilename(
  family: BundledFontFamily,
  weight: number,
  isItalic: boolean
): string {
  const entry = TTF_MAP[family] ?? TTF_MAP['Liberation Sans'];
  const bold = weight >= 600;
  if (bold && isItalic) return entry.bolditalic;
  if (bold) return entry.bold;
  if (isItalic) return entry.italic;
  return entry.regular;
}

export function matchPdfFont(
  rawFontName: string,
  hints?: {
    resolvedFamily?: string;
    weight?: number;
    isItalic?: boolean;
    isMonospace?: boolean;
    isSerif?: boolean;
    customFonts?: CustomFontEntry[];
    hasEmbeddedMatch?: boolean;
  }
): FontMatchResult {
  const clean = stripSubsetPrefix(rawFontName || 'Helvetica');
  const combined = `${clean} ${hints?.resolvedFamily ?? ''}`.toLowerCase();

  const inferredWeight = /black|heavy|\b800\b|\b900\b/.test(combined)
    ? 800
    : /bold|demi|semibold|cmbx|-bd\b|\b700\b|\b600\b/.test(combined)
      ? 700
      : /medium|\b500\b/.test(combined)
        ? 500
        : /extralight|ultralight|hairline|\b200\b/.test(combined)
          ? 200
          : /light|\b300\b/.test(combined)
            ? 300
            : /thin|\b100\b/.test(combined)
              ? 200
              : 400;
  const weight = hints?.weight ?? inferredWeight;
  const isItalic =
    hints?.isItalic ?? /italic|oblique|slant|cmti|cmsl|-it\b|-obl\b/.test(combined);

  // Tier 0: Check user-uploaded custom in-memory fonts first
  if (hints?.customFonts?.length) {
    const customMatch = hints.customFonts.find(
      (cf) =>
        clean.toLowerCase().includes(cf.name.toLowerCase()) ||
        cf.name.toLowerCase().includes(clean.toLowerCase())
    );
    if (customMatch) {
      return {
        originalName: rawFontName,
        cleanName: clean,
        matchedFamily: customMatch.name,
        cssFamily: `"${sanitizeCssFontFamily(customMatch.familyCss)}", sans-serif`,
        ttfFile: null,
        weight,
        isItalic,
        isSubstituted: false,
        isCustom: true,
        reason: 'User-uploaded font',
      };
    }
  }

  // Standard-14 exact detection
  const std14 = detectStandard14Font(clean, weight, isItalic);

  // Tier 1: Bundled metric-equivalent family match
  let matchedFamily: BundledFontFamily = 'Liberation Sans';
  let isSubstituted = !std14 && !hints?.hasEmbeddedMatch;
  let reason = std14
    ? 'Exact PDF Standard-14 font'
    : hints?.hasEmbeddedMatch
      ? 'Exact embedded PDF font'
      : 'Mapped to closest metric-compatible bundled font';

  const sansHint =
    /arial|helvetica|helv|nimbus\s?sans|inter|sf\s?pro|segoe|verdana|tahoma|trebuchet|roboto|open\s?sans|lato|poppins|montserrat|nunito|work\s?sans|dm\s?sans|plus\s?jakarta|noto\s?sans|fira\s?sans|source\s?sans|dejavu\s?sans|sans/.test(
      combined
    );

  if (/carlito/.test(combined)) {
    matchedFamily = 'Carlito';
    isSubstituted = false;
    reason = 'Exact bundled Carlito font';
  } else if (/caladea/.test(combined)) {
    matchedFamily = 'Caladea';
    isSubstituted = false;
    reason = 'Exact bundled Caladea font';
  } else if (/liberationsans|liberation sans/.test(combined)) {
    matchedFamily = 'Liberation Sans';
    isSubstituted = false;
    reason = 'Exact bundled Liberation Sans font';
  } else if (/liberationserif|liberation serif/.test(combined)) {
    matchedFamily = 'Liberation Serif';
    isSubstituted = false;
    reason = 'Exact bundled Liberation Serif font';
  } else if (/liberationmono|liberation mono/.test(combined)) {
    matchedFamily = 'Liberation Mono';
    isSubstituted = false;
    reason = 'Exact bundled Liberation Mono font';
  } else if (/calibri|aptos|corbel|candara/.test(combined)) {
    matchedFamily = 'Carlito';
    if (!hints?.hasEmbeddedMatch) reason = 'Metric-compatible substitute for Calibri';
  } else if (/cambria|georgia|constantia|charter/.test(combined)) {
    matchedFamily = 'Caladea';
    if (!hints?.hasEmbeddedMatch) reason = 'Metric-compatible substitute for Cambria/Georgia';
  } else if (/courier|consolas|monaco|menlo|fira\s?code|jetbrains|inconsolata|cmtt|mono/.test(combined) || hints?.isMonospace) {
    matchedFamily = 'Liberation Mono';
    if (!std14 && !hints?.hasEmbeddedMatch) reason = 'Metric-compatible monospace substitute';
  } else if (
    !sansHint &&
    (/times|garamond|palatino|baskerville|bookman|century|nimbus\s?roman|cmr|cmbx|cmti|serif|didot|bodoni|lora|merriweather|playfair/.test(
      combined
    ) ||
      hints?.isSerif)
  ) {
    matchedFamily = 'Liberation Serif';
    if (!std14 && !hints?.hasEmbeddedMatch) reason = 'Metric-compatible serif substitute';
  } else {
    matchedFamily = 'Liberation Sans';
  }

  const isGeometricSans =
    /montserrat|poppins|raleway|gotham|futura|avenir|quicksand|nunito|lato|open\s?sans|roboto|work\s?sans|dm\s?sans|plus\s?jakarta|manrope|geist|inter|sf\s?pro|segoe|century\s?gothic|proxima/.test(
      combined
    );

  const cssFamily =
    matchedFamily === 'Liberation Sans' && isGeometricSans
      ? `"Inter", "Liberation Sans", sans-serif`
      : `"${matchedFamily}", sans-serif`;

  return {
    originalName: rawFontName,
    cleanName: clean,
    matchedFamily,
    cssFamily,
    ttfFile: getTtfFilename(matchedFamily, weight, isItalic),
    standard14Font: std14,
    weight,
    isItalic,
    isSubstituted,
    isCustom: false,
    reason,
  };
}

const fontBytesCache = new Map<string, Uint8Array>();

export async function loadBundledFontBytes(
  family: string,
  weight: number,
  isItalic: boolean,
  customFonts: CustomFontEntry[] = []
): Promise<Uint8Array> {
  const custom = customFonts.find((cf) => cf.name === family);
  if (custom) return custom.bytes;

  const normalized = resolveBundledFontFamily(family);
  const ttfFile = getTtfFilename(normalized, weight, isItalic);

  const cached = fontBytesCache.get(ttfFile);
  if (cached) return cached;

  const res = await fetch(`/fonts/${ttfFile}`, { credentials: 'same-origin' });
  if (!res.ok) {
    throw new Error(`Failed to load local font /fonts/${ttfFile}`);
  }
  const bytes = new Uint8Array(await res.arrayBuffer());
  fontBytesCache.set(ttfFile, bytes);
  return bytes;
}
