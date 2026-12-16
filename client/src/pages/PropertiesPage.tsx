import { useCallback, useEffect, useState } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import axios from 'axios';
import { Building2, Pencil, Plus, Search, Trash2, X } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { BRAND_COLORS } from '@phoenix/document-template/tokens';
import { api } from '../services/api';

interface PropertyRecord {
  id: string;
  _id?: string;
  internalReference: string;
  location: string;
  type: string;
  rooms: string;
  capacity: string;
  mohreRegistration: string;
  facilities: string;
  washrooms: string;
  kitchenDining: string;
  ac: string;
  laundry: string;
  elevators: string;
  prayerRoom: string;
  firstAid: string;
  utilityRoom: string;
  includedServices: string;
  commercialTerms: string;
  availability: string;
  version: number;
}

const propertyFormSchema = z.object({
  internalReference: z.string().trim().min(1, 'Internal reference is required'),
  location: z.string().trim().min(1, 'Location is required'),
  type: z.string().trim().default(''),
  rooms: z.string().trim().default(''),
  capacity: z.string().trim().default(''),
  mohreRegistration: z.string().trim().default(''),
  facilities: z.string().trim().default(''),
  washrooms: z.string().trim().default(''),
  kitchenDining: z.string().trim().default(''),
  ac: z.string().trim().default(''),
  laundry: z.string().trim().default(''),
  elevators: z.string().trim().default(''),
  prayerRoom: z.string().trim().default(''),
  firstAid: z.string().trim().default(''),
  utilityRoom: z.string().trim().default(''),
  includedServices: z.string().trim().default(''),
  commercialTerms: z.string().trim().default(''),
  availability: z.string().trim().default(''),
});

type PropertyFormValues = z.infer<typeof propertyFormSchema>;

const EMPTY_PROPERTY: PropertyFormValues = {
  internalReference: '',
  location: '',
  type: '',
  rooms: '',
  capacity: '',
  mohreRegistration: '',
  facilities: '',
  washrooms: '',
  kitchenDining: '',
  ac: '',
  laundry: '',
  elevators: '',
  prayerRoom: '',
  firstAid: '',
  utilityRoom: '',
  includedServices: '',
  commercialTerms: '',
  availability: '',
};

const FIELD_LABELS: Array<{ name: keyof PropertyFormValues; label: string; required?: boolean }> = [
  { name: 'internalReference', label: 'Internal Reference', required: true },
  { name: 'location', label: 'Location', required: true },
  { name: 'type', label: 'Property Type' },
  { name: 'rooms', label: 'Total Rooms' },
  { name: 'capacity', label: 'Capacity' },
  { name: 'mohreRegistration', label: 'MOHRE Registration' },
  { name: 'washrooms', label: 'Washrooms' },
  { name: 'kitchenDining', label: 'Kitchen / Dining' },
  { name: 'ac', label: 'Air Conditioning (AC)' },
  { name: 'laundry', label: 'Laundry' },
  { name: 'elevators', label: 'Elevators' },
  { name: 'prayerRoom', label: 'Prayer Room' },
  { name: 'firstAid', label: 'First Aid Room' },
  { name: 'utilityRoom', label: 'Utility Room' },
  { name: 'facilities', label: 'General Facilities' },
  { name: 'includedServices', label: 'Included Services' },
  { name: 'commercialTerms', label: 'Commercial Terms' },
  { name: 'availability', label: 'Availability' },
];

