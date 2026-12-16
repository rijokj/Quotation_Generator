import { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, CheckCircle2, Minus, Plus } from 'lucide-react';
import {
  QuotationDocument,
  type LayoutMode,
  type QuotationDocumentData,
} from '@phoenix/document-template';
import { api } from '../../services/api';
import type { QuotationFormValues } from './quotationFormSchema';

const A4_WIDTH_PX = 793.7; // 210mm @ 96dpi
const A4_HEIGHT_PX = 1122.5; // 297mm @ 96dpi

interface LiveA4PreviewProps {
  values: QuotationFormValues;
  referenceNumber?: string;
  revision?: number;
  onChangeSmartFit: (next: boolean) => void;
  onChangeLayoutMode: (next: LayoutMode) => void;
  onChangeFontScale: (next: number) => void;
}

function formatLongDate(isoDate: string): string {
  const parsed = new Date(`${isoDate}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) {
    return isoDate;
  }
  return parsed.toLocaleDateString('en-US', {
    month: 'long',
    day: '2-digit',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

export function LiveA4Preview({
  values,
  referenceNumber,
  revision = 0,
  onChangeSmartFit,
  onChangeLayoutMode,
  onChangeFontScale,
}: LiveA4PreviewProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const measureRef = useRef<HTMLDivElement>(null);
  const [previewWidth, setPreviewWidth] = useState(460);
  const [estimatedPages, setEstimatedPages] = useState(1);
  const [letterheadUrl, setLetterheadUrl] = useState<string | undefined>(undefined);
  const [sealUrl, setSealUrl] = useState<string | undefined>(undefined);

  // Fetch authenticated protected brand assets as blob URLs
  useEffect(() => {
    let active = true;
    const createdUrls: string[] = [];

    const loadAsset = async (type: 'letterhead' | 'seal', setter: (url: string) => void) => {
      try {
        const res = await api.get<Blob>(`/assets/active/${type}`, { responseType: 'blob' });
        if (!active) return;
        const url = URL.createObjectURL(res.data);
        createdUrls.push(url);
        setter(url);
      } catch {
        // Asset preview gracefully omitted if unauthenticated or missing
      }
    };

    void loadAsset('letterhead', setLetterheadUrl);
    void loadAsset('seal', setSealUrl);

    return () => {
      active = false;
      for (const url of createdUrls) {
        URL.revokeObjectURL(url);
      }
    };
  }, []);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const updateWidth = () => {
      setPreviewWidth(Math.max(240, el.clientWidth));
    };
    updateWidth();

    const observer = new ResizeObserver(updateWidth);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const docData: QuotationDocumentData = useMemo(
    () => ({
      referenceNumber: values.referenceNumber?.trim() || referenceNumber || 'PA-2026-12-201',
      revision,
      type: values.type,
      titleBanner: values.titleBanner || 'Proposal Title',
      dateFormatted: formatLongDate(values.proposalDate),
      client: {
        name: values.client.name || 'Client Name',
        attention: values.client.attention || '',
      },
      property: {
        location: values.property.location || 'Property Location',
      },
      subject: values.subject || 'Subject',
      table2Title: values.table2Title || undefined,
      table2Headers: [values.table2HeaderCol1 || 'Feature', values.table2HeaderCol2 || 'Details'],
      features: values.features.map((row, idx) => ({
        label: row.label || `Item ${idx + 1}`,
        value: row.value || '',
        order: idx + 1,
        isVisible: row.isVisible,
      })),
      paragraphs: {
        utilities: values.paragraphs.utilities,
        availabilityLine: values.paragraphs.availabilityLine,
        closing: values.paragraphs.closing,
        amenitiesTitle: values.paragraphs.amenitiesTitle,
        amenitySubsections: values.paragraphs.amenitySubsections,
        locations: values.paragraphs.locations,
        orders: values.paragraphs.orders,
        styles: values.paragraphs.styles,
        customParagraphs: values.paragraphs.customParagraphs,
      },
      senders:
        values.senders.length > 0
          ? values.senders.map((s) => ({
              senderId: s.senderId ?? undefined,
              name: s.name,
              mobile: s.mobile,
              title: s.title,
            }))
          : [{ name: 'Selected Signatory', mobile: '+971 5X XXX XXXX' }],
      layout: {
        paperSize: 'A4',
        orientation: 'portrait',
        smartFit: values.layout.smartFit,
        layoutMode: values.layout.layoutMode,
        fontScale: values.layout.fontScale,
      },
      assets: {
        letterheadSrc: letterheadUrl,
        sealSrc: sealUrl,
        sealAspectRatio: 1.4492,
      },
    }),
    [values, referenceNumber, revision, letterheadUrl, sealUrl],
  );

  // Measure unscaled document height to estimate A4 page count
  useEffect(() => {
    const el = measureRef.current?.firstElementChild as HTMLElement | null;
    if (!el) return;
    const height = el.scrollHeight;
    // Allow 4px tolerance for subpixel rounding
    const pages = height <= A4_HEIGHT_PX + 4 ? 1 : Math.ceil(height / A4_HEIGHT_PX);
    setEstimatedPages(pages);
  }, [docData]);

  const scale = Math.min(1, previewWidth / A4_WIDTH_PX);
  const scaledHeight = A4_HEIGHT_PX * estimatedPages * scale;
  const effectiveCalibriPt = Number((9.5 * values.layout.fontScale).toFixed(1));

  return (
    <div className="bg-white rounded-xl border border-slate-200 p-3.5 space-y-3">
      {/* Preview Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-200">
        <div className="flex items-center gap-2">
          <span className="text-xs font-bold uppercase tracking-wide text-slate-600">
            Live A4 Preview
          </span>
          {estimatedPages === 1 ? (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
              <CheckCircle2 className="w-3.5 h-3.5" />1 Page A4
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold bg-amber-50 text-amber-800 border border-amber-200">
              <AlertTriangle className="w-3.5 h-3.5" />
              Est. {estimatedPages} Pages
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={values.layout.smartFit}
              onChange={(e) => onChangeSmartFit(e.target.checked)}
              className="w-4 h-4 accent-[#17365D]"
            />
            <span>Auto Fit</span>
          </label>

          <select
            aria-label="Preview layout density"
            value={values.layout.layoutMode}
            onChange={(e) => onChangeLayoutMode(e.target.value as LayoutMode)}
            className="text-xs px-2 py-1.5 rounded-md border border-slate-300 bg-white"
          >
            <option value="standard">Standard</option>
            <option value="compact">Compact</option>
          </select>

          <div className="inline-flex items-center border border-slate-300 rounded-md overflow-hidden">
            <button
              type="button"
              aria-label="Decrease font size"
              onClick={() =>
                onChangeFontScale(Math.max(0.84, Number((values.layout.fontScale - 0.05).toFixed(2))))
              }
              className="px-2 py-1.5 hover:bg-slate-100 cursor-pointer"
            >
              <Minus className="w-3.5 h-3.5" />
            </button>
            <span className="px-2 text-xs font-semibold text-slate-700">
              {effectiveCalibriPt}pt
            </span>
            <button
              type="button"
              aria-label="Increase font size"
              onClick={() =>
                onChangeFontScale(Math.min(1.15, Number((values.layout.fontScale + 0.05).toFixed(2))))
              }
              className="px-2 py-1.5 hover:bg-slate-100 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Overflow Guidance Banner */}
      {estimatedPages > 1 ? (
        <div
          role="status"
          className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900 flex items-start gap-2"
        >
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" />
          <div>
            <strong>Overflow warning:</strong> Content currently exceeds one A4 portrait page (
            {estimatedPages} pages estimated).{' '}
            {values.layout.smartFit
              ? 'Server Smart Fit will adjust spacing and font sizes down to the 8 pt Calibri floor, or you can switch to Compact layout, hide optional rows, or shorten descriptions.'
              : 'Enable Auto Fit, switch to Compact layout, or shorten content to fit one page.'}
          </div>
        </div>
      ) : null}

      {/* Scaled A4 Viewport Container */}
      <div
        ref={containerRef}
        className="w-full overflow-hidden rounded-lg border border-slate-300 bg-slate-100 p-1"
      >
        <div
          style={{
            width: `${A4_WIDTH_PX * scale}px`,
            height: `${scaledHeight}px`,
            margin: '0 auto',
            overflow: 'hidden',
          }}
        >
          <div
            ref={measureRef}
            style={{
              width: `${A4_WIDTH_PX}px`,
              transform: `scale(${scale})`,
              transformOrigin: 'top left',
              boxShadow: '0 2px 10px rgba(0,0,0,0.12)',
            }}
          >
            <QuotationDocument data={docData} />
          </div>
        </div>
      </div>
    </div>
  );
}
