import type {
  AmenitySubsection,
  CustomParagraphBlock,
  ProposalType,
  QuotationFeatureRow,
} from './types.js';

export const RENTAL_STARTER_ROWS: readonly QuotationFeatureRow[] = [
  { label: 'Property Type', value: 'G+4 Building', order: 1, isVisible: true },
  { label: 'MOHRE Registration', value: '', order: 2, isVisible: false },
  { label: 'Total Rooms', value: '', order: 3, isVisible: true },
  { label: 'Total Capacity', value: '', order: 4, isVisible: true },
  { label: 'Washroom Facilities', value: '', order: 5, isVisible: true },
  { label: 'Kitchen & Dining', value: 'Ground Floor', order: 6, isVisible: true },
  { label: 'Air Conditioning', value: 'Split A/C units provided in all rooms', order: 7, isVisible: true },
  { label: 'Rent', value: '', order: 8, isVisible: true },
  { label: 'Total Annual Rent', value: '', order: 9, isVisible: true },
  { label: 'Payment', value: '4 Cheque', order: 10, isVisible: true },
  { label: 'Ejari Fee', value: '', order: 11, isVisible: false },
  {
    label: 'Security Deposit',
    value: '5% of the Annual Contract Value (Refundable)',
    order: 12,
    isVisible: true,
  },
  {
    label: 'Agency Commission',
    value: '5% of the Annual Contract Value + VAT',
    order: 13,
    isVisible: true,
  },
] as const;

export const SALE_STARTER_ROWS: readonly QuotationFeatureRow[] = [
  { label: 'Property Type', value: 'G+4 Labor Accommodation / Staff Camp', order: 1, isVisible: true },
  { label: 'Location', value: '', order: 2, isVisible: true },
  { label: 'Plot Number', value: '', order: 3, isVisible: true },
  { label: 'Tenure', value: 'Freehold', order: 4, isVisible: true },
  { label: 'Building Structure', value: 'Ground + 4 Floors (G+4)', order: 5, isVisible: true },
  { label: 'Building Age', value: '', order: 6, isVisible: true },
  { label: 'Total Plot Area', value: '', order: 7, isVisible: true },
  { label: 'Total Built-Up Area (BUA)', value: '', order: 8, isVisible: true },
  { label: 'Total Room Count', value: '', order: 9, isVisible: true },
  { label: 'Approved Occupancy', value: '', order: 10, isVisible: true },
  { label: 'Vertical Transportation', value: '', order: 11, isVisible: true },
  { label: 'Asking Sale Price', value: '', order: 12, isVisible: true },
  { label: 'Agency Fee', value: '2% of Total Sale Price + 5% VAT', order: 13, isVisible: true },
] as const;

export const RENTAL_DEFAULT_PARAGRAPHS = {
  utilities:
    '<strong>Utilities &amp; Services:</strong> DEWA (Electricity &amp; Water), Cooking Gas, General Maintenance, Cleaning &amp; AMCs — all borne by the landlord.',
  availabilityLine: 'Availability is subject to prior lease confirmation.',
  closing:
    'We look forward to the opportunity of assisting you with your accommodation requirements and arranging a site inspection at your convenience.',
  amenitiesTitle: '',
  amenitySubsections: [] as AmenitySubsection[],
  customParagraphs: [] as CustomParagraphBlock[],
};

export const SALE_DEFAULT_PARAGRAPHS = {
  utilities: '',
  availabilityLine: '',
  closing:
    'For further technical details, or to arrange a physical inspection of the property, please don’t hesitate to reach out.',
  amenitiesTitle: 'Layout & Amenities',
  amenitySubsections: [
    {
      heading: 'Ground Floor Facilities:',
      items: [
        'Central Kitchen & Dining Area',
        'Prayer Room',
        'On-site First Aid / Medical Room',
        'Administrative & Facility Management Offices',
      ],
    },
    {
      heading: 'Upper Floors (1st – 4th Floor):',
      items: [
        'Fully layout-optimized labor accommodation rooms',
        'Dedicated supervisor suites with private/upgraded quarters',
        'Communal washroom and shower facilities per floor',
      ],
    },
  ] as AmenitySubsection[],
  customParagraphs: [] as CustomParagraphBlock[],
};

export function getStarterPresetForType(type: ProposalType) {
  if (type === 'sale') {
    return {
      titleBanner: 'SALE PROPOSAL | STAFF ACCOMMODATION',
      subject: 'Staff Accommodation | G+4 Building | Dubai, UAE',
      table2Title: 'Property Overview & Specifications',
      table2Headers: ['Parameter', 'Property Details'] as [string, string],
      features: SALE_STARTER_ROWS.map((r) => ({ ...r })),
      paragraphs: {
        ...SALE_DEFAULT_PARAGRAPHS,
        amenitySubsections: SALE_DEFAULT_PARAGRAPHS.amenitySubsections.map((s) => ({
          heading: s.heading,
          items: [...s.items],
        })),
        customParagraphs: [],
      },
    };
  }

  return {
    titleBanner: 'Rental Proposal | Staff Accommodation',
    subject: 'Rental Proposal | Staff Accommodation | Dubai, UAE',
    table2Title: '',
    table2Headers: ['Feature', 'Details'] as [string, string],
    features: RENTAL_STARTER_ROWS.map((r) => ({ ...r })),
    paragraphs: {
      ...RENTAL_DEFAULT_PARAGRAPHS,
      amenitySubsections: [],
      customParagraphs: [],
    },
  };
}
