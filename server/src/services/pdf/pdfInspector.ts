export interface PdfInspectionResult {
  pageCount: number;
  mediaBoxes: Array<{ widthPt: number; heightPt: number }>;
  isA4Portrait: boolean;
  embeddedFonts: string[];
  hasTextContent: boolean;
}

/**
 * Inspects a generated PDF buffer without external binary dependencies.
 * Verifies page count, A4 MediaBox dimensions (595.x x 842.x pt), embedded fonts, and text presence.
 */
export function inspectPdfBuffer(buffer: Buffer): PdfInspectionResult {
  const raw = buffer.toString('latin1');

  const pageMatches = raw.match(/\/Type\s*\/Page\b(?!s)/g);
  const pageCount = pageMatches ? pageMatches.length : 0;

  const mediaBoxes: Array<{ widthPt: number; heightPt: number }> = [];
  const boxRegex = /\/MediaBox\s*\[\s*([\d.-]+)\s+([\d.-]+)\s+([\d.-]+)\s+([\d.-]+)\s*\]/g;
  for (const match of raw.matchAll(boxRegex)) {
    const x0 = Number(match[1]);
    const y0 = Number(match[2]);
    const x1 = Number(match[3]);
    const y1 = Number(match[4]);
    mediaBoxes.push({
      widthPt: Number((x1 - x0).toFixed(2)),
      heightPt: Number((y1 - y0).toFixed(2)),
    });
  }

  // Standard A4 portrait is 595.28 x 841.89 pt (allow +-3pt tolerance)
  const isA4Portrait =
    mediaBoxes.length > 0 &&
    mediaBoxes.every(
      (b) => Math.abs(b.widthPt - 595.28) <= 3 && Math.abs(b.heightPt - 841.89) <= 3,
    );

  const fontMatches = Array.from(raw.matchAll(/\/BaseFont\s*\/([^\s/\[\]>]+)/g)).map(
    (m) => m[1],
  );
  const embeddedFonts = Array.from(new Set(fontMatches)).sort();

  const hasTextContent =
    embeddedFonts.length > 0 || raw.includes('BT') || raw.includes('/Font');

  return {
    pageCount,
    mediaBoxes,
    isA4Portrait,
    embeddedFonts,
    hasTextContent,
  };
}