export function PropertiesPage() {
  const [properties, setProperties] = useState<PropertyRecord[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState<PropertyRecord | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<PropertyFormValues>({
    resolver: zodResolver(propertyFormSchema),
    defaultValues: EMPTY_PROPERTY,
  });

  const fetchProperties = useCallback(async (query: string) => {
    setLoading(true);
    setErrorBanner(null);
    try {
      const res = await api.get<{ properties: PropertyRecord[] }>('/properties', {
        params: query ? { q: query } : undefined,
      });
      setProperties(res.data.properties);
    } catch {
      setErrorBanner('Unable to load properties.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      void fetchProperties(search);
    }, 200);
    return () => clearTimeout(timer);
  }, [search, fetchProperties]);

  const openCreate = () => {
    setEditing(null);
    reset(EMPTY_PROPERTY);
    setModalOpen(true);
  };

  const openEdit = (prop: PropertyRecord) => {
    setEditing(prop);
    reset({
      internalReference: prop.internalReference,
      location: prop.location,
      type: prop.type ?? '',
      rooms: prop.rooms ?? '',
      capacity: prop.capacity ?? '',
      mohreRegistration: prop.mohreRegistration ?? '',
      facilities: prop.facilities ?? '',
      washrooms: prop.washrooms ?? '',
      kitchenDining: prop.kitchenDining ?? '',
      ac: prop.ac ?? '',
      laundry: prop.laundry ?? '',
      elevators: prop.elevators ?? '',
      prayerRoom: prop.prayerRoom ?? '',
      firstAid: prop.firstAid ?? '',
      utilityRoom: prop.utilityRoom ?? '',
      includedServices: prop.includedServices ?? '',
      commercialTerms: prop.commercialTerms ?? '',
      availability: prop.availability ?? '',
    });
    setModalOpen(true);
  };

  const onSubmit = async (values: PropertyFormValues) => {
    setErrorBanner(null);
    try {
      if (editing) {
        const targetId = editing.id ?? editing._id ?? '';
        await api.put(`/properties/${targetId}`, { ...values, version: editing.version });
      } else {
        await api.post('/properties', values);
      }
      setModalOpen(false);
      await fetchProperties(search);
    } catch (err) {
      const msg = axios.isAxiosError(err)
        ? (err.response?.data as { error?: { message?: string } } | undefined)?.error?.message
        : undefined;
      setErrorBanner(msg || 'Failed to save property.');
    }
  };

  const handleDelete = async (prop: PropertyRecord) => {
    const targetId = prop.id ?? prop._id ?? '';
    if (!window.confirm(`Delete property "${prop.internalReference}"? Existing quotation snapshots will remain intact.`)) {
      return;
    }
    try {
      await api.delete(`/properties/${targetId}`);
      await fetchProperties(search);
    } catch {
      setErrorBanner('Failed to delete property.');
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
            <Building2 className="w-5 h-5 text-[#17365D]" />
            <span>Properties Directory</span>
          </h1>
          <p className="text-xs text-slate-600 mt-0.5">
            Master property records (18 specifications). Quotation edits never silently change
            master property records.
          </p>
        </div>

        <button
          type="button"
          onClick={openCreate}
          className="inline-flex items-center justify-center gap-2 px-4 min-h-[44px] rounded-lg text-sm font-semibold text-white cursor-pointer"
          style={{ backgroundColor: BRAND_COLORS.navy }}
        >
          <Plus className="w-4 h-4" />
          <span>Add Property</span>
        </button>
      </div>

      <div className="relative max-w-md">
        <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search by ref, location, type, or MOHRE..."
          className="w-full min-h-[44px] pl-9 pr-3 py-2 rounded-lg border border-slate-300 bg-white text-sm"
        />
      </div>

      {errorBanner ? (
        <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700">
          {errorBanner}
        </div>
      ) : null}

      {loading ? (
        <div className="p-6 text-sm text-slate-500">Loading properties...</div>
      ) : properties.length === 0 ? (
        <div className="bg-white rounded-xl border border-slate-200 p-8 text-center text-sm text-slate-500">
          No property records found. Click <strong>Add Property</strong> to create one.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {properties.map((prop) => {
            const key = prop.id ?? prop._id ?? prop.internalReference;
            return (
              <div
                key={key}
                className="bg-white rounded-xl border border-slate-200 p-4 flex flex-col justify-between gap-3"
              >
                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold px-2 py-0.5 rounded bg-[#BDD7EE] text-black">
                      {prop.internalReference}
                    </span>
                    {prop.type ? <span className="text-xs text-slate-500">{prop.type}</span> : null}
                  </div>
                  <h2 className="text-sm font-bold text-slate-900">{prop.location}</h2>
                  <p className="text-xs text-slate-600">
                    {[prop.rooms, prop.capacity, prop.mohreRegistration]
                      .filter(Boolean)
                      .join(' · ') || 'No capacity/MOHRE metadata'}
                  </p>
                </div>

                <div className="flex items-center gap-2 pt-2 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => openEdit(prop)}
                    className="inline-flex items-center gap-1.5 px-3 min-h-[38px] rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                  >
                    <Pencil className="w-3.5 h-3.5" />
                    <span>Edit</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDelete(prop)}
                    className="inline-flex items-center gap-1.5 px-3 min-h-[38px] rounded-lg border border-red-200 text-xs font-semibold text-red-600 hover:bg-red-50 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Delete</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {modalOpen ? (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto shadow-xl border border-slate-200">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between sticky top-0 bg-white">
              <h2 className="text-base font-bold text-slate-900">
                {editing ? 'Edit Property' : 'New Property'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit(onSubmit)} className="p-5 space-y-4" noValidate>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {FIELD_LABELS.map((field) => {
                  const err = errors[field.name];
                  return (
                    <div key={field.name}>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        {field.label} {field.required ? '*' : ''}
                      </label>
                      <input
                        type="text"
                        {...register(field.name)}
                        className="w-full min-h-[42px] px-3 py-1.5 rounded-lg border border-slate-300 text-sm"
                      />
                      {err ? <p className="text-xs text-red-600 mt-1">{err.message}</p> : null}
                    </div>
                  );
                })}
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 min-h-[44px] rounded-lg border border-slate-300 text-sm font-semibold text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-5 min-h-[44px] rounded-lg text-sm font-semibold text-white cursor-pointer"
                  style={{ backgroundColor: BRAND_COLORS.navy }}
                >
                  {isSubmitting ? 'Saving...' : 'Save Property'}
                </button>
              </div>
            </form>
          </div>
        </div>
      ) : null}
    </div>
  );
}
