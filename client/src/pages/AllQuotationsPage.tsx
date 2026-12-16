import { useCallback, useEffect, useState } from 'react';
import axios from 'axios';
import {
  Archive,
  Copy,
  Download,
  ExternalLink,
  Files,
  GitBranchPlus,
  Search,
  Send,
} from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import type { QuotationStatus } from '@phoenix/document-template';
import { api } from '../services/api';

interface QuotationHistoryItem {
  id: string;
  _id?: string;
  referenceNumber: string;
  revision: number;
  version: number;
  type: 'rental' | 'sale';
  status: QuotationStatus;
  proposalDate: string;
  subject: string;
  client: { name: string };
  property: { location: string };
  pdf?: { generatedAt?: string | null; pageCount?: number | null };
  createdAt?: string;
}

const STATUS_BADGE_CLASSES: Record<QuotationStatus, string> = {
  draft: 'bg-slate-100 text-slate-700 border-slate-300',
  generated: 'bg-blue-50 text-blue-800 border-blue-200',
  sent: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  revised: 'bg-amber-50 text-amber-800 border-amber-200',
  archived: 'bg-zinc-100 text-zinc-500 border-zinc-200',
};

function formatDateShort(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

export function AllQuotationsPage() {
  const navigate = useNavigate();
  const [quotations, setQuotations] = useState<QuotationHistoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const fetchList = useCallback(async () => {
    setLoading(true);
    setErrorBanner(null);
    try {
      const res = await api.get<{ quotations: QuotationHistoryItem[] }>('/quotations', {
        params: {
          q: q || undefined,
          type: typeFilter || undefined,
          status: statusFilter || undefined,
          fromDate: fromDate || undefined,
          toDate: toDate || undefined,
        },
      });
      setQuotations(res.data.quotations);
    } catch {
      setErrorBanner('Failed to load quotation history.');
    } finally {
      setLoading(false);
    }
  }, [q, typeFilter, statusFilter, fromDate, toDate]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void fetchList();
    }, 200);
    return () => clearTimeout(timer);
  }, [fetchList]);

  const handleDuplicate = async (item: QuotationHistoryItem) => {
    const targetId = item.id ?? item._id ?? '';
    setBusyId(targetId);
    try {
      const res = await api.post<{ quotation: { id: string } }>(
        `/quotations/${targetId}/duplicate`,
      );
      navigate(`/quotations/${res.data.quotation.id}/edit`);
    } catch {
      setErrorBanner('Failed to duplicate quotation.');
    } finally {
      setBusyId(null);
    }
  };

  const handleCreateRevision = async (item: QuotationHistoryItem) => {
    const targetId = item.id ?? item._id ?? '';
    setBusyId(targetId);
    try {
      const res = await api.post<{ quotation: { id: string } }>(
        `/quotations/${targetId}/revisions`,
      );
      navigate(`/quotations/${res.data.quotation.id}/edit`);
    } catch {
      setErrorBanner('Failed to create revision.');
    } finally {
      setBusyId(null);
    }
  };

  const handleStatusChange = async (item: QuotationHistoryItem, status: QuotationStatus) => {
    const targetId = item.id ?? item._id ?? '';
    setBusyId(targetId);
    try {
      await api.patch(`/quotations/${targetId}/status`, {
        status,
        version: item.version,
      });
      await fetchList();
    } catch (err) {
      const msg = axios.isAxiosError(err)
        ? (err.response?.data as { error?: { message?: string } } | undefined)?.error?.message
        : undefined;
      setErrorBanner(msg || 'Failed to update status.');
    } finally {
      setBusyId(null);
    }
  };

  const handleDownloadPdf = async (item: QuotationHistoryItem) => {
    const targetId = item.id ?? item._id ?? '';
    setBusyId(targetId);
    try {
      const res = await api.get<Blob>(`/quotations/${targetId}/pdf`, { responseType: 'blob' });
      const revTag = `Rev${String(item.revision).padStart(2, '0')}`;
      const url = URL.createObjectURL(res.data);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${item.referenceNumber}-${revTag}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch {
      setErrorBanner('Failed to download PDF.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
            <Files className="w-5 h-5 text-[#17365D]" />
            <span>All Quotations</span>
          </h1>
          <p className="text-xs text-slate-600 mt-0.5">
            Search, duplicate, track status, download PDFs, and issue traceable revisions.
          </p>
        </div>

        <Link
          to="/quotations/new"
          className="inline-flex items-center justify-center px-4 min-h-[44px] rounded-lg bg-[#17365D] text-white text-sm font-semibold"
        >
          + New Quotation
        </Link>
      </div>

      {/* Filters */}
      <div className="bg-white rounded-xl border border-slate-200 p-3.5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
        <div className="relative lg:col-span-2">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Ref, client, property, or subject..."
            className="w-full min-h-[42px] pl-9 pr-3 py-1.5 rounded-lg border border-slate-300 text-sm"
          />
        </div>

        <select
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value)}
          className="min-h-[42px] px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-sm"
        >
          <option value="">All Types</option>
          <option value="rental">Rental</option>
          <option value="sale">Sale</option>
        </select>

        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          className="min-h-[42px] px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-sm"
        >
          <option value="">All Statuses</option>
          <option value="draft">Draft</option>
          <option value="generated">Generated</option>
          <option value="sent">Sent</option>
          <option value="revised">Revised</option>
          <option value="archived">Archived</option>
        </select>

        <div className="grid grid-cols-2 gap-1.5">
          <input
            type="date"
            aria-label="From date"
            value={fromDate}
            onChange={(e) => setFromDate(e.target.value)}
            className="min-h-[42px] px-2 py-1 rounded-lg border border-slate-300 text-xs"
          />
          <input
            type="date"
            aria-label="To date"
            value={toDate}
            onChange={(e) => setToDate(e.target.value)}
            className="min-h-[42px] px-2 py-1 rounded-lg border border-slate-300 text-xs"
          />
        </div>
      </div>

      {errorBanner ? (
        <div className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm text-red-700">
          {errorBanner}
        </div>
      ) : null}

      {loading ? (
        <div className="p-6 text-sm text-slate-500">Loading quotations...</div>
      ) : quotations.length === 0 ? (
        <div className="bg-white rounded-xl border border-slate-200 p-8 text-center text-sm text-slate-500">
          No quotations matched your filters.
        </div>
      ) : (
        <div className="space-y-3">
          {quotations.map((item) => {
            const id = item.id ?? item._id ?? '';
            const revLabel =
              item.revision > 0 ? `Rev. ${String(item.revision).padStart(2, '0')}` : 'Original';
            const disabled = busyId === id;

            return (
              <div
                key={id}
                className="bg-white rounded-xl border border-slate-200 p-4 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-bold text-[#17365D]">
                      {item.referenceNumber}
                    </span>
                    <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-[#BDD7EE] text-black">
                      {revLabel}
                    </span>
                    <span
                      className={`text-[11px] font-semibold px-2 py-0.5 rounded-full border capitalize ${
                        STATUS_BADGE_CLASSES[item.status]
                      }`}
                    >
                      {item.status}
                    </span>
                    <span className="text-[11px] uppercase font-semibold text-slate-500">
                      {item.type}
                    </span>
                    <span className="text-xs text-slate-400">
                      {formatDateShort(item.proposalDate)}
                    </span>
                  </div>

                  <p className="text-sm font-semibold text-slate-900 truncate">
                    {item.client?.name} — {item.property?.location}
                  </p>
                  <p className="text-xs text-slate-500 truncate">{item.subject}</p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <Link
                    to={`/quotations/${id}/edit`}
                    className="inline-flex items-center gap-1.5 px-3 min-h-[38px] rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>{item.status === 'draft' ? 'Edit' : 'View'}</span>
                  </Link>

                  {item.pdf?.generatedAt ? (
                    <button
                      type="button"
                      disabled={disabled}
                      onClick={() => void handleDownloadPdf(item)}
                      className="inline-flex items-center gap-1.5 px-3 min-h-[38px] rounded-lg bg-emerald-700 text-white text-xs font-semibold hover:bg-emerald-800 cursor-pointer disabled:opacity-50"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>PDF</span>
                    </button>
                  ) : null}

                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() => void handleCreateRevision(item)}
                    className="inline-flex items-center gap-1.5 px-3 min-h-[38px] rounded-lg border border-[#17365D] text-[#17365D] text-xs font-semibold hover:bg-slate-50 cursor-pointer disabled:opacity-50"
                  >
                    <GitBranchPlus className="w-3.5 h-3.5" />
                    <span>Revise</span>
                  </button>

                  <button
                    type="button"
                    disabled={disabled}
                    onClick={() => void handleDuplicate(item)}
                    className="inline-flex items-center gap-1.5 px-3 min-h-[38px] rounded-lg border border-slate-300 text-slate-700 text-xs font-semibold hover:bg-slate-50 cursor-pointer disabled:opacity-50"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    <span>Duplicate</span>
                  </button>

                  {item.status === 'generated' ? (
                    <button
                      type="button"
                      disabled={disabled}
                      onClick={() => void handleStatusChange(item, 'sent')}
                      className="inline-flex items-center gap-1.5 px-3 min-h-[38px] rounded-lg border border-emerald-300 text-emerald-800 text-xs font-semibold hover:bg-emerald-50 cursor-pointer disabled:opacity-50"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>Mark Sent</span>
                    </button>
                  ) : null}

                  {item.status !== 'archived' ? (
                    <button
                      type="button"
                      disabled={disabled}
                      onClick={() => void handleStatusChange(item, 'archived')}
                      className="inline-flex items-center gap-1.5 px-3 min-h-[38px] rounded-lg border border-slate-200 text-slate-500 text-xs font-semibold hover:bg-slate-50 cursor-pointer disabled:opacity-50"
                    >
                      <Archive className="w-3.5 h-3.5" />
                      <span>Archive</span>
                    </button>
                  ) : null}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
