/**
 * Canonical design tokens mirroring packages/document-template/src/tokens.css.
 * Any change to brand typography or colours requires bumping BRAND_TOKEN_VERSION
 * and templateVersion so historical quotations preserve their original look.
 */

export const BRAND_TOKEN_VERSION = 1 as const;

export const BRAND_FONTS = {
  body: 'Calibri, Carlito, "Noto Sans Arabic", sans-serif',
  strong: 'Arial, "Liberation Sans", "Noto Sans Arabic", sans-serif',
} as const;

export const BRAND_COLORS = {
  navy: '#17365D',
  label: '#BDD7EE',
  white: '#FFFFFF',
  black: '#000000',
} as const;

export const CSS_TOKEN_NAMES = {
  fontBody: '--font-body',
  fontStrong: '--font-strong',
  colorNavy: '--color-navy',
  colorLabel: '--color-label',
  colorWhite: '--color-white',
  colorBlack: '--color-black',
} as const;

export const TYPOGRAPHY_STARTING_PT = {
  mainTitle: 13.5,
  tableHeading: 9.5,
  tableContent: 9.5,
  paragraphs: 9.5,
  signature: 9.5,
  footer: 7.5,
} as const;

/**
 * Per-font practical legibility floors for Smart Fit.
 * Calibri/Carlito renders smaller x-height than Arial at equal pt size,
 * so body text stops at 8 pt while footer may step down to 6.5 pt.
 */
export const PER_FONT_MIN_PT = {
  calibriBody: 8.0,
  arialStrong: 8.5,
  footer: 6.5,
} as const;

export const LETTERHEAD_SAFE_BOUNDS_MM = {
  pageWidthMm: 210,
  pageHeightMm: 297,
  minMarginTopMm: 49,
  defaultMarginTopMm: 51,
  minMarginBottomMm: 28,
  defaultMarginBottomMm: 30,
  minMarginXMm: 10,
  defaultMarginXMm: 15,
} as const;
