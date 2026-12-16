export type ProposalType = 'rental' | 'sale';

export type QuotationStatus = 'draft' | 'generated' | 'sent' | 'revised' | 'archived';

export type LayoutMode = 'standard' | 'compact';

export interface QuotationFeatureRow {
  id?: string;
  label: string;
  value: string;
  order: number;
  isVisible: boolean;
}

export interface AmenitySubsection {
  heading: string;
  items: string[];
}

export type ParagraphLocation =
  | 'after_table1'
  | 'after_table2'
  | 'before_signature'
  | 'after_signature';

export type ParagraphAlign = 'left' | 'center' | 'right' | 'justify';

export type ParagraphBoxStyle = 'none' | 'tint' | 'accent_left' | 'bordered';

export interface ParagraphStyleConfig {
  visible?: boolean;
  align?: ParagraphAlign;
  fontFamily?: 'body' | 'strong';
  fontSizePt?: number;
  lineHeight?: number;
  indentLeftPt?: number;
  marginTopPt?: number;
  marginBottomPt?: number;
  boxStyle?: ParagraphBoxStyle;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
}

export interface CustomParagraphBlock {
  id: string;
  title?: string;
  content: string;
  location: ParagraphLocation;
  align?: ParagraphAlign;
  order: number;
  style?: ParagraphStyleConfig;
}

export interface QuotationParagraphLocations {
  utilities?: ParagraphLocation;
  amenities?: ParagraphLocation;
  availabilityLine?: ParagraphLocation;
  closing?: ParagraphLocation;
}

export interface QuotationParagraphOrders {
  utilities?: number;
  amenities?: number;
  availabilityLine?: number;
  closing?: number;
}

export interface QuotationParagraphStyles {
  utilities?: ParagraphStyleConfig;
  amenities?: ParagraphStyleConfig;
  availabilityLine?: ParagraphStyleConfig;
  closing?: ParagraphStyleConfig;
}

export interface QuotationParagraphs {
  utilities: string;
  closing: string;
  availabilityLine?: string;
  amenitiesTitle?: string;
  amenitySubsections?: AmenitySubsection[];
  locations?: QuotationParagraphLocations;
  orders?: QuotationParagraphOrders;
  styles?: QuotationParagraphStyles;
  customParagraphs?: CustomParagraphBlock[];
}

export interface SenderSignatory {
  senderId?: string;
  name: string;
  mobile: string;
  title?: string;
}

export interface DocumentLayoutConfig {
  paperSize: 'A4';
  orientation: 'portrait';
  smartFit: boolean;
  layoutMode: LayoutMode;
  fontScale: number;
}

export interface QuotationDocumentData {
  referenceNumber: string;
  revision: number;
  type: ProposalType;
  titleBanner: string;
  dateFormatted: string;
  client: {
    name: string;
    attention: string;
  };
  property: {
    location: string;
  };
  subject: string;
  table2Title?: string;
  table2Headers: [string, string];
  features: QuotationFeatureRow[];
  paragraphs: QuotationParagraphs;
  senders: SenderSignatory[];
  closingCompanyName?: string;
  layout: DocumentLayoutConfig;
  assets: {
    letterheadSrc?: string;
    sealSrc?: string;
    sealAspectRatio?: number;
  };
}
