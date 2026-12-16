import { useEffect, useState } from 'react';
import { Building2, ExternalLink, FilePlus2, Files, Users } from 'lucide-react';
import { Link } from 'react-router-dom';
import { BRAND_COLORS } from '@phoenix/document-template/tokens';
import { useAuth } from '../context/AuthContext';
import { api } from '../services/api';

interface SummaryResponse {
  counts: {
    total: number;
    draft: number;
    generated: number;
    sent: number;
    revised: number;
    archived: number;
  };
  recent: Array<{
    id: string;
    referenceNumber: string;
    revision: number;
    type: 'rental' | 'sale';
    status: string;
    client: { name: string };
    property: { location: string };
  }>;
}

export function DashboardPage() {
  const { user } = useAuth();
  const [summary, setSummary] = useState<SummaryResponse | null>(null);

  useEffect(() => {
    api
      .get<SummaryResponse>('/quotations/summary')
      .then((res) => setSummary(res.data))
      .catch(() => {
        // Keep clean shell if summary unavailable
      });
  }, []);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold text-slate-900">
            Welcome, {user?.name}
          </h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Create and manage branded Phoenix Aura rental and sale proposals.
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <Link
            to="/quotations/new?type=rental"
            className="inline-flex items-center gap-2 px-4 min-h-[44px] rounded-lg text-sm font-semibold text-white"
            style={{ backgroundColor: BRAND_COLORS.navy }}
          >
            <FilePlus2 className="w-4 h-4" />
            <span>New Rental Proposal</span>
          </Link>
          <Link
            to="/quotations/new?type=sale"
            className="inline-flex items-center gap-2 px-4 min-h-[44px] rounded-lg text-sm font-semibold border border-slate-300 bg-white text-slate-800 hover:bg-slate-50"
          >
            <FilePlus2 className="w-4 h-4" />
            <span>New Sale Proposal</span>
          </Link>
        </div>
      </div>

      {/* Live Quotation Status Counts */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {[
          { label: 'Total Quotations', value: summary?.counts.total ?? 0 },
          { label: 'Drafts', value: summary?.counts.draft ?? 0 },
          { label: 'PDF Generated', value: summary?.counts.generated ?? 0 },
          { label: 'Sent / Revised', value: (summary?.counts.sent ?? 0) + (summary?.counts.revised ?? 0) },
        ].map((stat) => (
          <div key={stat.label} className="bg-white rounded-xl border border-slate-200 p-4">
            <p className="text-xs font-medium text-slate-500">{stat.label}</p>
            <p className="text-2xl font-bold text-[#17365D] mt-1">{stat.value}</p>
          </div>
        ))}
      </div>

      {/* Quick Directory Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <Link
          to="/quotations"
          className="bg-white rounded-xl border border-slate-200 p-4 hover:border-slate-300 transition-colors"
        >
          <div className="flex items-center gap-3">
            <Files className="w-5 h-5 text-[#17365D]" />
            <h2 className="text-sm font-bold text-slate-900">All Quotations</h2>
          </div>
          <p className="text-xs text-slate-500 mt-2">
            Search drafts, generated PDFs, revisions, and archived proposals.
          </p>
        </Link>

        <Link
          to="/clients"
          className="bg-white rounded-xl border border-slate-200 p-4 hover:border-slate-300 transition-colors"
        >
          <div className="flex items-center gap-3">
            <Users className="w-5 h-5 text-[#17365D]" />
            <h2 className="text-sm font-bold text-slate-900">Clients Directory</h2>
          </div>
          <p className="text-xs text-slate-500 mt-2">
            Reusable client records with snapshot-isolated quotation selection.
          </p>
        </Link>

        <Link
          to="/properties"
          className="bg-white rounded-xl border border-slate-200 p-4 hover:border-slate-300 transition-colors"
        >
          <div className="flex items-center gap-3">
            <Building2 className="w-5 h-5 text-[#17365D]" />
            <h2 className="text-sm font-bold text-slate-900">Properties Directory</h2>
          </div>
          <p className="text-xs text-slate-500 mt-2">
            Saved buildings, capacities, MOHRE details, and commercial terms.
          </p>
        </Link>
      </div>

      {/* Recent Quotations */}
      {summary && summary.recent.length > 0 ? (
        <section className="bg-white rounded-xl border border-slate-200 overflow-hidden">
          <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900">Recent Quotations</h2>
            <Link to="/quotations" className="text-xs font-semibold text-[#17365D] hover:underline">
              View All
            </Link>
          </div>
          <div className="divide-y divide-slate-100">
            {summary.recent.map((q) => (
              <div
                key={q.id}
                className="px-4 py-3 flex items-center justify-between gap-3 text-sm"
              >
                <div className="min-w-0">
                  <p className="font-semibold text-slate-900 truncate">
                    {q.referenceNumber}
                    {q.revision > 0 ? ` (Rev. ${String(q.revision).padStart(2, '0')})` : ''} ·{' '}
                    {q.client?.name}
                  </p>
                  <p className="text-xs text-slate-500 truncate">
                    {q.property?.location} · <span className="capitalize">{q.status}</span>
                  </p>
                </div>
                <Link
                  to={`/quotations/${q.id}/edit`}
                  className="inline-flex items-center gap-1 px-3 min-h-[36px] rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 shrink-0"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Open</span>
                </Link>
              </div>
            ))}
          </div>
        </section>
      ) : null}
    </div>
  );
}
