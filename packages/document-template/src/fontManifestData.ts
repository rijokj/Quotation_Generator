export interface FontAssetEntry {
  family: 'Carlito' | 'Liberation Sans' | 'Noto Sans Arabic';
  filename: string;
  format: 'woff2' | 'truetype';
  weight: 400 | 700;
  style: 'normal' | 'italic';
  mimeType: string;
}

export const BUNDLED_FONT_MANIFEST: readonly FontAssetEntry[] = [
  {
    family: 'Carlito',
    filename: 'carlito-latin-400-normal.woff2',
    format: 'woff2',
    weight: 400,
    style: 'normal',
    mimeType: 'font/woff2',
  },
  {
    family: 'Carlito',
    filename: 'carlito-latin-700-normal.woff2',
    format: 'woff2',
    weight: 700,
    style: 'normal',
    mimeType: 'font/woff2',
  },
  {
    family: 'Carlito',
    filename: 'carlito-latin-400-italic.woff2',
    format: 'woff2',
    weight: 400,
    style: 'italic',
    mimeType: 'font/woff2',
  },
  {
    family: 'Carlito',
    filename: 'carlito-latin-700-italic.woff2',
    format: 'woff2',
    weight: 700,
    style: 'italic',
    mimeType: 'font/woff2',
  },
  {
    family: 'Liberation Sans',
    filename: 'LiberationSans-Regular.ttf',
    format: 'truetype',
    weight: 400,
    style: 'normal',
    mimeType: 'font/ttf',
  },
  {
    family: 'Liberation Sans',
    filename: 'LiberationSans-Bold.ttf',
    format: 'truetype',
    weight: 700,
    style: 'normal',
    mimeType: 'font/ttf',
  },
  {
    family: 'Noto Sans Arabic',
    filename: 'noto-sans-arabic-arabic-400-normal.woff2',
    format: 'woff2',
    weight: 400,
    style: 'normal',
    mimeType: 'font/woff2',
  },
  {
    family: 'Noto Sans Arabic',
    filename: 'noto-sans-arabic-arabic-700-normal.woff2',
    format: 'woff2',
    weight: 700,
    style: 'normal',
    mimeType: 'font/woff2',
  },
] as const;
