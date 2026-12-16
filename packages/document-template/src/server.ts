import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { QuotationDocument } from './QuotationDocument.js';
import { buildEmbeddedFontFaceCss, verifyBundledFontsExist } from './fontManifest.js';
import type { QuotationDocumentData } from './types.js';

export * from './index.js';
export { buildEmbeddedFontFaceCss, verifyBundledFontsExist };

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export function loadTokensCss(): string {
  const candidates = [
    path.join(__dirname, 'tokens.css'),
    path.resolve(__dirname, '../src/tokens.css'),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) {
      return fs.readFileSync(candidate, 'utf8');
    }
  }
  throw new Error('Could not locate tokens.css inside @phoenix/document-template');
}

export function renderQuotationHtml(params: {
  data: QuotationDocumentData;
  fontsDir: string;
  cssVariableOverrides?: Record<string, string>;
}): string {
  const tokensCss = loadTokensCss();
  const fontsCss = buildEmbeddedFontFaceCss(params.fontsDir);
  const overrideRules = params.cssVariableOverrides
    ? Object.entries(params.cssVariableOverrides)
        .map(([k, v]) => `${k}: ${v};`)
        .join(' ')
    : '';
  const bodyMarkup = renderToStaticMarkup(React.createElement(QuotationDocument, { data: params.data }));

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <style>
    ${fontsCss}
    ${tokensCss}
    :root { ${overrideRules} }
    html, body { margin: 0; padding: 0; background: var(--color-white); }
  </style>
</head>
<body>
  ${bodyMarkup}
</body>
</html>`;
}
