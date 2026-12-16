import type { Page } from 'puppeteer';
import {
  LETTERHEAD_SAFE_BOUNDS_MM,
  PER_FONT_MIN_PT,
  TYPOGRAPHY_STARTING_PT,
  type QuotationDocumentData,
} from '@phoenix/document-template';
import { renderQuotationHtml } from '@phoenix/document-template/server';
import { FONTS_DIR } from '../../config/env.js';
import { pdfRenderQueue } from './browserQueue.js';
import { inspectPdfBuffer, type PdfInspectionResult } from './pdfInspector.js';

export interface SmartFitFloors {
  calibriBodyMinPt: number;
  arialStrongMinPt: number;
  footerMinPt: number;
  marginTopMinMm: number;
  marginBottomMinMm: number;
  marginXMinMm: number;
}

export interface OverflowWarning {
  code: 'OVERFLOW_WARNING';
  message: string;
  pageCount: number;
  scrollHeightPx: number;
  maxSinglePagePx: number;
  suggestions: string[];
}

export interface SmartFitRenderResult {
  pdfBuffer: Buffer;
  inspection: PdfInspectionResult;
  fittedSinglePage: boolean;
  appliedSteps: string[];
  finalCssVars: Record<string, string>;
  overflowWarning: OverflowWarning | null;
  durationMs: number;
}

const DEFAULT_FLOORS: SmartFitFloors = {
  calibriBodyMinPt: PER_FONT_MIN_PT.calibriBody,
  arialStrongMinPt: PER_FONT_MIN_PT.arialStrong,
  footerMinPt: PER_FONT_MIN_PT.footer,
  marginTopMinMm: LETTERHEAD_SAFE_BOUNDS_MM.minMarginTopMm,
  marginBottomMinMm: LETTERHEAD_SAFE_BOUNDS_MM.minMarginBottomMm,
  marginXMinMm: LETTERHEAD_SAFE_BOUNDS_MM.minMarginXMm,
};

const PRINTABLE_A4_HEIGHT_PX = 1122.52; // 297mm @ 96dpi
const HEIGHT_TOLERANCE_PX = 2;

async function measureRootScrollHeight(page: Page): Promise<number> {
  return page.evaluate(() => {
    const root = document.querySelector('.pa-document-root') as HTMLElement | null;
    if (!root) return document.documentElement.scrollHeight;
    // Temporarily clear min-height so scrollHeight reflects true content height
    const prevMinHeight = root.style.minHeight;
    root.style.minHeight = '0px';
    const contentHeight = root.scrollHeight;
    root.style.minHeight = prevMinHeight;
    return contentHeight;
  });
}

async function applyCssVarsInPage(page: Page, vars: Record<string, string>): Promise<void> {
  await page.evaluate((entries) => {
    const root = document.documentElement;
    for (const [key, value] of Object.entries(entries)) {
      root.style.setProperty(key, value);
    }
  }, vars);
}

/**
 * Generates an A4 PDF inside a single open Puppeteer browser page.
 * Runs the bounded 6-step Smart Fit CSS-variable adjustment loop in-page
 * before exporting ONE final PDF for real-PDF verification.
 */
