import fs from 'node:fs';
import path from 'node:path';
import { BUNDLED_FONT_MANIFEST } from './fontManifestData.js';

export * from './fontManifestData.js';

export function verifyBundledFontsExist(fontsDir: string): {
  allPresent: boolean;
  missingFiles: string[];
} {
  const missingFiles: string[] = [];
  for (const entry of BUNDLED_FONT_MANIFEST) {
    const fullPath = path.join(fontsDir, entry.filename);
    if (!fs.existsSync(fullPath)) {
      missingFiles.push(entry.filename);
    }
  }
  return {
    allPresent: missingFiles.length === 0,
    missingFiles,
  };
}

export function buildEmbeddedFontFaceCss(fontsDir: string): string {
  const blocks: string[] = [];
  for (const entry of BUNDLED_FONT_MANIFEST) {
    const fullPath = path.join(fontsDir, entry.filename);
    const data = fs.readFileSync(fullPath);
    const base64 = data.toString('base64');
    blocks.push(
      `@font-face { font-family: "${entry.family}"; src: url("data:${entry.mimeType};base64,${base64}") format("${entry.format}"); font-weight: ${entry.weight}; font-style: ${entry.style}; font-display: swap; }`,
    );
  }
  return blocks.join('\n');
}
