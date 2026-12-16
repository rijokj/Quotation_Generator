import { useEffect, useState, type ReactNode } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import axios from 'axios';
import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  Download,
  Eye,
  FileCheck2,
  FileEdit,
  GitBranchPlus,
  Lock,
  RefreshCw,
  Save,
} from 'lucide-react';
import { useForm } from 'react-hook-form';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  mapPropertyToQuotationSnapshot,
  type LayoutMode,
  type ProposalType,
} from '@phoenix/document-template';
import { BRAND_COLORS } from '@phoenix/document-template/tokens';
import { AmenitiesAndParagraphsSection } from '../features/quotations/AmenitiesAndParagraphsSection';
import { DynamicFeaturesSection } from '../features/quotations/DynamicFeaturesSection';
import { FinancialCalculatorSection } from '../features/quotations/FinancialCalculatorSection';
import { LiveA4Preview } from '../features/quotations/LiveA4Preview';
import {
  buildDefaultFormValues,
  mapDtoToFormValues,
  mapFormValuesToApiPayload,
  quotationFormSchema,
  type QuotationFormValues,
  type ServerQuotationDto,
} from '../features/quotations/quotationFormSchema';
import { api } from '../services/api';

interface SenderOption {
  _id?: string;
  name: string;
  mobile: string;
  title?: string;
}

interface ClientPickerItem {
  id: string;
  companyName: string;
  contactPerson?: string;
  email?: string;
  phone?: string;
  address?: string;
}

