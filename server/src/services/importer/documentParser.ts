import { createRequire } from 'node:module';
import JSZip from 'jszip';
import type {
  AmenitySubsection,
  ProposalType,
  QuotationFeatureRow,
  SenderSignatory,
} from '@phoenix/document-template';

const require = createRequire(import.meta.url);
// word-extractor is CommonJS
const WordExtractor = require('word-extractor') as new () => {
  extract: (buffer: Buffer) => Promise<{
    getBody: () => string;
    getHeaders?: () => string;
    getFooters?: () => string;
  }>;
};

export interface ExtractedPropertyMeta {
  plotNumber: string;
  propertyType: string;
  rooms: string;
  capacity: string;
  mohreRegistration: string;
  washrooms: string;
  kitchenDining: string;
  ac: string;
  laundry: string;
  elevators: string;
  includedServices: string;
  commercialTerms: string;
  availability: string;
}

export interface ParsedProposalResult {
  parseSource: 'docx' | 'doc' | 'pdf';
  confidence: 'high' | 'medium' | 'low';
  warnings: string[];
  type: ProposalType;
  referenceNumber: string;
  revision: number;
  proposalDateIso: string;
  titleBanner: string;
  subject: string;
  client: {
    name: string;
    attention: string;
  };
  property: {
    location: string;
    meta: ExtractedPropertyMeta;
  };
  table2Title: string;
  table2Headers: [string, string];
  features: QuotationFeatureRow[];
  paragraphs: {
    utilities: string;
    availabilityLine: string;
    closing: string;
    amenitiesTitle: string;
    amenitySubsections: AmenitySubsection[];
  };
  senders: SenderSignatory[];
}

function decodeXmlEntities(text: string): string {
  return text
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#x([0-9a-fA-F]+);/g, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(parseInt(dec, 10)));
}

function extractParagraphTextFromXml(pXml: string): string {
  const tokens: string[] = [];
  const tokenRegex = /<w:t\b[^>]*>([\s\S]*?)<\/w:t>|<w:tab\b[^>]*\/>|<w:br\b[^>]*\/>/g;
  let m: RegExpExecArray | null;
  while ((m = tokenRegex.exec(pXml)) !== null) {
    if (m[1] !== undefined) {
      tokens.push(decodeXmlEntities(m[1]));
    } else if (m[0].startsWith('<w:tab')) {
      tokens.push(' ');
    } else {
      tokens.push('\n');
    }
  }
  return tokens.join('').replace(/[ \t]+/g, ' ').trim();
}

function parseDocxTablesAndParagraphs(xml: string): {
  tables: string[][][];
  outsideParagraphs: string[];
} {
  const tables: string[][][] = [];
  const outsideParagraphs: string[] = [];

  // Split document XML around top-level <w:tbl>...</w:tbl> blocks
  const tblRegex = /<w:tbl\b[\s\S]*?<\/w:tbl>/g;
  let lastIdx = 0;
  let tblMatch: RegExpExecArray | null;

  const collectOutside = (chunk: string) => {
    const pMatches = chunk.match(/<w:p\b[\s\S]*?<\/w:p>/g) ?? [];
    for (const pXml of pMatches) {
      const txt = extractParagraphTextFromXml(pXml);
      if (txt) outsideParagraphs.push(txt);
    }
  };

  while ((tblMatch = tblRegex.exec(xml)) !== null) {
    if (tblMatch.index > lastIdx) {
      collectOutside(xml.slice(lastIdx, tblMatch.index));
    }
    lastIdx = tblRegex.lastIndex;

    const tblXml = tblMatch[0];
    const rows: string[][] = [];
    const trMatches = tblXml.match(/<w:tr\b[\s\S]*?<\/w:tr>/g) ?? [];
    for (const trXml of trMatches) {
      const cells: string[] = [];
      const tcMatches = trXml.match(/<w:tc\b[\s\S]*?<\/w:tc>/g) ?? [];
      for (const tcXml of tcMatches) {
        const pMatches = tcXml.match(/<w:p\b[\s\S]*?<\/w:p>/g) ?? [];
        const cellLines = pMatches
          .map((p) => extractParagraphTextFromXml(p))
          .filter(Boolean);
        cells.push(cellLines.join('\n').trim());
      }
      if (cells.some(Boolean)) {
        rows.push(cells);
      }
    }
    if (rows.length > 0) {
      tables.push(rows);
    }
  }

  if (lastIdx < xml.length) {
    collectOutside(xml.slice(lastIdx));
  }

  return { tables, outsideParagraphs };
}

