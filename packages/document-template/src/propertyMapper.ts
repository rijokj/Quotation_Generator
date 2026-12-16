import type { ProposalType, QuotationFeatureRow } from './types.js';

export interface PropertyRecordFields {
  internalReference: string;
  location: string;
  type?: string;
  rooms?: string;
  capacity?: string;
  mohreRegistration?: string;
  facilities?: string;
  washrooms?: string;
  kitchenDining?: string;
  ac?: string;
  laundry?: string;
  elevators?: string;
  prayerRoom?: string;
  firstAid?: string;
  utilityRoom?: string;
  includedServices?: string;
  commercialTerms?: string;
  availability?: string;
}

/**
 * Projects a master Property record into Rental or Sale Table 2 rows and paragraph suggestions
 * without mutating the source Property record.
 */
export function mapPropertyToQuotationSnapshot(
  property: PropertyRecordFields,
  proposalType: ProposalType,
  existingRows: QuotationFeatureRow[],
): {
  features: QuotationFeatureRow[];
  utilitiesSuggestion?: string;
  availabilitySuggestion?: string;
  amenityItems: string[];
} {
  const rowMap = new Map<string, string>();
  if (property.type) rowMap.set('property type', property.type);
  if (property.location) rowMap.set('location', property.location);
  if (property.mohreRegistration) rowMap.set('mohre registration', property.mohreRegistration);
  if (property.rooms) {
    rowMap.set('total rooms', property.rooms);
    rowMap.set('total room count', property.rooms);
  }
  if (property.capacity) {
    rowMap.set('total capacity', property.capacity);
    rowMap.set('approved occupancy', property.capacity);
  }
  if (property.washrooms) rowMap.set('washroom facilities', property.washrooms);
  if (property.kitchenDining) rowMap.set('kitchen & dining', property.kitchenDining);
  if (property.ac) rowMap.set('air conditioning', property.ac);
  if (property.elevators) rowMap.set('vertical transportation', property.elevators);
  if (property.laundry) rowMap.set('laundry', property.laundry);
  if (property.prayerRoom) rowMap.set('prayer room', property.prayerRoom);
  if (property.firstAid) rowMap.set('first aid', property.firstAid);
  if (property.utilityRoom) rowMap.set('utility room', property.utilityRoom);
  if (property.facilities) rowMap.set('facilities', property.facilities);

  const nextRows = existingRows.map((row) => {
    const key = row.label.trim().toLowerCase();
    const mapped = rowMap.get(key);
    if (mapped !== undefined) {
      return { ...row, value: mapped, isVisible: true };
    }
    return { ...row };
  });

  // Append optional facility rows if populated on Property and not already in Table 2
  const extraRentalLabels: Array<[string, string | undefined]> = [
    ['Laundry', property.laundry],
    ['Elevators', property.elevators],
    ['Prayer Room', property.prayerRoom],
    ['First Aid Room', property.firstAid],
    ['Utility Room', property.utilityRoom],
  ];

  if (proposalType === 'rental') {
    for (const [label, val] of extraRentalLabels) {
      if (val && !nextRows.some((r) => r.label.trim().toLowerCase() === label.toLowerCase())) {
        nextRows.push({
          label,
          value: val,
          order: nextRows.length + 1,
          isVisible: true,
        });
      }
    }
  }

  const amenityItems = [
    property.kitchenDining ? `Kitchen & Dining: ${property.kitchenDining}` : '',
    property.prayerRoom ? `Prayer Room: ${property.prayerRoom}` : '',
    property.firstAid ? `First Aid: ${property.firstAid}` : '',
    property.laundry ? `Laundry: ${property.laundry}` : '',
    property.utilityRoom ? `Utility Room: ${property.utilityRoom}` : '',
    property.facilities ? `Facilities: ${property.facilities}` : '',
  ].filter(Boolean);

  return {
    features: nextRows,
    utilitiesSuggestion: property.includedServices || undefined,
    availabilitySuggestion: property.availability || undefined,
    amenityItems,
  };
}
