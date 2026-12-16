import { useEffect, useMemo, useRef, useState } from 'react';
import axios from 'axios';
import {
  AlertTriangle,
  Building2,
  CheckCircle2,
  FileCheck2,
  FileText,
  FolderUp,
  Layers,
  Loader2,
  Merge,
  UploadCloud,
  Users,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { BRAND_COLORS } from '@phoenix/document-template/tokens';
import { api } from '../services/api';

interface ClientOption {
  id: string;
  companyName: string;
  contactPerson?: string;
}

interface PropertyOption {
  id: string;
  internalReference: string;
  location: string;
  rooms?: string;
}

interface ImportClientCluster {
  groupId: string;
  companyName: string;
  contactPersons: string[];
  matchedExistingClientId: string | null;
  matchedExistingCompanyName: string;
  quotationCount: number;
}

interface ImportPropertyCluster {
  groupId: string;
  suggestedInternalRef: string;
  location: string;
  plotNumber: string;
  type: string;
  rooms: string;
  capacity: string;
  matchedExistingPropertyId: string | null;
  matchedExistingInternalRef: string;
  quotationCount: number;
}

interface ImportItemDto {
  itemId: string;
  pairKey: string;
  wordFilename: string;
  pdfFilename: string;
  parseSource: 'docx' | 'doc' | 'pdf';
  confidence: 'high' | 'medium' | 'low';
  warnings: string[];
  include: boolean;
  clientGroupId: string;
  propertyGroupId: string;
  stagedPdf: { sizeBytes: number; pageCount: number } | null;
  parsed: {
    type: 'rental' | 'sale';
    referenceNumber: string;
    revision: number;
    proposalDateIso: string;
    titleBanner: string;
    subject: string;
    client: { name: string; attention: string };
    property: { location: string };
    features: Array<{ label: string; value: string }>;
  };
}

interface ImportSessionDto {
  id: string;
  status: 'staging' | 'committed';
  stats: {
    totalItems: number;
    includedItems: number;
    pairedWordAndPdf: number;
    highConfidence: number;
    mediumConfidence: number;
    lowConfidence: number;
    totalClientClusters: number;
    newClientsToCreate: number;
    existingClientsMatched: number;
    totalPropertyClusters: number;
    newPropertiesToCreate: number;
    existingPropertiesMatched: number;
  };
  items: ImportItemDto[];
  clientClusters: ImportClientCluster[];
  propertyClusters: ImportPropertyCluster[];
  commitSummary: {
    quotationsCreated: number;
    pdfsAttached: number;
    clientsCreated: number;
    clientsLinked: number;
    propertiesCreated: number;
    propertiesLinked: number;
  } | null;
}

interface QueuedPair {
  pairKey: string;
  wordFile?: File;
  pdfFile?: File;
}

function pairSelectedFiles(fileList: File[]): QueuedPair[] {
  const map = new Map<string, QueuedPair>();
  for (const f of fileList) {
    // Ignore Microsoft Word temporary lock files (~$...) and hidden dotfiles
    if (f.name.startsWith('~$') || f.name.startsWith('~WRL') || f.name.startsWith('.')) {
      continue;
    }
    const extMatch = f.name.match(/\.(docx|doc|pdf)$/i);
    if (!extMatch) continue;
    const ext = extMatch[1].toLowerCase();
    const base = f.name
      .slice(0, f.name.length - extMatch[0].length)
      .toLowerCase()
      .replace(/\s+/g, ' ')
      .trim();
    const pair = map.get(base) ?? { pairKey: base };
    if (ext === 'docx' || (ext === 'doc' && !pair.wordFile)) {
      pair.wordFile = f;
    } else if (ext === 'pdf') {
      pair.pdfFile = f;
    }
    map.set(base, pair);
  }
  return Array.from(map.values());
}

export function BulkImportPage() {
  const folderInputRef = useRef<HTMLInputElement>(null);
  const filesInputRef = useRef<HTMLInputElement>(null);

  const [existingClients, setExistingClients] = useState<ClientOption[]>([]);
  const [existingProperties, setExistingProperties] = useState<PropertyOption[]>([]);
  const [session, setSession] = useState<ImportSessionDto | null>(null);
  const [activeTab, setActiveTab] = useState<'clients' | 'properties' | 'quotations'>('clients');
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState({ donePairs: 0, totalPairs: 0 });
  const [committing, setCommitting] = useState(false);
  const [importedStatus, setImportedStatus] = useState<'generated' | 'sent' | 'archived'>('generated');
  const [banner, setBanner] = useState<{ kind: 'success' | 'error'; message: string } | null>(null);
  const [dragOver, setDragOver] = useState(false);

  useEffect(() => {
    api
      .get<{ clients: ClientOption[] }>('/clients')
      .then((r) => setExistingClients(r.data.clients ?? []))
      .catch(() => {});
    api
      .get<{ properties: PropertyOption[] }>('/properties')
      .then((r) => setExistingProperties(r.data.properties ?? []))
      .catch(() => {});
  }, []);

  const processSelectedFiles = async (rawFiles: File[]) => {
    const pairs = pairSelectedFiles(rawFiles);
    if (pairs.length === 0) {
      setBanner({
        kind: 'error',
        message: 'No .doc, .docx, or .pdf files were found in your selection.',
      });
      return;
    }

    setBanner(null);
    setUploading(true);
    setUploadProgress({ donePairs: 0, totalPairs: pairs.length });

    try {
      let targetSessionId = session?.status === 'staging' ? session.id : null;
      if (!targetSessionId) {
        const createdRes = await api.post<{ session: ImportSessionDto }>('/imports/sessions');
        targetSessionId = createdRes.data.session.id;
      }

      // Upload in chunks of 5 proposal pairs (max 10 files) per request to prevent timeouts / memory spikes
      const PAIRS_PER_CHUNK = 5;
      let latestSession: ImportSessionDto | null = null;

      for (let i = 0; i < pairs.length; i += PAIRS_PER_CHUNK) {
        const slice = pairs.slice(i, i + PAIRS_PER_CHUNK);
        const formData = new FormData();
        for (const p of slice) {
          if (p.wordFile) formData.append('files', p.wordFile, p.wordFile.name);
          if (p.pdfFile) formData.append('files', p.pdfFile, p.pdfFile.name);
        }

        const res = await api.post<{ session: ImportSessionDto }>(
          `/imports/sessions/${targetSessionId}/upload`,
          formData,
          { timeout: 120000 },
        );
        latestSession = res.data.session;
        setSession(latestSession);
        setUploadProgress({
          donePairs: Math.min(pairs.length, i + slice.length),
          totalPairs: pairs.length,
        });
      }

      if (latestSession) {
        setBanner({
          kind: 'success',
          message: `Analyzed ${latestSession.stats.totalItems} proposals (${latestSession.stats.pairedWordAndPdf} Word+PDF pairs) and deduplicated ${latestSession.stats.totalClientClusters} clients and ${latestSession.stats.totalPropertyClusters} properties.`,
        });
      }
    } catch (err) {
      const msg = axios.isAxiosError(err)
        ? (err.response?.data as { error?: { message?: string } } | undefined)?.error?.message
        : undefined;
      setBanner({ kind: 'error', message: msg || 'Bulk upload analysis failed.' });
    } finally {
      setUploading(false);
    }
  };

  const patchSession = async (body: Record<string, unknown>) => {
    if (!session) return;
    setBanner(null);
    try {
      const res = await api.patch<{ session: ImportSessionDto }>(
        `/imports/sessions/${session.id}`,
        body,
        { timeout: 60000 },
      );
      setSession(res.data.session);
    } catch (err) {
      const msg = axios.isAxiosError(err)
        ? (err.response?.data as { error?: { message?: string } } | undefined)?.error?.message
        : undefined;
      setBanner({ kind: 'error', message: msg || 'Failed to update import staging.' });
    }
  };

  const handleCommit = async () => {
    if (!session) return;
    setCommitting(true);
    setBanner(null);
    try {
      const res = await api.post<{
        summary: ImportSessionDto['commitSummary'];
        session: ImportSessionDto;
      }>(
        `/imports/sessions/${session.id}/commit`,
        { importedStatus },
        { timeout: 120000 },
      );
      setSession(res.data.session);
      const s = res.data.summary;
      setBanner({
        kind: 'success',
        message: `Import complete! Created ${s?.quotationsCreated ?? 0} quotations (${s?.pdfsAttached ?? 0} PDFs attached), ${s?.clientsCreated ?? 0} new clients (${s?.clientsLinked ?? 0} linked), and ${s?.propertiesCreated ?? 0} new properties (${s?.propertiesLinked ?? 0} linked).`,
      });
    } catch (err) {
      const msg = axios.isAxiosError(err)
        ? (err.response?.data as { error?: { message?: string } } | undefined)?.error?.message
        : undefined;
      setBanner({ kind: 'error', message: msg || 'Failed to commit bulk import.' });
    } finally {
      setCommitting(false);
    }
  };

  const clientNameByGroup = useMemo(() => {
    const m = new Map<string, string>();
    for (const c of session?.clientClusters ?? []) {
      m.set(c.groupId, c.companyName);
    }
    return m;
  }, [session?.clientClusters]);

  const propertyLabelByGroup = useMemo(() => {
    const m = new Map<string, string>();
    for (const p of session?.propertyClusters ?? []) {
      m.set(p.groupId, `${p.suggestedInternalRef} · ${p.location}`);
    }
    return m;
  }, [session?.propertyClusters]);

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="bg-white rounded-xl border border-slate-200 p-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-lg sm:text-xl font-bold text-slate-900">
            Bulk Legacy Quotation Import
          </h1>
          <p className="text-xs text-slate-600 mt-0.5">
            Upload up to 200+ Word (<code>.doc</code> / <code>.docx</code>) and <code>.pdf</code>{' '}
            quotations. Matching Word &amp; PDF files are paired automatically, and repeated Clients
            &amp; Properties are analyzed and deduplicated before saving.
          </p>
        </div>

        {session ? (
          <button
            type="button"
            onClick={() => {
              setSession(null);
              setBanner(null);
            }}
            className="px-3.5 min-h-[40px] rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer shrink-0"
          >
            Start Fresh Batch
          </button>
        ) : null}
      </div>

      {banner ? (
        <div
          role="alert"
          className={`rounded-xl border p-3.5 text-sm ${
            banner.kind === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
              : 'bg-red-50 border-red-200 text-red-700'
          }`}
        >
          {banner.message}
        </div>
      ) : null}

      {/* Upload Dropzone */}
      {session?.status !== 'committed' ? (
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragOver(true);
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragOver(false);
            const dropped = Array.from(e.dataTransfer.files);
            void processSelectedFiles(dropped);
          }}
          className={`rounded-xl border-2 border-dashed p-6 text-center transition-colors bg-white ${
            dragOver ? 'border-[#17365D] bg-[#BDD7EE]/20' : 'border-slate-300'
          }`}
        >
          <UploadCloud className="w-10 h-10 text-[#17365D] mx-auto mb-2" />
          <p className="text-sm font-bold text-slate-900">
            Drop your Quotations folder files here, or pick a folder / file batch
          </p>
          <p className="text-xs text-slate-500 mt-1 mb-4">
            Supports pairs like <code>PA-198.docx</code> + <code>PA-198.pdf</code>. Uploaded in safe
            chunks so large batches won&apos;t time out.
          </p>

          <div className="flex flex-wrap items-center justify-center gap-2.5">
            <input
              ref={folderInputRef}
              type="file"
              multiple
              webkitdirectory=""
              className="hidden"
              onChange={(e) => {
                const picked = Array.from(e.target.files ?? []);
                if (picked.length) void processSelectedFiles(picked);
                e.target.value = '';
              }}
            />
            <input
              ref={filesInputRef}
              type="file"
              multiple
              accept=".doc,.docx,.pdf"
              className="hidden"
              onChange={(e) => {
                const picked = Array.from(e.target.files ?? []);
                if (picked.length) void processSelectedFiles(picked);
                e.target.value = '';
              }}
            />

            <button
              type="button"
              disabled={uploading}
              onClick={() => folderInputRef.current?.click()}
              className="inline-flex items-center gap-2 px-4 min-h-[44px] rounded-lg text-sm font-semibold text-white cursor-pointer disabled:opacity-60"
              style={{ backgroundColor: BRAND_COLORS.navy }}
            >
              <FolderUp className="w-4 h-4" />
              <span>Select Entire Folder</span>
            </button>

            <button
              type="button"
              disabled={uploading}
              onClick={() => filesInputRef.current?.click()}
              className="inline-flex items-center gap-2 px-4 min-h-[44px] rounded-lg border border-slate-300 bg-white text-sm font-semibold text-slate-800 hover:bg-slate-50 cursor-pointer disabled:opacity-60"
            >
              <FileText className="w-4 h-4" />
              <span>Select Multiple Files (.doc / .docx / .pdf)</span>
            </button>
          </div>

          {uploading ? (
            <div className="mt-4 max-w-md mx-auto space-y-1.5">
              <div className="flex items-center justify-center gap-2 text-xs font-semibold text-[#17365D]">
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>
                  Uploading &amp; analyzing {uploadProgress.donePairs} / {uploadProgress.totalPairs}{' '}
                  proposals...
                </span>
              </div>
              <div className="h-2 rounded-full bg-slate-200 overflow-hidden">
                <div
                  className="h-full bg-[#17365D] transition-all"
                  style={{
                    width: `${
                      uploadProgress.totalPairs > 0
                        ? Math.round((uploadProgress.donePairs / uploadProgress.totalPairs) * 100)
                        : 0
                    }%`,
                  }}
                />
              </div>
            </div>
          ) : null}
        </div>
      ) : null}

      {/* Committed Report */}
      {session?.status === 'committed' && session.commitSummary ? (
        <div className="bg-white rounded-xl border border-emerald-200 p-5 space-y-4">
          <div className="flex items-center gap-2 text-emerald-800">
            <CheckCircle2 className="w-6 h-6 shrink-0" />
            <h2 className="text-base font-bold">Bulk Import Successfully Committed</h2>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
            <div className="rounded-lg bg-slate-50 border border-slate-200 p-3">
              <p className="text-slate-500">Quotations Imported</p>
              <p className="text-lg font-bold text-slate-900">
                {session.commitSummary.quotationsCreated}
              </p>
              <p className="text-slate-500">{session.commitSummary.pdfsAttached} PDFs attached</p>
            </div>
            <div className="rounded-lg bg-slate-50 border border-slate-200 p-3">
              <p className="text-slate-500">Clients Registered</p>
              <p className="text-lg font-bold text-slate-900">
                {session.commitSummary.clientsCreated} new
              </p>
              <p className="text-slate-500">{session.commitSummary.clientsLinked} linked existing</p>
            </div>
            <div className="rounded-lg bg-slate-50 border border-slate-200 p-3">
              <p className="text-slate-500">Properties Registered</p>
              <p className="text-lg font-bold text-slate-900">
                {session.commitSummary.propertiesCreated} new
              </p>
              <p className="text-slate-500">
                {session.commitSummary.propertiesLinked} linked existing
              </p>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <Link
              to="/quotations"
              className="px-4 py-2 rounded-lg bg-[#17365D] text-white text-xs font-semibold"
            >
              View All Quotations
            </Link>
            <Link
              to="/clients"
              className="px-4 py-2 rounded-lg border border-slate-300 bg-white text-slate-800 text-xs font-semibold"
            >
              View Clients
            </Link>
            <Link
              to="/properties"
              className="px-4 py-2 rounded-lg border border-slate-300 bg-white text-slate-800 text-xs font-semibold"
            >
              View Properties
            </Link>
          </div>
        </div>
      ) : null}

      {/* Staging Review & Deduplication Panel */}
      {session && session.status === 'staging' && session.items.length > 0 ? (
        <div className="space-y-4">
          {/* Stats Bar */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="bg-white rounded-xl border border-slate-200 p-3.5">
              <div className="flex items-center gap-2 text-xs text-slate-500">
                <Layers className="w-4 h-4 text-[#17365D]" />
                <span>Proposals Staged</span>
              </div>
              <p className="text-xl font-bold text-slate-900 mt-1">
                {session.stats.includedItems} / {session.stats.totalItems}
              </p>
              <p className="text-[11px] text-slate-500">
                {session.stats.pairedWordAndPdf} Word+PDF paired
              </p>
            </div>

            <div className="bg-white rounded-xl border border-slate-200 p-3.5">
              <div className="flex items-center gap-2 text-xs text-slate-500">
                <Users className="w-4 h-4 text-[#17365D]" />
                <span>Unique Clients Detected</span>
              </div>
              <p className="text-xl font-bold text-slate-900 mt-1">
                {session.stats.totalClientClusters}
              </p>
              <p className="text-[11px] text-slate-500">
                {session.stats.newClientsToCreate} new · {session.stats.existingClientsMatched}{' '}
                matched existing
              </p>
            </div>

            <div className="bg-white rounded-xl border border-slate-200 p-3.5">
              <div className="flex items-center gap-2 text-xs text-slate-500">
                <Building2 className="w-4 h-4 text-[#17365D]" />
                <span>Unique Properties Detected</span>
              </div>
              <p className="text-xl font-bold text-slate-900 mt-1">
                {session.stats.totalPropertyClusters}
              </p>
              <p className="text-[11px] text-slate-500">
                {session.stats.newPropertiesToCreate} new ·{' '}
                {session.stats.existingPropertiesMatched} matched existing
              </p>
            </div>

            <div className="bg-white rounded-xl border border-slate-200 p-3.5">
              <div className="flex items-center gap-2 text-xs text-slate-500">
                <AlertTriangle className="w-4 h-4 text-amber-600" />
                <span>Extraction Confidence</span>
              </div>
              <p className="text-xl font-bold text-slate-900 mt-1">
                {session.stats.highConfidence} High
              </p>
              <p className="text-[11px] text-slate-500">
                {session.stats.mediumConfidence} medium · {session.stats.lowConfidence} need review
              </p>
            </div>
          </div>

          {/* Review Tabs & Commit Controls */}
          <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 bg-slate-50 flex flex-col md:flex-row md:items-center md:justify-between gap-3">
              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    {
                      key: 'clients',
                      label: `1. Clients (${session.clientClusters.length})`,
                    },
                    {
                      key: 'properties',
                      label: `2. Properties (${session.propertyClusters.length})`,
                    },
                    {
                      key: 'quotations',
                      label: `3. Quotations (${session.items.length})`,
                    },
                  ] as const
                ).map((t) => (
                  <button
                    key={t.key}
                    type="button"
                    onClick={() => setActiveTab(t.key)}
                    className={`px-3.5 py-2 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
                      activeTab === t.key
                        ? 'bg-[#17365D] text-white'
                        : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <select
                  aria-label="Status for imported quotations"
                  value={importedStatus}
                  onChange={(e) =>
                    setImportedStatus(e.target.value as 'generated' | 'sent' | 'archived')
                  }
                  className="h-10 px-3 rounded-lg border border-slate-300 bg-white text-xs font-semibold"
                >
                  <option value="generated">Save Status: Generated</option>
                  <option value="sent">Save Status: Sent</option>
                  <option value="archived">Save Status: Archived</option>
                </select>

                <button
                  type="button"
                  disabled={committing || session.stats.includedItems === 0}
                  onClick={() => void handleCommit()}
                  className="inline-flex items-center gap-2 px-4 h-10 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                >
                  {committing ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <FileCheck2 className="w-4 h-4" />
                  )}
                  <span>
                    {committing
                      ? 'Importing...'
                      : `Commit ${session.stats.includedItems} Quotations to DB`}
                  </span>
                </button>
              </div>
            </div>

            {/* Tab 1: Clients */}
            {activeTab === 'clients' ? (
              <div className="divide-y divide-slate-100">
                {session.clientClusters.map((c) => (
                  <div
                    key={c.groupId}
                    className="p-3.5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 text-xs"
                  >
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-bold text-slate-900">{c.companyName}</span>
                        <span className="px-2 py-0.5 rounded-full bg-[#BDD7EE] text-black font-bold">
                          {c.quotationCount} quotation{c.quotationCount === 1 ? '' : 's'}
                        </span>
                        {c.matchedExistingClientId ? (
                          <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 font-semibold border border-emerald-200">
                            Matched Existing DB Client
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded-full bg-blue-50 text-[#17365D] font-semibold border border-blue-200">
                            Will Create New Client
                          </span>
                        )}
                      </div>
                      {c.contactPersons.length > 0 ? (
                        <p className="text-slate-600 mt-0.5">
                          Contacts: {c.contactPersons.join(' / ')}
                        </p>
                      ) : null}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        value={c.matchedExistingClientId ?? ''}
                        onChange={(e) =>
                          void patchSession({
                            linkClientToExisting: {
                              groupId: c.groupId,
                              existingClientId: e.target.value || null,
                            },
                          })
                        }
                        className="h-9 px-2.5 rounded-lg border border-slate-300 bg-white text-xs"
                      >
                        <option value="">Create as new Client</option>
                        {existingClients.map((ec) => (
                          <option key={ec.id} value={ec.id}>
                            Link to: {ec.companyName}
                          </option>
                        ))}
                      </select>

                      {session.clientClusters.length > 1 ? (
                        <div className="inline-flex items-center gap-1">
                          <Merge className="w-3.5 h-3.5 text-slate-400" />
                          <select
                            value=""
                            onChange={(e) => {
                              if (!e.target.value) return;
                              void patchSession({
                                mergeClientGroups: {
                                  sourceGroupId: c.groupId,
                                  targetGroupId: e.target.value,
                                },
                              });
                            }}
                            className="h-9 px-2.5 rounded-lg border border-slate-300 bg-white text-xs"
                          >
                            <option value="">Merge into...</option>
                            {session.clientClusters
                              .filter((other) => other.groupId !== c.groupId)
                              .map((other) => (
                                <option key={other.groupId} value={other.groupId}>
                                  {other.companyName} ({other.quotationCount})
                                </option>
                              ))}
                          </select>
                        </div>
                      ) : null}
                    </div>
                  </div>
                ))}
              </div>
            ) : null}

            {/* Tab 2: Properties */}
            {activeTab === 'properties' ? (
              <div className="divide-y divide-slate-100">
                {session.propertyClusters.map((p) => (
                  <div
                    key={p.groupId}
                    className="p-3.5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 text-xs"
                  >
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        {p.matchedExistingPropertyId ? (
                          <span className="font-mono font-bold text-[#17365D]">
                            {p.matchedExistingInternalRef || p.suggestedInternalRef}
                          </span>
                        ) : (
                          <input
                            type="text"
                            aria-label="Property internal reference"
                            defaultValue={p.suggestedInternalRef}
                            onBlur={(e) => {
                              const next = e.target.value.trim();
                              if (next && next !== p.suggestedInternalRef) {
                                void patchSession({
                                  updatePropertyCluster: {
                                    groupId: p.groupId,
                                    suggestedInternalRef: next,
                                  },
                                });
                              }
                            }}
                            className="w-64 px-2 py-1 rounded border border-slate-300 font-mono text-xs font-bold text-[#17365D]"
                          />
                        )}
                        <span className="text-sm font-bold text-slate-900">{p.location}</span>
                        <span className="px-2 py-0.5 rounded-full bg-[#BDD7EE] text-black font-bold">
                          {p.quotationCount} quotation{p.quotationCount === 1 ? '' : 's'}
                        </span>
                        {p.matchedExistingPropertyId ? (
                          <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 font-semibold border border-emerald-200">
                            Matched Existing Property
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded-full bg-blue-50 text-[#17365D] font-semibold border border-blue-200">
                            Will Create New Property
                          </span>
                        )}
                      </div>
                      <p className="text-slate-600 mt-0.5">
                        {[
                          p.type,
                          p.plotNumber ? `Plot: ${p.plotNumber}` : '',
                          p.rooms ? `Rooms: ${p.rooms}` : '',
                          p.capacity ? `Capacity: ${p.capacity}` : '',
                        ]
                          .filter(Boolean)
                          .join(' · ') || 'Details from proposal'}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <select
                        value={p.matchedExistingPropertyId ?? ''}
                        onChange={(e) =>
                          void patchSession({
                            linkPropertyToExisting: {
                              groupId: p.groupId,
                              existingPropertyId: e.target.value || null,
                            },
                          })
                        }
                        className="h-9 px-2.5 rounded-lg border border-slate-300 bg-white text-xs"
                      >
                        <option value="">Create as new Property</option>
                        {existingProperties.map((ep) => (
                          <option key={ep.id} value={ep.id}>
                            Link to: {ep.internalReference} — {ep.location}
                          </option>
                        ))}
                      </select>

                      {session.propertyClusters.length > 1 ? (
                        <div className="inline-flex items-center gap-1">
                          <Merge className="w-3.5 h-3.5 text-slate-400" />
                          <select
                            value=""
                            onChange={(e) => {
                              if (!e.target.value) return;
                              void patchSession({
                                mergePropertyGroups: {
                                  sourceGroupId: p.groupId,
                                  targetGroupId: e.target.value,
                                },
                              });
                            }}
                            className="h-9 px-2.5 rounded-lg border border-slate-300 bg-white text-xs"
                          >
                            <option value="">Merge into...</option>
                            {session.propertyClusters
                              .filter((other) => other.groupId !== p.groupId)
                              .map((other) => (
                                <option key={other.groupId} value={other.groupId}>
                                  {other.suggestedInternalRef} — {other.location}
                                </option>
                              ))}
                          </select>
                        </div>
                      ) : null}
                    </div>
                  </div>
                ))}
              </div>
            ) : null}

            {/* Tab 3: Quotations Preview */}
            {activeTab === 'quotations' ? (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs border-collapse">
                  <thead className="bg-slate-100 text-slate-700 border-b border-slate-200">
                    <tr>
                      <th className="p-2.5">Import</th>
                      <th className="p-2.5">Files</th>
                      <th className="p-2.5">Ref No</th>
                      <th className="p-2.5">Type</th>
                      <th className="p-2.5">Client Group</th>
                      <th className="p-2.5">Property Group</th>
                      <th className="p-2.5">Rows</th>
                      <th className="p-2.5">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {session.items.map((item) => (
                      <tr key={item.itemId} className={item.include ? '' : 'opacity-45 bg-slate-50'}>
                        <td className="p-2.5">
                          <input
                            type="checkbox"
                            checked={item.include}
                            onChange={(e) =>
                              void patchSession({
                                itemUpdates: [{ itemId: item.itemId, include: e.target.checked }],
                              })
                            }
                            className="w-4 h-4 accent-[#17365D]"
                          />
                        </td>
                        <td className="p-2.5">
                          <div className="font-medium text-slate-900 max-w-[190px] truncate">
                            {item.wordFilename || item.pdfFilename}
                          </div>
                          <div className="flex gap-1 mt-0.5">
                            {item.wordFilename ? (
                              <span className="px-1.5 py-0.2 rounded bg-blue-100 text-blue-800 text-[10px] font-bold">
                                WORD
                              </span>
                            ) : null}
                            {item.pdfFilename ? (
                              <span className="px-1.5 py-0.2 rounded bg-emerald-100 text-emerald-800 text-[10px] font-bold">
                                PDF
                              </span>
                            ) : null}
                          </div>
                        </td>
                        <td className="p-2.5">
                          <input
                            type="text"
                            defaultValue={item.parsed.referenceNumber}
                            onBlur={(e) => {
                              const next = e.target.value.trim();
                              if (next && next !== item.parsed.referenceNumber) {
                                void patchSession({
                                  itemUpdates: [{ itemId: item.itemId, referenceNumber: next }],
                                });
                              }
                            }}
                            className="w-32 px-2 py-1 rounded border border-slate-300 font-semibold"
                          />
                          {item.parsed.revision > 0 ? (
                            <span className="ml-1 text-[10px] font-bold text-slate-500">
                              Rev.{String(item.parsed.revision).padStart(2, '0')}
                            </span>
                          ) : null}
                        </td>
                        <td className="p-2.5">
                          <select
                            value={item.parsed.type}
                            onChange={(e) =>
                              void patchSession({
                                itemUpdates: [
                                  {
                                    itemId: item.itemId,
                                    type: e.target.value as 'rental' | 'sale',
                                  },
                                ],
                              })
                            }
                            className="px-2 py-1 rounded border border-slate-300 bg-white uppercase font-semibold"
                          >
                            <option value="rental">Rental</option>
                            <option value="sale">Sale</option>
                          </select>
                        </td>
                        <td className="p-2.5 max-w-[160px] truncate">
                          {clientNameByGroup.get(item.clientGroupId) ?? item.parsed.client.name}
                        </td>
                        <td className="p-2.5 max-w-[180px] truncate">
                          {propertyLabelByGroup.get(item.propertyGroupId) ??
                            item.parsed.property.location}
                        </td>
                        <td className="p-2.5 font-semibold">{item.parsed.features.length}</td>
                        <td className="p-2.5">
                          <span
                            className={`inline-block px-2 py-0.5 rounded-full font-semibold ${
                              item.confidence === 'high'
                                ? 'bg-emerald-50 text-emerald-700'
                                : item.confidence === 'medium'
                                  ? 'bg-amber-50 text-amber-800'
                                  : 'bg-red-50 text-red-700'
                            }`}
                          >
                            {item.confidence}
                          </span>
                          {item.warnings.length > 0 ? (
                            <p className="text-[10px] text-amber-800 mt-0.5 max-w-[200px]">
                              {item.warnings[0]}
                            </p>
                          ) : null}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}