export async function renderQuotationPdf(params: {
  data: QuotationDocumentData;
  floors?: Partial<SmartFitFloors>;
  fontsDir?: string;
  cssVariableOverrides?: Record<string, string>;
  capturePreviewPng?: boolean;
}): Promise<SmartFitRenderResult & { previewPngBuffer?: Buffer }> {
  const startedAt = Date.now();
  const floors: SmartFitFloors = { ...DEFAULT_FLOORS, ...(params.floors ?? {}) };
  const fontsDir = params.fontsDir ?? FONTS_DIR;
  const html = renderQuotationHtml({
    data: params.data,
    fontsDir,
    cssVariableOverrides: params.cssVariableOverrides,
  });

  return pdfRenderQueue.runInPage(async (page) => {
    await page.setViewport({ width: 794, height: 1123, deviceScaleFactor: 2 });
    await page.setContent(html, { waitUntil: 'load' });
    await page.emulateMediaType('print');

    // Force-load all bundled @font-face entries before measuring height
    await page.evaluate(async () => {
      await Promise.all(Array.from(document.fonts).map((f) => f.load()));
      await document.fonts.ready;
    });

    const appliedSteps: string[] = [];
    const finalCssVars: Record<string, string> = {};
    const setVar = async (key: string, value: string) => {
      finalCssVars[key] = value;
      await applyCssVarsInPage(page, { [key]: value });
    };

    const fitsOnePage = async () => {
      const h = await measureRootScrollHeight(page);
      return { fits: h <= PRINTABLE_A4_HEIGHT_PX + HEIGHT_TOLERANCE_PX, height: h };
    };

    let current = await measureRootScrollHeight(page);

    if (params.data.layout.smartFit && current > PRINTABLE_A4_HEIGHT_PX + HEIGHT_TOLERANCE_PX) {
      // Step 1: Reduce unnecessary paragraph spacing
      for (const gap of ['5pt', '3.5pt', '2pt']) {
        await setVar('--doc-para-gap', gap);
        const check = await fitsOnePage();
        current = check.height;
        if (check.fits) break;
      }
      appliedSteps.push('step1_paragraph_spacing');

      // Step 2: Reduce table cell padding & row spacing
      if (current > PRINTABLE_A4_HEIGHT_PX + HEIGHT_TOLERANCE_PX) {
        for (const [py, px] of [
          ['2.5pt', '5pt'],
          ['1.8pt', '4.5pt'],
          ['1.2pt', '4pt'],
        ]) {
          await setVar('--doc-cell-py', py);
          await setVar('--doc-cell-px', px);
          const check = await fitsOnePage();
          current = check.height;
          if (check.fits) break;
        }
        appliedSteps.push('step2_table_cell_padding');
      }

      // Step 3: Adjust column widths & text wrapping
      if (current > PRINTABLE_A4_HEIGHT_PX + HEIGHT_TOLERANCE_PX) {
        for (const [lblW, valW] of [
          ['33%', '67%'],
          ['29%', '71%'],
        ]) {
          await setVar('--doc-col-label-width', lblW);
          await setVar('--doc-col-value-width', valW);
          const check = await fitsOnePage();
          current = check.height;
          if (check.fits) break;
        }
        appliedSteps.push('step3_column_widths');
      }

      // Step 4: Step down font sizes in -0.25pt increments down to per-font floors
      if (current > PRINTABLE_A4_HEIGHT_PX + HEIGHT_TOLERANCE_PX) {
        const startBody =
          params.data.layout.layoutMode === 'compact' ? 8.8 : TYPOGRAPHY_STARTING_PT.tableContent;
        const startHeading =
          params.data.layout.layoutMode === 'compact' ? 9.0 : TYPOGRAPHY_STARTING_PT.tableHeading;
        const startTitle =
          params.data.layout.layoutMode === 'compact' ? 12.5 : TYPOGRAPHY_STARTING_PT.mainTitle;

        let bodyPt = startBody;
        let headingPt = startHeading;
        let titlePt = startTitle;

        while (bodyPt > floors.calibriBodyMinPt) {
          bodyPt = Math.max(floors.calibriBodyMinPt, Number((bodyPt - 0.25).toFixed(2)));
          headingPt = Math.max(floors.arialStrongMinPt, Number((headingPt - 0.25).toFixed(2)));
          titlePt = Math.max(11.0, Number((titlePt - 0.35).toFixed(2)));

          await applyCssVarsInPage(page, {
            '--doc-table-body-size': `${bodyPt}pt`,
            '--doc-paragraph-size': `${bodyPt}pt`,
            '--doc-signature-size': `${bodyPt}pt`,
            '--doc-table-heading-size': `${headingPt}pt`,
            '--doc-title-size': `${titlePt}pt`,
          });
          Object.assign(finalCssVars, {
            '--doc-table-body-size': `${bodyPt}pt`,
            '--doc-paragraph-size': `${bodyPt}pt`,
            '--doc-signature-size': `${bodyPt}pt`,
            '--doc-table-heading-size': `${headingPt}pt`,
            '--doc-title-size': `${titlePt}pt`,
          });

          const check = await fitsOnePage();
          current = check.height;
          if (check.fits) break;
        }
        appliedSteps.push('step4_font_size_stepdown');
      }

      // Step 5: Reduce page margins only within letterhead safe limits
      if (current > PRINTABLE_A4_HEIGHT_PX + HEIGHT_TOLERANCE_PX) {
        await applyCssVarsInPage(page, {
          '--doc-margin-top': `${floors.marginTopMinMm}mm`,
          '--doc-margin-bottom': `${floors.marginBottomMinMm}mm`,
          '--doc-margin-x': `${floors.marginXMinMm}mm`,
        });
        Object.assign(finalCssVars, {
          '--doc-margin-top': `${floors.marginTopMinMm}mm`,
          '--doc-margin-bottom': `${floors.marginBottomMinMm}mm`,
          '--doc-margin-x': `${floors.marginXMinMm}mm`,
        });
        const check = await fitsOnePage();
        current = check.height;
        appliedSteps.push('step5_safe_margins');
      }

      // Step 6: Compact signature spacing while preserving seal aspect ratio
      if (current > PRINTABLE_A4_HEIGHT_PX + HEIGHT_TOLERANCE_PX) {
        for (const sigGap of ['4pt', '2pt']) {
          await setVar('--doc-sig-gap', sigGap);
          const check = await fitsOnePage();
          current = check.height;
          if (check.fits) break;
        }
        appliedSteps.push('step6_signature_spacing');
      }
    }

    // Prevent trailing blank page when min-height: 297mm hits exact boundary
    await page.evaluate(() => {
      const root = document.querySelector('.pa-document-root') as HTMLElement | null;
      if (root && root.scrollHeight <= 1125) {
        root.style.minHeight = '296.5mm';
      }
    });

    let previewPngBuffer: Buffer | undefined;
    if (params.capturePreviewPng) {
      const shot = await page.screenshot({ type: 'png', fullPage: false });
      previewPngBuffer = Buffer.from(shot);
    }

    // Step 7 Exit Verification: Export ONE final PDF buffer and validate
    const pdfBytes = await page.pdf({
      format: 'A4',
      printBackground: true,
      margin: { top: 0, right: 0, bottom: 0, left: 0 },
    });
    const pdfBuffer = Buffer.from(pdfBytes);
    const inspection = inspectPdfBuffer(pdfBuffer);

    const fittedSinglePage = inspection.pageCount === 1;
    let overflowWarning: OverflowWarning | null = null;

    if (inspection.pageCount > 1) {
      overflowWarning = {
        code: 'OVERFLOW_WARNING',
        message: `Content spans ${inspection.pageCount} pages even at minimum readable thresholds (${floors.calibriBodyMinPt}pt Calibri). No content was clipped.`,
        pageCount: inspection.pageCount,
        scrollHeightPx: current,
        maxSinglePagePx: Math.round(PRINTABLE_A4_HEIGHT_PX),
        suggestions: [
          'Shorten long feature descriptions or paragraphs.',
          'Hide optional rows in Table 2.',
          'Switch layout density to Compact if not already enabled.',
        ],
      };
    }

    return {
      pdfBuffer,
      inspection,
      fittedSinglePage,
      appliedSteps,
      finalCssVars,
      overflowWarning,
      durationMs: Date.now() - startedAt,
      previewPngBuffer,
    };
  });
}