interface PropertyPickerItem {
  id: string;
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

const FALLBACK_SENDERS: SenderOption[] = [
  { name: 'Joseph Leo', mobile: '+971 56 338 8311' },
  { name: 'Nowshad Ahamed', mobile: '+971 50 651 2164' },
  { name: 'Midhun Francis', mobile: '+971 52 209 2669' },
  { name: 'Biju Lawrence', mobile: '+971 55 529 9705' },
];

function AccordionSection({
  title,
  subtitle,
  defaultOpen = true,
  children,
}: {
  title: string;
  subtitle?: string;
  defaultOpen?: boolean;
  children: ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <section className="bg-white rounded-xl border border-slate-200 overflow-hidden">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="w-full px-4 py-3.5 min-h-[52px] flex items-center justify-between text-left bg-slate-50/70 border-b border-slate-200 cursor-pointer"
      >
        <div>
          <h2 className="text-sm font-bold text-slate-900">{title}</h2>
          {subtitle ? <p className="text-xs text-slate-500 mt-0.5">{subtitle}</p> : null}
        </div>
        {open ? (
          <ChevronDown className="w-5 h-5 text-slate-500 shrink-0" />
        ) : (
          <ChevronRight className="w-5 h-5 text-slate-500 shrink-0" />
        )}
      </button>
      {open ? <div className="p-4">{children}</div> : null}
    </section>
  );
}

export function QuotationEditorPage() {
  const { id } = useParams<{ id?: string }>();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();

  const initialType: ProposalType = searchParams.get('type') === 'sale' ? 'sale' : 'rental';
  const [mobileTab, setMobileTab] = useState<'form' | 'preview'>('form');
  const [senderOptions, setSenderOptions] = useState<SenderOption[]>(FALLBACK_SENDERS);
  const [savedClients, setSavedClients] = useState<ClientPickerItem[]>([]);
  const [savedProperties, setSavedProperties] = useState<PropertyPickerItem[]>([]);
  const [savedMeta, setSavedMeta] = useState<{
    id: string;
    referenceNumber: string;
    revision: number;
    version: number;
    status: string;
    hasPdf?: boolean;
    pdfPageCount?: number | null;
  } | null>(null);
  const [generatingPdf, setGeneratingPdf] = useState(false);
  const [downloadingPdf, setDownloadingPdf] = useState(false);
  const [pdfOverflowWarning, setPdfOverflowWarning] = useState<{
    message: string;
    suggestions: string[];
  } | null>(null);
  const [loadingDoc, setLoadingDoc] = useState<boolean>(Boolean(id));
  const [statusBanner, setStatusBanner] = useState<{
    kind: 'success' | 'error' | 'conflict';
    message: string;
  } | null>(null);

  const {
    register,
    control,
    handleSubmit,
    watch,
    reset,
    setValue,
    formState: { errors, isSubmitting, isDirty },
  } = useForm<QuotationFormValues>({
    resolver: zodResolver(quotationFormSchema),
    defaultValues: buildDefaultFormValues(initialType),
  });

  const allValues = watch();
  const proposalType = allValues.type;
  const selectedSenders = allValues.senders;

  useEffect(() => {
    api
      .get<{ senders: SenderOption[] }>('/senders')
      .then((res) => {
        if (res.data.senders?.length) {
          setSenderOptions(res.data.senders);
        }
      })
      .catch(() => {
        // Keep seeded fallback list if offline
      });

    api
      .get<{ clients: ClientPickerItem[] }>('/clients')
      .then((res) => setSavedClients(res.data.clients ?? []))
      .catch(() => {});

    api
      .get<{ properties: PropertyPickerItem[] }>('/properties')
      .then((res) => setSavedProperties(res.data.properties ?? []))
      .catch(() => {});
  }, []);

  const handleSelectSavedClient = (clientId: string) => {
    const picked = savedClients.find((c) => c.id === clientId);
    if (!picked) return;
    setValue('sourceClientId', picked.id, { shouldDirty: true });
    setValue(
      'client',
      {
        name: picked.companyName,
        attention: picked.contactPerson ?? '',
        email: picked.email ?? '',
        phone: picked.phone ?? '',
        address: picked.address ?? '',
      },
      { shouldDirty: true, shouldValidate: true },
    );
  };

  const handleSelectSavedProperty = (propertyId: string) => {
    const picked = savedProperties.find((p) => p.id === propertyId);
    if (!picked) return;
    setValue('sourcePropertyId', picked.id, { shouldDirty: true });
    setValue(
      'property',
      {
        internalReference: picked.internalReference,
        location: picked.location,
      },
      { shouldDirty: true, shouldValidate: true },
    );

    const mapped = mapPropertyToQuotationSnapshot(
      picked,
      proposalType,
      allValues.features.map((f, idx) => ({
        label: f.label,
        value: f.value,
        order: idx + 1,
        isVisible: f.isVisible,
      })),
    );
    setValue(
      'features',
      mapped.features.map((r) => ({ label: r.label, value: r.value, isVisible: r.isVisible })),
      { shouldDirty: true },
    );
    if (mapped.utilitiesSuggestion && proposalType === 'rental') {
      setValue('paragraphs.utilities', mapped.utilitiesSuggestion, { shouldDirty: true });
    }
    if (mapped.availabilitySuggestion && proposalType === 'rental') {
      setValue('paragraphs.availabilityLine', mapped.availabilitySuggestion, { shouldDirty: true });
    }
  };

  const loadQuotation = async (quotationId: string) => {
    setLoadingDoc(true);
    setStatusBanner(null);
    try {
      const res = await api.get<{ quotation: ServerQuotationDto }>(`/quotations/${quotationId}`);
      const dto = res.data.quotation;
      reset(mapDtoToFormValues(dto));
      setSavedMeta({
        id: dto.id ?? dto._id ?? quotationId,
        referenceNumber: dto.referenceNumber,
        revision: dto.revision,
        version: dto.version,
        status: dto.status,
        hasPdf: Boolean(dto.pdf?.generatedAt),
        pdfPageCount: dto.pdf?.pageCount ?? null,
      });
    } catch (err) {
      const msg = axios.isAxiosError(err)
        ? (err.response?.data as { error?: { message?: string } } | undefined)?.error?.message
        : undefined;
      setStatusBanner({
        kind: 'error',
        message: msg || 'Unable to load quotation.',
      });
    } finally {
      setLoadingDoc(false);
    }
  };

  useEffect(() => {
    if (id) {
      void loadQuotation(id);
    } else {
      setSavedMeta(null);
      reset(buildDefaultFormValues(initialType));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const handleTypeSwitch = (nextType: ProposalType) => {
    if (nextType === proposalType) return;
    if (!savedMeta && !isDirty) {
      reset(buildDefaultFormValues(nextType));
      return;
    }
    const preset = buildDefaultFormValues(nextType);
    setValue('type', nextType, { shouldDirty: true });
    setValue('titleBanner', preset.titleBanner, { shouldDirty: true });
    setValue('subject', preset.subject, { shouldDirty: true });
    setValue('table2Title', preset.table2Title, { shouldDirty: true });
    setValue('table2HeaderCol1', preset.table2HeaderCol1, { shouldDirty: true });
    setValue('table2HeaderCol2', preset.table2HeaderCol2, { shouldDirty: true });
    setValue('features', preset.features, { shouldDirty: true });
    setValue('paragraphs', preset.paragraphs, { shouldDirty: true });
    setValue('financials', preset.financials, { shouldDirty: true });
  };

  const toggleSender = (option: SenderOption) => {
    const exists = selectedSenders.some(
      (s) => s.name === option.name && s.mobile === option.mobile,
    );
    const next = exists
      ? selectedSenders.filter((s) => !(s.name === option.name && s.mobile === option.mobile))
      : [
          ...selectedSenders,
          {
            senderId: option._id ?? null,
            name: option.name,
            mobile: option.mobile,
            title: option.title ?? '',
          },
        ];
    setValue('senders', next, { shouldDirty: true, shouldValidate: true });
  };

  const saveQuotationValues = async (
    values: QuotationFormValues,
  ): Promise<{
    id: string;
    referenceNumber: string;
    revision: number;
    version: number;
    status: string;
    hasPdf?: boolean;
    pdfPageCount?: number | null;
  } | null> => {
    setStatusBanner(null);
    const payload = mapFormValuesToApiPayload(values);

    try {
      if (!savedMeta) {
        const res = await api.post<{ quotation: ServerQuotationDto }>('/quotations', payload);
        const created = res.data.quotation;
        const createdId = created.id ?? created._id ?? '';
        const nextMeta = {
          id: createdId,
          referenceNumber: created.referenceNumber,
          revision: created.revision,
          version: created.version,
          status: created.status,
          hasPdf: Boolean(created.pdf?.generatedAt),
          pdfPageCount: created.pdf?.pageCount ?? null,
        };
        setSavedMeta(nextMeta);
        reset(mapDtoToFormValues(created));
        setStatusBanner({
          kind: 'success',
          message: `Saved draft ${created.referenceNumber}.`,
        });
        if (createdId) {
          navigate(`/quotations/${createdId}/edit`, { replace: true });
        }
        return nextMeta;
      } else {
        const res = await api.put<{ quotation: ServerQuotationDto }>(
          `/quotations/${savedMeta.id}`,
          { ...payload, version: savedMeta.version },
        );
        const updated = res.data.quotation;
        const nextMeta = {
          id: updated.id ?? updated._id ?? savedMeta.id,
          referenceNumber: updated.referenceNumber,
          revision: updated.revision,
          version: updated.version,
          status: updated.status,
          hasPdf: Boolean(updated.pdf?.generatedAt),
          pdfPageCount: updated.pdf?.pageCount ?? null,
        };
        setSavedMeta(nextMeta);
        reset(mapDtoToFormValues(updated));
        setStatusBanner({
          kind: 'success',
          message: `Updated ${updated.referenceNumber} (v${updated.version}).`,
        });
        return nextMeta;
      }
    } catch (err) {
      if (axios.isAxiosError(err) && err.response?.status === 409) {
        const apiErr = (err.response.data as { error?: { code?: string; message?: string } })?.error;
        setStatusBanner({
          kind: 'conflict',
          message:
            apiErr?.message ||
            'Another employee modified this quotation. Reload the latest version before saving.',
        });
      } else if (axios.isAxiosError(err)) {
        const apiErr = (err.response?.data as { error?: { message?: string } } | undefined)?.error;
        setStatusBanner({
          kind: 'error',
          message: apiErr?.message || 'Failed to save quotation.',
        });
      } else {
        setStatusBanner({ kind: 'error', message: 'Failed to save quotation.' });
      }
      return null;
    }
  };

  const onInvalid = () => {
    setStatusBanner({
      kind: 'error',
      message: 'Please fill all required fields (Ref No, Client Name, Property Location, Subject, and at least one Signatory).',
    });
  };

  const onSubmit = async (values: QuotationFormValues) => {
    await saveQuotationValues(values);
  };

  const handleGeneratePdf = handleSubmit(async (values) => {
    setPdfOverflowWarning(null);
    if (savedMeta && savedMeta.status !== 'draft' && isDirty) {
      setStatusBanner({
        kind: 'conflict',
        message: `This quotation is in '${savedMeta.status}' status. Click 'Create Rev. ${String(savedMeta.revision + 1).padStart(2, '0')}' first so your latest edits are saved before generating the PDF.`,
      });
      return;
    }

    setGeneratingPdf(true);
    try {
      let targetMeta = savedMeta;
      if (!targetMeta || (isDirty && targetMeta.status === 'draft')) {
        targetMeta = await saveQuotationValues(values);
        if (!targetMeta) return;
      }

      const res = await api.post<{
        quotation: ServerQuotationDto;
        pdf: {
          filename: string;
          pageCount: number;
          overflowWarned: boolean;
          overflowWarning: { message: string; suggestions: string[] } | null;
        };
      }>(`/quotations/${targetMeta.id}/pdf`);

      const updated = res.data.quotation;
      setSavedMeta({
        id: updated.id ?? updated._id ?? targetMeta.id,
        referenceNumber: updated.referenceNumber,
        revision: updated.revision,
        version: updated.version,
        status: updated.status,
        hasPdf: true,
        pdfPageCount: res.data.pdf.pageCount,
      });

      if (res.data.pdf.overflowWarning) {
        setPdfOverflowWarning({
          message: res.data.pdf.overflowWarning.message,
          suggestions: res.data.pdf.overflowWarning.suggestions,
        });
      }

      setStatusBanner({
        kind: res.data.pdf.overflowWarned ? 'conflict' : 'success',
        message: `Generated ${res.data.pdf.filename} (${res.data.pdf.pageCount} A4 page${res.data.pdf.pageCount === 1 ? '' : 's'}).`,
      });
    } catch (err) {
      const apiErr = axios.isAxiosError(err)
        ? (err.response?.data as { error?: { message?: string } } | undefined)?.error
        : undefined;
      setStatusBanner({
        kind: 'error',
        message: apiErr?.message || 'PDF generation failed.',
      });
    } finally {
      setGeneratingPdf(false);
    }
  }, onInvalid);

  const handleDownloadPdf = async () => {
    if (!savedMeta) return;
    setDownloadingPdf(true);
    try {
      const res = await api.get<Blob>(`/quotations/${savedMeta.id}/pdf`, { responseType: 'blob' });
      const revTag = `Rev${String(savedMeta.revision).padStart(2, '0')}`;
      const filename = `${savedMeta.referenceNumber}-${revTag}.pdf`;
      const url = URL.createObjectURL(res.data);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = filename;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      const apiErr = axios.isAxiosError(err)
        ? (err.response?.data as { error?: { message?: string } } | undefined)?.error
        : undefined;
      setStatusBanner({
        kind: 'error',
        message: apiErr?.message || 'Failed to download PDF.',
      });
    } finally {
      setDownloadingPdf(false);
    }
  };

  const handleCreateRevision = async () => {
    if (!savedMeta) return;
    setStatusBanner(null);
    try {
      const res = await api.post<{ quotation: ServerQuotationDto }>(
        `/quotations/${savedMeta.id}/revisions`,
      );
      const rev = res.data.quotation;
      const revId = rev.id ?? rev._id ?? '';
      if (revId) {
        navigate(`/quotations/${revId}/edit`);
      }
    } catch {
      setStatusBanner({ kind: 'error', message: 'Failed to create revision.' });
    }
  };

  const handleDuplicate = async () => {
    if (!savedMeta) return;
    setStatusBanner(null);
    try {
      const res = await api.post<{ quotation: ServerQuotationDto }>(
        `/quotations/${savedMeta.id}/duplicate`,
      );
      const dup = res.data.quotation;
      const dupId = dup.id ?? dup._id ?? '';
      if (dupId) {
        navigate(`/quotations/${dupId}/edit`);
      }
    } catch {
      setStatusBanner({ kind: 'error', message: 'Failed to duplicate quotation.' });
    }
  };

  if (loadingDoc) {
    return <div className="p-6 text-sm text-slate-600">Loading quotation...</div>;
  }

  return (
    <form onSubmit={handleSubmit(onSubmit, onInvalid)} className="space-y-4" noValidate>
      {/* Top Header & Reference Badge */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-lg sm:text-xl font-bold text-slate-900">
              {savedMeta ? 'Edit Quotation' : 'Create Quotation'}
            </h1>
            <span className="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold bg-[#BDD7EE] text-black">
              {allValues.referenceNumber?.trim()
                ? `${allValues.referenceNumber.trim()}${savedMeta && savedMeta.revision > 0 ? `-Rev${String(savedMeta.revision).padStart(2, '0')}` : ''}`
                : savedMeta
                  ? `${savedMeta.referenceNumber}${savedMeta.revision > 0 ? `-Rev${String(savedMeta.revision).padStart(2, '0')}` : ''}`
                  : 'Ref: PA-2026-12-201 (Manual)'}
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-1">
            {savedMeta
              ? `Status: ${savedMeta.status} · Version ${savedMeta.version}`
              : 'Select Rental or Sale proposal and fill Table 1, dynamic Table 2, paragraphs, and signatories.'}
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="submit"
            disabled={isSubmitting || generatingPdf || (savedMeta !== null && savedMeta.status !== 'draft')}
            className="inline-flex items-center justify-center gap-2 px-4 min-h-[44px] rounded-lg text-sm font-semibold border border-slate-300 bg-white text-slate-800 hover:bg-slate-50 cursor-pointer disabled:opacity-50"
          >
            <Save className="w-4 h-4" />
            <span>{isSubmitting ? 'Saving...' : 'Save Draft'}</span>
          </button>

          <button
            type="button"
            onClick={() => void handleGeneratePdf()}
            disabled={generatingPdf || isSubmitting}
            className="inline-flex items-center justify-center gap-2 px-4 min-h-[44px] rounded-lg text-sm font-semibold text-white cursor-pointer disabled:opacity-60"
            style={{ backgroundColor: BRAND_COLORS.navy }}
          >
            <FileCheck2 className="w-4 h-4" />
            <span>{generatingPdf ? 'Rendering PDF...' : 'Generate PDF'}</span>
          </button>

          {savedMeta?.hasPdf ? (
            <button
              type="button"
              onClick={() => void handleDownloadPdf()}
              disabled={downloadingPdf}
              className="inline-flex items-center justify-center gap-2 px-4 min-h-[44px] rounded-lg text-sm font-semibold bg-emerald-700 text-white hover:bg-emerald-800 cursor-pointer disabled:opacity-60"
            >
              <Download className="w-4 h-4" />
              <span>{downloadingPdf ? 'Downloading...' : 'Download PDF'}</span>
            </button>
          ) : null}

          {savedMeta ? (
            <button
              type="button"
              onClick={() => void handleDuplicate()}
              className="inline-flex items-center justify-center gap-2 px-3.5 min-h-[44px] rounded-lg text-sm font-semibold border border-slate-300 bg-white text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              <Copy className="w-4 h-4" />
              <span>Duplicate</span>
            </button>
          ) : null}
        </div>
      </div>

      {savedMeta && savedMeta.status !== 'draft' ? (
        <div className="rounded-xl border border-slate-200 bg-slate-100 px-3.5 py-2.5 text-xs text-slate-700 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div className="flex items-center gap-2">
            <Lock className="w-4 h-4 text-slate-600 shrink-0" />
            <span>
              This quotation is in <strong>{savedMeta.status}</strong> status. Direct draft edits
              are locked; issue an immutable revision to make changes.
            </span>
          </div>
          <button
            type="button"
            onClick={() => void handleCreateRevision()}
            className="inline-flex items-center gap-1.5 px-3.5 min-h-[36px] rounded-lg bg-[#17365D] text-white text-xs font-semibold shrink-0 cursor-pointer"
          >
            <GitBranchPlus className="w-3.5 h-3.5" />
            <span>Create Rev. {String(savedMeta.revision + 1).padStart(2, '0')}</span>
          </button>
        </div>
      ) : null}

      {pdfOverflowWarning ? (
        <div
          role="alert"
          className="rounded-xl border border-amber-300 bg-amber-50 p-3.5 text-xs text-amber-950 space-y-1.5"
        >
          <div className="flex items-center gap-2 font-bold">
            <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0" />
            <span>{pdfOverflowWarning.message}</span>
          </div>
          <ul className="list-disc pl-6 space-y-0.5">
            {pdfOverflowWarning.suggestions.map((s, idx) => (
              <li key={idx}>{s}</li>
            ))}
          </ul>
        </div>
      ) : null}

      {/* Mobile View Switcher (Form vs Dedicated Preview Screen) */}
      <div className="lg:hidden grid grid-cols-2 gap-2 bg-white p-1.5 rounded-xl border border-slate-200">
        <button
          type="button"
          onClick={() => setMobileTab('form')}
          className={`min-h-[44px] rounded-lg text-sm font-semibold flex items-center justify-center gap-2 ${
            mobileTab === 'form' ? 'bg-[#17365D] text-white' : 'text-slate-700'
          }`}
        >
          <FileEdit className="w-4 h-4" />
          <span>Edit Form</span>
        </button>
        <button
          type="button"
          onClick={() => setMobileTab('preview')}
          className={`min-h-[44px] rounded-lg text-sm font-semibold flex items-center justify-center gap-2 ${
            mobileTab === 'preview' ? 'bg-[#17365D] text-white' : 'text-slate-700'
          }`}
        >
          <Eye className="w-4 h-4" />
          <span>A4 Preview</span>
        </button>
      </div>

      {/* Status / Conflict Banner */}
      {statusBanner ? (
        <div
          role="alert"
          className={`rounded-xl border p-3.5 text-sm flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 ${
            statusBanner.kind === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : statusBanner.kind === 'conflict'
                ? 'bg-amber-50 border-amber-200 text-amber-900'
                : 'bg-red-50 border-red-200 text-red-700'
          }`}
        >
          <span>{statusBanner.message}</span>
          {statusBanner.kind === 'conflict' && savedMeta ? (
            <button
              type="button"
              onClick={() => void loadQuotation(savedMeta.id)}
              className="inline-flex items-center gap-1.5 px-3 min-h-[38px] rounded-lg bg-white border border-amber-300 text-xs font-semibold text-amber-900 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Reload Latest</span>
            </button>
          ) : null}
        </div>
      ) : null}

      {/* Desktop 2-Column Split (Form left, Sticky Live A4 Preview right) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <div
          className={`lg:col-span-7 space-y-4 ${
            mobileTab === 'form' ? 'block' : 'hidden lg:block'
          }`}
        >
          {/* Section 1: Proposal Type & Table 1 Fixed Header */}
          <AccordionSection
            title="1. Proposal Type & Fixed Header (Table 1)"
            subtitle="Client name, property location, date, attention, and subject"
          >
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-2 max-w-sm">
                {(['rental', 'sale'] as const).map((typeOption) => (
                  <button
                    key={typeOption}
                    type="button"
                    onClick={() => handleTypeSwitch(typeOption)}
                    className={`min-h-[44px] rounded-lg text-sm font-semibold border transition-colors cursor-pointer ${
                      proposalType === typeOption
                        ? 'bg-[#17365D] text-white border-[#17365D]'
                        : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                    }`}
                  >
                    {typeOption === 'rental' ? 'Rental Proposal' : 'Sale Proposal'}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-xl bg-slate-50 border border-slate-200 p-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Load Saved Client (Snapshot)
                  </label>
                  <select
                    defaultValue=""
                    onChange={(e) => handleSelectSavedClient(e.target.value)}
                    className="w-full min-h-[42px] px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-sm"
                  >
                    <option value="">-- Select saved client (optional) --</option>
                    {savedClients.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.companyName}
                        {c.contactPerson ? ` (${c.contactPerson})` : ''}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Load Saved Property (Snapshot)
                  </label>
                  <select
                    defaultValue=""
                    onChange={(e) => handleSelectSavedProperty(e.target.value)}
                    className="w-full min-h-[42px] px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-sm"
                  >
                    <option value="">-- Select saved property (optional) --</option>
                    {savedProperties.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.internalReference} — {p.location}
                      </option>
                    ))}
                  </select>
                </div>

                <p className="sm:col-span-2 text-[11px] text-slate-500">
                  Selected records copy an independent snapshot into this quotation. Edits here
                  never change master Client or Property records.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Proposal Title Banner *
                  </label>
                  <input
                    type="text"
                    {...register('titleBanner')}
                    className="w-full min-h-[44px] px-3 py-2 rounded-lg border border-slate-300 text-sm"
                  />
                  {errors.titleBanner ? (
                    <p className="text-xs text-red-600 mt-1">{errors.titleBanner.message}</p>
                  ) : null}
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Ref No * (Editable)
                  </label>
                  <input
                    type="text"
                    placeholder="PA-2026-12-201"
                    {...register('referenceNumber')}
                    className="w-full min-h-[44px] px-3 py-2 rounded-lg border border-slate-300 text-sm font-semibold"
                  />
                  {errors.referenceNumber ? (
                    <p className="text-xs text-red-600 mt-1">{errors.referenceNumber.message}</p>
                  ) : null}
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Client Name *
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. BK Gulf LLC"
                    {...register('client.name')}
                    className="w-full min-h-[44px] px-3 py-2 rounded-lg border border-slate-300 text-sm"
                  />
                  {errors.client?.name ? (
                    <p className="text-xs text-red-600 mt-1">{errors.client.name.message}</p>
                  ) : null}
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Proposal Date *
                  </label>
                  <input
                    type="date"
                    {...register('proposalDate')}
                    className="w-full min-h-[44px] px-3 py-2 rounded-lg border border-slate-300 text-sm"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Property Location *
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. Jebel Ali, Dubai, UAE"
                    {...register('property.location')}
                    className="w-full min-h-[44px] px-3 py-2 rounded-lg border border-slate-300 text-sm"
                  />
                  {errors.property?.location ? (
                    <p className="text-xs text-red-600 mt-1">{errors.property.location.message}</p>
                  ) : null}
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Attention (Recipient)
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. Mr. Nelson Das / Mr. Jeremiah John"
                    {...register('client.attention')}
                    className="w-full min-h-[44px] px-3 py-2 rounded-lg border border-slate-300 text-sm"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Subject *
                  </label>
                  <input
                    type="text"
                    {...register('subject')}
                    className="w-full min-h-[44px] px-3 py-2 rounded-lg border border-slate-300 text-sm"
                  />
                  {errors.subject ? (
                    <p className="text-xs text-red-600 mt-1">{errors.subject.message}</p>
                  ) : null}
                </div>
              </div>
            </div>
          </AccordionSection>

          {/* Section 2: Commercial & Financial Calculator */}
          <AccordionSection
            title="2. Commercial & Financial Calculator"
            subtitle="Configurable calculation bases, VAT, manual overrides, and AED words"
          >
            <FinancialCalculatorSection
              control={control}
              register={register}
              watch={watch}
              setValue={setValue}
            />
          </AccordionSection>

          {/* Section 3: Fully Dynamic Table 2 */}
          <AccordionSection
            title="3. Dynamic Property & Commercial Details (Table 2)"
            subtitle="Unlimited rows — add, edit, hide, delete, or reorder"
          >
            <DynamicFeaturesSection
              control={control}
              register={register}
              watch={watch}
              errors={errors}
              setValue={setValue}
            />
          </AccordionSection>

          {/* Section 4: Paragraphs & Amenities */}
          <AccordionSection
            title="4. Paragraphs & Amenities"
            subtitle={
              proposalType === 'rental'
                ? 'Utilities & Services, availability statement, and closing'
                : 'Layout & Amenities subsections and closing paragraph'
            }
          >
            <AmenitiesAndParagraphsSection
              proposalType={proposalType}
              control={control}
              register={register}
              watch={watch}
              setValue={setValue}
            />
          </AccordionSection>

          {/* Section 5: Multi-Signatory Senders & Layout */}
          <AccordionSection
            title="5. Signatories & A4 Layout Settings"
            subtitle="Select one or more approved Phoenix Aura senders"
          >
            <div className="space-y-4">
              <div>
                <p className="text-xs font-semibold text-slate-700 mb-2">
                  Signatories * (supports co-signatories)
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {senderOptions.map((option) => {
                    const selected = selectedSenders.some(
                      (s) => s.name === option.name && s.mobile === option.mobile,
                    );
                    return (
                      <button
                        key={`${option.name}-${option.mobile}`}
                        type="button"
                        onClick={() => toggleSender(option)}
                        className={`min-h-[52px] px-3.5 py-2.5 rounded-xl border text-left flex items-center justify-between transition-colors cursor-pointer ${
                          selected
                            ? 'border-[#17365D] bg-[#BDD7EE]/35'
                            : 'border-slate-200 bg-white hover:bg-slate-50'
                        }`}
                      >
                        <div>
                          <p className="text-sm font-bold text-slate-900">{option.name}</p>
                          <p className="text-xs text-slate-600">{option.mobile}</p>
                        </div>
                        <span
                          className={`w-5 h-5 rounded flex items-center justify-center border ${
                            selected
                              ? 'bg-[#17365D] border-[#17365D] text-white'
                              : 'border-slate-300 bg-white'
                          }`}
                        >
                          {selected ? <Check className="w-3.5 h-3.5" /> : null}
                        </span>
                      </button>
                    );
                  })}
                </div>
                {errors.senders?.message ? (
                  <p className="text-xs text-red-600 mt-1.5">{errors.senders.message}</p>
                ) : null}
              </div>
            </div>
          </AccordionSection>
        </div>

        {/* Sticky Live A4 Preview Pane (Right column on Desktop, Dedicated tab on Mobile) */}
        <div
          className={`lg:col-span-5 lg:sticky lg:top-4 ${
            mobileTab === 'preview' ? 'block' : 'hidden lg:block'
          }`}
        >
          <LiveA4Preview
            values={allValues}
            referenceNumber={allValues.referenceNumber?.trim() || savedMeta?.referenceNumber}
            revision={savedMeta?.revision ?? 0}
            onChangeSmartFit={(next) => setValue('layout.smartFit', next, { shouldDirty: true })}
            onChangeLayoutMode={(next: LayoutMode) =>
              setValue('layout.layoutMode', next, { shouldDirty: true })
            }
            onChangeFontScale={(next) => setValue('layout.fontScale', next, { shouldDirty: true })}
          />
        </div>
      </div>
    </form>
  );
}