function parseFlexibleDateIso(rawDate: string): string {
  const clean = rawDate.trim();
  if (!clean) return new Date().toISOString().slice(0, 10);

  // Check DD/MM/YYYY or DD-MM-YYYY
  const dmy = clean.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})$/);
  if (dmy) {
    const day = dmy[1].padStart(2, '0');
    const month = dmy[2].padStart(2, '0');
    const year = dmy[3].length === 2 ? `20${dmy[3]}` : dmy[3];
    const iso = `${year}-${month}-${day}`;
    if (!Number.isNaN(Date.parse(iso))) return iso;
  }

  const parsed = new Date(`${clean} UTC`);
  if (!Number.isNaN(parsed.getTime())) {
    return parsed.toISOString().slice(0, 10);
  }
  const fallback = new Date(clean);
  if (!Number.isNaN(fallback.getTime())) {
    return fallback.toISOString().slice(0, 10);
  }
  return new Date().toISOString().slice(0, 10);
}

function extractRefAndRevision(rawRef: string, filename: string): {
  referenceNumber: string;
  revision: number;
} {
  let text = rawRef.trim();
  let revision = 0;

  const revMatch = text.match(/\b(?:rev\.?|revision)\s*[-#:]?\s*0*(\d+)\b/i);
  if (revMatch) {
    revision = Number(revMatch[1]) || 0;
    text = text.replace(/\(\s*rev\.?[^)]*\)/i, '').replace(/\brev\.?\s*0*\d+\b/i, '').trim();
  }

  if (!text) {
    // Fallback to filename pattern: PA-2026-12-198 or Ref no. PA-198 or Ref No. 149
    const fullRef = filename.match(/\b(PA-\d{4}-\d{1,2}-\d{1,4})\b/i);
    if (fullRef) {
      text = fullRef[1].toUpperCase();
    } else {
      const shortRef = filename.match(/(?:ref\.?\s*no\.?\s*[-:]?\s*|PA-)(\d{2,4})/i);
      if (shortRef) {
        text = `PA-${shortRef[1]}`;
      }
    }
    const fnRev = filename.match(/\brev\.?\s*0*(\d+)\b/i);
    if (fnRev) {
      revision = Number(fnRev[1]) || 0;
    }
  }

  return { referenceNumber: text.trim(), revision };
}

function inferProposalType(
  titleBanner: string,
  subject: string,
  features: QuotationFeatureRow[],
  filename: string,
): ProposalType {
  const combined = [
    titleBanner,
    subject,
    filename,
    ...features.map((f) => `${f.label} ${f.value}`),
  ]
    .join(' ')
    .toLowerCase();

  if (
    combined.includes('sale proposal') ||
    combined.includes('asking sale price') ||
    combined.includes('tenure') ||
    combined.includes('freehold') ||
    combined.includes('plot number')
  ) {
    return 'sale';
  }
  return 'rental';
}

export function extractPropertyAttributesFromFeatures(
  features: QuotationFeatureRow[],
  utilitiesText: string,
  availabilityText: string,
): ExtractedPropertyMeta {
  const findVal = (...patterns: RegExp[]) => {
    for (const row of features) {
      const lbl = row.label.toLowerCase();
      if (patterns.some((rx) => rx.test(lbl))) {
        return row.value.trim();
      }
    }
    return '';
  };

  const commercialParts = features
    .filter((f) =>
      /rent|price|payment|deposit|commission|agency fee|cheque|ejari/i.test(f.label) &&
      f.value.trim(),
    )
    .map((f) => `${f.label}: ${f.value.trim()}`);

  return {
    plotNumber: findVal(/plot\s*(?:no|number|#)/i),
    propertyType: findVal(/property\s*type|building\s*structure/i),
    rooms: findVal(/total\s*rooms?|room\s*count|\brooms\b/i),
    capacity: findVal(/total\s*capacity|approved\s*occupancy|\bcapacity\b|\bpersons?\b/i),
    mohreRegistration: findVal(/mohre/i),
    washrooms: findVal(/washroom|bathroom|toilet|wc/i),
    kitchenDining: findVal(/kitchen|dining/i),
    ac: findVal(/air\s*conditioning|\ba\/?c\b/i),
    laundry: findVal(/laundry/i),
    elevators: findVal(/elevator|lift|vertical\s*transportation/i),
    includedServices: utilitiesText,
    commercialTerms: commercialParts.join(' | '),
    availability: availabilityText,
  };
}

function parseParagraphsAndSenders(lines: string[]): {
  paragraphs: ParsedProposalResult['paragraphs'];
  senders: SenderSignatory[];
} {
  let utilities = '';
  let availabilityLine = '';
  let amenitiesTitle = '';
  const amenitySubsections: AmenitySubsection[] = [];
  const closingLines: string[] = [];
  const senders: SenderSignatory[] = [];

  let inSignature = false;
  let currentSub: AmenitySubsection | null = null;
  let pendingSenderName = '';

  const noiseRx =
    /^(?:office\s+no|tel|email|phoenixaurauae@gmail\.com|\+971\s*55\s*651\s*2163|فونيكس)/i;

  for (const rawLine of lines) {
    const line = rawLine.replace(/\s+/g, ' ').trim();
    if (!line || noiseRx.test(line)) continue;

    if (/^best\s*regards/i.test(line)) {
      inSignature = true;
      currentSub = null;
      continue;
    }

    if (inSignature) {
      if (/^phoenix\s*aura\s*properties/i.test(line)) {
        continue;
      }
      const mobileMatch = line.match(/^(?:mobile|mob|tel|phone)\s*:?\s*(.+)$/i);
      if (mobileMatch) {
        if (pendingSenderName) {
          senders.push({
            name: pendingSenderName.replace(/\.$/, '').trim(),
            mobile: mobileMatch[1].trim(),
          });
          pendingSenderName = '';
        }
        continue;
      }
      // Inline "Name +971..."
      const inlinePhone = line.match(/^([A-Za-z .]+?)\s+(\+?\d[\d\s-]{6,})$/);
      if (inlinePhone) {
        senders.push({
          name: inlinePhone[1].replace(/\.$/, '').trim(),
          mobile: inlinePhone[2].trim(),
        });
        pendingSenderName = '';
        continue;
      }
      pendingSenderName = line;
      continue;
    }

    if (/^utilities\s*&?\s*services\s*:/i.test(line)) {
      utilities = line;
      currentSub = null;
      continue;
    }

    if (/^layout\s*&?\s*amenities$/i.test(line)) {
      amenitiesTitle = line;
      currentSub = null;
      continue;
    }

    if (
      amenitiesTitle &&
      (/^(?:ground\s*floor|upper\s*floors?|first\s*floor|facilities)/i.test(line) ||
        (line.endsWith(':') && line.length < 65))
    ) {
      currentSub = { heading: line, items: [] };
      amenitySubsections.push(currentSub);
      continue;
    }

    if (currentSub && /^[•\-*]/.test(line)) {
      const cleaned = line.replace(/^[•\-*]+\s*/, '').trim();
      if (cleaned) currentSub.items.push(cleaned);
      continue;
    }

    if (/^availability\s+is\s+subject/i.test(line)) {
      availabilityLine = line;
      currentSub = null;
      continue;
    }

    // Anything else in paragraph zone is either continuation of utilities or closing
    if (
      utilities &&
      closingLines.length === 0 &&
      !amenitiesTitle &&
      !availabilityLine &&
      /landlord|dewa|tenant|borne|amcs|cleaning/i.test(line)
    ) {
      utilities = `${utilities} ${line}`.trim();
      continue;
    }

    currentSub = null;
    closingLines.push(line);
  }

  return {
    paragraphs: {
      utilities,
      availabilityLine,
      closing: closingLines.join('\n'),
      amenitiesTitle,
      amenitySubsections,
    },
    senders,
  };
}

function parseFromStructuredTables(params: {
  parseSource: 'docx' | 'doc' | 'pdf';
  filename: string;
  table1Rows: string[][];
  table2Rows: string[][];
  extraParagraphLines: string[];
  bannerHint?: string;
  table2TitleHint?: string;
}): ParsedProposalResult {
  const warnings: string[] = [];
  let titleBanner = params.bannerHint ?? '';
  let clientName = '';
  let rawRef = '';
  let rawDate = '';
  let propertyLocation = '';
  let attention = '';
  let subject = '';

  // Parse Table 1 (4-col Phoenix Aura layout or 2-col key/value layout)
  for (const row of params.table1Rows) {
    if (row.length === 1 && row[0]) {
      if (!titleBanner) titleBanner = row[0];
      continue;
    }
    // Check if row is a banner spanning multiple merged cells (identical text)
    if (row.length >= 2 && row.every((c) => c === row[0]) && row[0]) {
      if (!titleBanner) titleBanner = row[0];
      continue;
    }
    for (let i = 0; i < row.length; i++) {
      const cell = row[i].replace(/\s+/g, ' ').trim();
      const lower = cell.toLowerCase();
      const next = (row[i + 1] ?? '').trim();

      if (/^client(?:\s*name)?$/i.test(lower) && next) {
        clientName = next;
        i++;
      } else if (/^ref\.?\s*no$/i.test(lower) && next) {
        rawRef = next;
        i++;
      } else if (/^date$/i.test(lower) && next) {
        rawDate = next;
        i++;
      } else if (/^property(?:\s*location)?$/i.test(lower) && next) {
        propertyLocation = next;
        i++;
      } else if (/^attention$/i.test(lower) && next) {
        attention = next;
        i++;
      } else if (/^subject$/i.test(lower) && next) {
        subject = next;
        i++;
      }
    }
  }

  // Parse Table 2
  let table2Headers: [string, string] = ['Feature', 'Details'];
  const features: QuotationFeatureRow[] = [];
  let order = 1;

  for (let r = 0; r < params.table2Rows.length; r++) {
    const row = params.table2Rows[r];
    if (row.length < 2) continue;
    const col1 = row[0].replace(/\s+/g, ' ').trim();
    const col2 = row.slice(1).join(' ').trim();
    if (!col1 && !col2) continue;

    if (
      r === 0 &&
      ((/^feature$/i.test(col1) && /details?/i.test(col2)) ||
        (/^parameter$/i.test(col1) && /details?/i.test(col2)))
    ) {
      table2Headers = [col1, col2];
      continue;
    }

    features.push({
      label: col1 || `Item ${order}`,
      value: col2,
      order: order++,
      isVisible: true,
    });
  }

  const { referenceNumber, revision } = extractRefAndRevision(rawRef, params.filename);
  const type = inferProposalType(titleBanner, subject, features, params.filename);

  if (!table2Headers[0] || table2Headers[0] === 'Feature') {
    if (type === 'sale' && features.some((f) => /asking sale price|tenure/i.test(f.label))) {
      table2Headers = ['Parameter', 'Property Details'];
    }
  }

  if (!propertyLocation) {
    const locFeature = features.find((f) => /^location$/i.test(f.label));
    if (locFeature) propertyLocation = locFeature.value;
  }

  const table2Title =
    params.table2TitleHint ||
    (type === 'sale' ? 'Property Overview & Specifications' : '');

  const { paragraphs, senders } = parseParagraphsAndSenders(params.extraParagraphLines);
  const meta = extractPropertyAttributesFromFeatures(
    features,
    paragraphs.utilities,
    paragraphs.availabilityLine,
  );

  if (!clientName) warnings.push('Client Name not found automatically');
  if (!propertyLocation) warnings.push('Property Location not found automatically');
  if (!referenceNumber) warnings.push('Reference Number not found; will be auto-assigned');
  if (features.length === 0) warnings.push('No Table 2 feature rows extracted');

  const confidence: ParsedProposalResult['confidence'] =
    warnings.length === 0
      ? 'high'
      : clientName && (propertyLocation || features.length > 0)
        ? 'medium'
        : 'low';

  return {
    parseSource: params.parseSource,
    confidence,
    warnings,
    type,
    referenceNumber,
    revision,
    proposalDateIso: parseFlexibleDateIso(rawDate),
    titleBanner:
      titleBanner ||
      (type === 'sale' ? 'SALE PROPOSAL | STAFF ACCOMMODATION' : 'Rental Proposal | Staff Accommodation'),
    subject: subject || titleBanner || params.filename.replace(/\.[^.]+$/, ''),
    client: {
      name: clientName || 'Unknown Client',
      attention,
    },
    property: {
      location: propertyLocation || 'Dubai, UAE',
      meta,
    },
    table2Title,
    table2Headers,
    features,
    paragraphs,
    senders,
  };
}

export async function parseDocxProposal(
  buffer: Buffer,
  filename: string,
): Promise<ParsedProposalResult> {
  const zip = await JSZip.loadAsync(buffer);
  const docFile = zip.file('word/document.xml');
  if (!docFile) {
    throw new Error('Invalid DOCX: missing word/document.xml');
  }
  const xml = await docFile.async('string');
  const { tables, outsideParagraphs } = parseDocxTablesAndParagraphs(xml);

  let table1Rows: string[][] = [];
  let table2Rows: string[][] = [];
  let bannerHint = '';
  let table2TitleHint = '';
  const extraParagraphLines: string[] = [];

  if (tables.length >= 2) {
    table1Rows = tables[0];
    table2Rows = tables[1];
  } else if (tables.length === 1) {
    const firstTable = tables[0];
    const hasClientLabel = firstTable.some((r) =>
      r.some((c) => /client\s*name|ref\.?\s*no/i.test(c)),
    );
    if (hasClientLabel) {
      table1Rows = firstTable;
    } else {
      table2Rows = firstTable;
    }
  }

  for (const line of outsideParagraphs) {
    if (!bannerHint && /proposal/i.test(line) && line.length < 120 && extraParagraphLines.length === 0) {
      bannerHint = line;
      continue;
    }
    if (!table2TitleHint && /^property\s*overview/i.test(line)) {
      table2TitleHint = line;
      continue;
    }
    extraParagraphLines.push(line);
  }

  return parseFromStructuredTables({
    parseSource: 'docx',
    filename,
    table1Rows,
    table2Rows,
    extraParagraphLines,
    bannerHint,
    table2TitleHint,
  });
}

function parseFreeTextLines(
  parseSource: 'doc' | 'pdf',
  filename: string,
  lines: string[],
): ParsedProposalResult {
  const table1Rows: string[][] = [];
  const table2Rows: string[][] = [];
  const extraParagraphLines: string[] = [];
  let bannerHint = '';
  let table2TitleHint = '';

  let inTable2 = false;
  let pastTable2 = false;

  for (const raw of lines) {
    const line = raw.replace(/\s+/g, ' ').trim();
    if (!line) continue;

    if (
      !bannerHint &&
      /(?:rental|sale)\s+proposal/i.test(line) &&
      !line.toLowerCase().startsWith('subject')
    ) {
      bannerHint = line;
      continue;
    }

    if (/^property\s*overview\s*&?\s*specifications$/i.test(line)) {
      table2TitleHint = line;
      continue;
    }

    if (/^(?:feature\s+details|parameter\s+property\s*details)$/i.test(line)) {
      inTable2 = true;
      pastTable2 = false;
      const parts = line.split(/\s{2,}|\t/);
      if (parts.length >= 2) {
        table2Rows.push([parts[0], parts.slice(1).join(' ')]);
      }
      continue;
    }

    if (!inTable2 && !pastTable2) {
      // Check Table 1 inline fields separated by tabs or double spaces or known keywords
      const clientMatch = line.match(/client\s*name\s+(.+?)(?:\s+ref\.?\s*no\s+(.+))?$/i);
      if (clientMatch) {
        table1Rows.push([
          'Client Name',
          clientMatch[1].trim(),
          ...(clientMatch[2] ? ['Ref No', clientMatch[2].trim()] : []),
        ]);
        continue;
      }
      const refMatch = line.match(/\bref\.?\s*no\.?\s*[:\s]+([A-Z0-9-]+)/i);
      if (refMatch) table1Rows.push(['Ref No', refMatch[1].trim()]);
      const dateMatch = line.match(/\bdate\s+([A-Za-z]+\s+\d{1,2},?\s+\d{4}|\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4})/i);
      if (dateMatch) table1Rows.push(['Date', dateMatch[1].trim()]);
      const locMatch = line.match(/property\s*location\s+(.+?)(?:\s+attention\s+(.+))?$/i);
      if (locMatch) {
        table1Rows.push([
          'Property Location',
          locMatch[1].trim(),
          ...(locMatch[2] ? ['Attention', locMatch[2].trim()] : []),
        ]);
        continue;
      }
      const subjMatch = line.match(/^subject\s+(.+)$/i);
      if (subjMatch) {
        table1Rows.push(['Subject', subjMatch[1].trim()]);
        continue;
      }
    }

    if (inTable2) {
      if (
        /^(?:utilities\s*&?\s*services|layout\s*&?\s*amenities|availability\s+is\s+subject|best\s*regards)/i.test(
          line,
        )
      ) {
        inTable2 = false;
        pastTable2 = true;
        extraParagraphLines.push(line);
        continue;
      }

      const tabSplit = raw.split(/\t|\s{3,}/).map((s) => s.trim()).filter(Boolean);
      if (tabSplit.length >= 2) {
        table2Rows.push([tabSplit[0], tabSplit.slice(1).join(' ')]);
        continue;
      }

      const knownLabels = [
        'Property Type',
        'MOHRE Registration',
        'Location',
        'Plot Number',
        'Tenure',
        'Building Structure',
        'Building Age',
        'Total Plot Area',
        'Total Built-Up Area (BUA)',
        'Total Room Count',
        'Total Rooms',
        'Approved Occupancy',
        'Total Capacity',
        'Vertical Transportation',
        'Washroom Facilities',
        'Kitchen & Dining',
        'Air Conditioning',
        'Asking Sale Price',
        'Total Annual Rent',
        'Rent',
        'Payment',
        'Ejari Fee',
        'Security Deposit',
        'Agency Commission',
        'Agency Fee',
      ];
      const matchedLabel = knownLabels.find((lbl) =>
        line.toLowerCase().startsWith(lbl.toLowerCase()),
      );
      if (matchedLabel) {
        const rest = line.slice(matchedLabel.length).replace(/^[:\s]+/, '').trim();
        table2Rows.push([matchedLabel, rest]);
        continue;
      }
      if (table2Rows.length > 0 && !line.includes('.')) {
        table2Rows[table2Rows.length - 1][1] = `${table2Rows[table2Rows.length - 1][1]}\n${line}`.trim();
        continue;
      }
      inTable2 = false;
      pastTable2 = true;
    }

    extraParagraphLines.push(line);
  }

  return parseFromStructuredTables({
    parseSource,
    filename,
    table1Rows,
    table2Rows,
    extraParagraphLines,
    bannerHint,
    table2TitleHint,
  });
}

export async function parseDocProposal(
  buffer: Buffer,
  filename: string,
): Promise<ParsedProposalResult> {
  const extractor = new WordExtractor();
  const extracted = await extractor.extract(buffer);
  const body = extracted.getBody() || '';
  const lines = body
    .split(/\r?\n/)
    .map((l) => l.trimEnd())
    .filter((l) => l.trim().length > 0);
  return parseFreeTextLines('doc', filename, lines);
}

interface PdfTextToken {
  x: number;
  y: number;
  str: string;
}

export async function parsePdfProposal(
  buffer: Buffer,
  filename: string,
): Promise<ParsedProposalResult> {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const data = new Uint8Array(buffer);
  const doc = await pdfjs.getDocument({ data, verbosity: 0 }).promise;

  const allTokens: Array<PdfTextToken & { page: number }> = [];
  for (let p = 1; p <= doc.numPages; p++) {
    const page = await doc.getPage(p);
    const textContent = await page.getTextContent();
    for (const it of textContent.items) {
      if ('str' in it && it.str.trim()) {
        allTokens.push({
          page: p,
          x: Math.round(it.transform[4]),
          y: Math.round(it.transform[5]),
          str: it.str,
        });
      }
    }
  }

  if (allTokens.length === 0) {
    // Scanned / image-only PDF fallback
    const { referenceNumber, revision } = extractRefAndRevision('', filename);
    const type: ProposalType = /sale/i.test(filename) ? 'sale' : 'rental';
    return {
      parseSource: 'pdf',
      confidence: 'low',
      warnings: [
        'PDF contains no selectable text (may be a scanned image). Please fill or attach the matching DOCX, or edit fields manually.',
      ],
      type,
      referenceNumber,
      revision,
      proposalDateIso: new Date().toISOString().slice(0, 10),
      titleBanner:
        type === 'sale'
          ? 'SALE PROPOSAL | STAFF ACCOMMODATION'
          : 'Rental Proposal | Staff Accommodation',
      subject: filename.replace(/\.[^.]+$/, ''),
      client: { name: 'Scanned PDF (Review Needed)', attention: '' },
      property: {
        location: 'Dubai, UAE',
        meta: extractPropertyAttributesFromFeatures([], '', ''),
      },
      table2Title: '',
      table2Headers: type === 'sale' ? ['Parameter', 'Property Details'] : ['Feature', 'Details'],
      features: [],
      paragraphs: {
        utilities: '',
        availabilityLine: '',
        closing: '',
        amenitiesTitle: '',
        amenitySubsections: [],
      },
      senders: [],
    };
  }

  // Group tokens by (page, lineY within 4pt)
  const sorted = [...allTokens].sort((a, b) => a.page - b.page || b.y - a.y || a.x - b.x);
  const rowGroups: Array<{ page: number; y: number; tokens: PdfTextToken[] }> = [];
  for (const tok of sorted) {
    const last = rowGroups[rowGroups.length - 1];
    if (last && last.page === tok.page && Math.abs(last.y - tok.y) <= 4) {
      last.tokens.push(tok);
    } else {
      rowGroups.push({ page: tok.page, y: tok.y, tokens: [tok] });
    }
  }
  for (const rg of rowGroups) {
    rg.tokens.sort((a, b) => a.x - b.x);
  }

  const joinTokens = (toks: PdfTextToken[]) =>
    toks
      .map((t) => t.str)
      .join(' ')
      .replace(/\s+([,.:;])/g, '$1')
      .replace(/\s+/g, ' ')
      .trim();

  // Identify Table 2 header row (Feature + Details OR Parameter + Property Details)
  let t2HeaderIdx = -1;
  let t2SplitX = 220;
  for (let i = 0; i < rowGroups.length; i++) {
    const lineText = joinTokens(rowGroups[i].tokens);
    if (/^(?:feature\s+details|parameter\s+property\s*details)$/i.test(lineText)) {
      t2HeaderIdx = i;
      if (rowGroups[i].tokens.length >= 2) {
        t2SplitX = rowGroups[i].tokens[1].x - 15;
      }
      break;
    }
  }

  // Extract Table 1 from lines above Table 2 (or top region)
  const table1Rows: string[][] = [];
  let bannerHint = '';
  let table2TitleHint = '';
  const table1EndIdx = t2HeaderIdx !== -1 ? t2HeaderIdx : Math.min(15, rowGroups.length);

  // Detect right-side Ref No/Date/Attention X threshold in Table 1
  let refLabelX = 330;
  for (let i = 0; i < table1EndIdx; i++) {
    const refTok = rowGroups[i].tokens.find((t) => /^ref\.?\s*no$/i.test(t.str.trim()));
    if (refTok) {
      refLabelX = refTok.x - 15;
      break;
    }
  }

  const extraParagraphLines: string[] = [];

  for (let i = 0; i < table1EndIdx; i++) {
    const rg = rowGroups[i];
    const fullLine = joinTokens(rg.tokens);
    if (/^(?:office\s+no|tel|phoenixaurauae@gmail\.com|\+971\s*55\s*651\s*2163)/i.test(fullLine)) {
      continue;
    }
    if (/^property\s*overview\s*&?\s*specifications$/i.test(fullLine)) {
      table2TitleHint = fullLine;
      continue;
    }
    if (
      !bannerHint &&
      /(?:rental|sale)\s+proposal/i.test(fullLine) &&
      !/^subject\b/i.test(fullLine)
    ) {
      bannerHint = fullLine;
      continue;
    }

    const leftTokens = rg.tokens.filter((t) => t.x < refLabelX);
    const rightTokens = rg.tokens.filter((t) => t.x >= refLabelX);

    const parsePairSide = (toks: PdfTextToken[]) => {
      if (toks.length === 0) return null;
      const lblX = toks[0].x;
      const firstStr = toks[0].str.trim();
      if (/^(?:client|property|subject|ref|date|attention)/i.test(firstStr)) {
        const valSplit = lblX + 70;
        const lbl = joinTokens(toks.filter((t) => t.x < valSplit));
        const val = joinTokens(toks.filter((t) => t.x >= valSplit));
        return [lbl, val] as const;
      }
      return ['', joinTokens(toks)] as const;
    };

    const leftPair = parsePairSide(leftTokens);
    const rightPair = parsePairSide(rightTokens);
    const rowCells: string[] = [];
    if (leftPair) rowCells.push(leftPair[0], leftPair[1]);
    if (rightPair) rowCells.push(rightPair[0], rightPair[1]);

    // Handle wrapped multi-line label/value rows (like "Property\nLocation" or wrapped Attention)
    if (
      leftPair &&
      !leftPair[0] &&
      leftPair[1] &&
      table1Rows.length > 0 &&
      !/^location$/i.test(leftPair[1])
    ) {
      table1Rows[table1Rows.length - 1][1] =
        `${table1Rows[table1Rows.length - 1][1]} ${leftPair[1]}`.trim();
    }
    if (rightPair && !rightPair[0] && rightPair[1] && table1Rows.length > 0) {
      const prev = table1Rows[table1Rows.length - 1];
      if (prev.length >= 4) {
        prev[3] = `${prev[3]}\n${rightPair[1]}`.trim();
      }
    }
    if ((leftPair && leftPair[0]) || (rightPair && rightPair[0])) {
      table1Rows.push(rowCells);
    }
  }

  // Extract Table 2 rows and post-Table-2 paragraphs
  const table2Rows: string[][] = [];
  if (t2HeaderIdx !== -1) {
    const headerToks = rowGroups[t2HeaderIdx].tokens;
    table2Rows.push([
      joinTokens(headerToks.filter((t) => t.x < t2SplitX)),
      joinTokens(headerToks.filter((t) => t.x >= t2SplitX)),
    ]);

    let inTable2 = true;
    for (let i = t2HeaderIdx + 1; i < rowGroups.length; i++) {
      const rg = rowGroups[i];
      const fullLine = joinTokens(rg.tokens);
      if (
        inTable2 &&
        /^(?:utilities\s*&?\s*services|layout\s*&?\s*amenities|availability\s+is\s+subject|best\s*regards|located\s+in|we\s+look\s+forward)/i.test(
          fullLine,
        )
      ) {
        inTable2 = false;
      }

      if (inTable2) {
        const leftTxt = joinTokens(rg.tokens.filter((t) => t.x < t2SplitX));
        const rightTxt = joinTokens(rg.tokens.filter((t) => t.x >= t2SplitX));

        // Stop Table 2 if there's only full-width prose at x <= t2SplitX without a right column
        if (leftTxt && !rightTxt && (leftTxt.length > 55 || leftTxt.includes('.'))) {
          inTable2 = false;
          extraParagraphLines.push(fullLine);
          continue;
        }

        if (leftTxt && rightTxt) {
          table2Rows.push([leftTxt, rightTxt]);
        } else if (!leftTxt && rightTxt && table2Rows.length > 1) {
          // Wrapped second line inside Table 2 value cell (e.g. "(Refundable)")
          const prevRow = table2Rows[table2Rows.length - 1];
          prevRow[1] = `${prevRow[1]}\n${rightTxt}`.trim();
        } else if (leftTxt && !rightTxt && table2Rows.length > 1) {
          // Wrapped second line in Table 2 label cell
          const prevRow = table2Rows[table2Rows.length - 1];
          prevRow[0] = `${prevRow[0]} ${leftTxt}`.trim();
        }
      } else {
        extraParagraphLines.push(fullLine);
      }
    }

    return parseFromStructuredTables({
      parseSource: 'pdf',
      filename,
      table1Rows,
      table2Rows,
      extraParagraphLines,
      bannerHint,
      table2TitleHint,
    });
  }

  // Fallback free-text PDF parsing if standard Table 2 header wasn't matched
  const fallbackLines = rowGroups.map((rg) => joinTokens(rg.tokens));
  return parseFreeTextLines('pdf', filename, fallbackLines);
}
