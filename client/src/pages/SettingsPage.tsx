import { useEffect, useState } from 'react';
import axios from 'axios';
import {
  FileText,
  Image as ImageIcon,
  Lock,
  Plus,
  Save,
  Settings,
  ShieldCheck,
  Upload,
  UserCheck,
  UserX,
  Users,
} from 'lucide-react';
import { BRAND_COLORS, BRAND_FONTS, BRAND_TOKEN_VERSION } from '@phoenix/document-template/tokens';
import { api } from '../services/api';

type SettingsTab = 'company' | 'assets' | 'senders' | 'users' | 'audit';

interface CompanySettingsDto {
  version: number;
  companyName: string;
  closingCompanyName: string;
  defaultVatRate: number;
  employeeVisibilityScope: 'all' | 'own';
  lockQuotationOnPdfGeneration: boolean;
  smartFitFloors: {
    calibriBodyMinPt: number;
    arialStrongMinPt: number;
    footerMinPt: number;
    marginTopMinMm: number;
    marginBottomMinMm: number;
    marginXMinMm: number;
  };
}

interface AssetDto {
  id: string;
  assetType: 'letterhead' | 'seal' | 'logo' | 'watermark' | 'footer';
  filename: string;
  storageProvider: string;
  version: number;
  checksumSha256: string;
  mimeType: string;
  widthPx: number | null;
  heightPx: number | null;
  aspectRatio: number | null;
  isActive: boolean;
}

interface SenderDto {
  id: string;
  name: string;
  mobile: string;
  title?: string;
  isActive: boolean;
}

interface UserDto {
  id: string;
  name: string;
  email: string;
  role: 'admin' | 'employee';
  isActive: boolean;
}

interface AuditLogDto {
  id: string;
  actorEmail: string;
  action: string;
  entityType: string;
  entityId: string;
  createdAt: string;
  metadata?: Record<string, unknown>;
}

export function SettingsPage() {
  const [tab, setTab] = useState<SettingsTab>('company');
  const [banner, setBanner] = useState<{ kind: 'success' | 'error'; message: string } | null>(null);

  // Company Settings state
  const [settings, setSettings] = useState<CompanySettingsDto | null>(null);
  const [savingSettings, setSavingSettings] = useState(false);

  // Assets state
  const [assets, setAssets] = useState<AssetDto[]>([]);
  const [uploadType, setUploadType] = useState<AssetDto['assetType']>('seal');
  const [uploadingAsset, setUploadingAsset] = useState(false);

  // Senders state
  const [senders, setSenders] = useState<SenderDto[]>([]);
  const [newSender, setNewSender] = useState({ name: '', mobile: '', title: '' });

  // Users state
  const [users, setUsers] = useState<UserDto[]>([]);
  const [newUser, setNewUser] = useState({
    name: '',
    email: '',
    password: '',
    role: 'employee' as 'admin' | 'employee',
  });

  // Audit logs state
  const [auditLogs, setAuditLogs] = useState<AuditLogDto[]>([]);
  const [auditFilter, setAuditFilter] = useState('');

  const loadAll = async () => {
    try {
      const [sRes, aRes, sndRes, uRes, audRes] = await Promise.all([
        api.get<{ settings: CompanySettingsDto }>('/settings'),
        api.get<{ assets: AssetDto[] }>('/assets'),
        api.get<{ senders: SenderDto[] }>('/senders', { params: { includeInactive: 'true' } }),
        api.get<{ users: UserDto[] }>('/users'),
        api.get<{ logs: AuditLogDto[] }>('/audit-logs', {
          params: auditFilter ? { action: auditFilter } : undefined,
        }),
      ]);
      setSettings(sRes.data.settings);
      setAssets(aRes.data.assets ?? []);
      setSenders(sndRes.data.senders ?? []);
      setUsers(uRes.data.users ?? []);
      setAuditLogs(audRes.data.logs ?? []);
    } catch {
      setBanner({ kind: 'error', message: 'Failed to load administrator settings.' });
    }
  };

  useEffect(() => {
    void loadAll();
  }, []);

  const handleSaveSettings = async () => {
    if (!settings) return;
    setSavingSettings(true);
    setBanner(null);
    try {
      const res = await api.put<{ settings: CompanySettingsDto }>('/settings', {
        companyName: settings.companyName,
        closingCompanyName: settings.closingCompanyName,
        defaultVatRate: Number(settings.defaultVatRate),
        employeeVisibilityScope: settings.employeeVisibilityScope,
        lockQuotationOnPdfGeneration: settings.lockQuotationOnPdfGeneration,
        smartFitFloors: settings.smartFitFloors,
      });
      setSettings(res.data.settings);
      setBanner({
        kind: 'success',
        message: `Saved company settings (v${res.data.settings.version}).`,
      });
    } catch (err) {
      const msg = axios.isAxiosError(err)
        ? (err.response?.data as { error?: { message?: string } } | undefined)?.error?.message
        : undefined;
      setBanner({ kind: 'error', message: msg || 'Failed to update settings.' });
    } finally {
      setSavingSettings(false);
    }
  };

  const handleAssetFileChange = async (file: File | undefined) => {
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/svg+xml'].includes(file.type)) {
      setBanner({ kind: 'error', message: 'Upload a PNG, JPEG, or SVG image file.' });
      return;
    }

    setUploadingAsset(true);
    setBanner(null);
    try {
      const dataBase64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = () => reject(new Error('File read failed'));
        reader.readAsDataURL(file);
      });

      const res = await api.post<{ asset: AssetDto }>(`/assets/${uploadType}`, {
        filename: file.name,
        mimeType: file.type,
        dataBase64,
      });
      setBanner({
        kind: 'success',
        message: `Uploaded ${res.data.asset.assetType} v${res.data.asset.version} to ${res.data.asset.storageProvider}.`,
      });
      await loadAll();
    } catch (err) {
      const msg = axios.isAxiosError(err)
        ? (err.response?.data as { error?: { message?: string } } | undefined)?.error?.message
        : undefined;
      setBanner({ kind: 'error', message: msg || 'Asset upload failed.' });
    } finally {
      setUploadingAsset(false);
    }
  };

  const handleCreateSender = async () => {
    if (!newSender.name.trim() || !newSender.mobile.trim()) return;
    setBanner(null);
    try {
      await api.post('/senders', newSender);
      setNewSender({ name: '', mobile: '', title: '' });
      setBanner({ kind: 'success', message: 'Added sender profile.' });
      await loadAll();
    } catch (err) {
      const msg = axios.isAxiosError(err)
        ? (err.response?.data as { error?: { message?: string } } | undefined)?.error?.message
        : undefined;
      setBanner({ kind: 'error', message: msg || 'Failed to add sender.' });
    }
  };

  const handleToggleSender = async (sender: SenderDto) => {
    try {
      await api.put(`/senders/${sender.id}`, { isActive: !sender.isActive });
      await loadAll();
    } catch {
      setBanner({ kind: 'error', message: 'Failed to update sender status.' });
    }
  };

  const handleCreateUser = async () => {
    if (!newUser.name.trim() || !newUser.email.trim() || newUser.password.length < 8) {
      setBanner({ kind: 'error', message: 'Provide name, valid email, and password (8+ chars).' });
      return;
    }
    setBanner(null);
    try {
      await api.post('/users', newUser);
      setNewUser({ name: '', email: '', password: '', role: 'employee' });
      setBanner({ kind: 'success', message: 'Created employee account.' });
      await loadAll();
    } catch (err) {
      const msg = axios.isAxiosError(err)
        ? (err.response?.data as { error?: { message?: string } } | undefined)?.error?.message
        : undefined;
      setBanner({ kind: 'error', message: msg || 'Failed to create user.' });
    }
  };

  const handleToggleUserActive = async (u: UserDto) => {
    try {
      await api.patch(`/users/${u.id}/status`, { isActive: !u.isActive });
      setBanner({
        kind: 'success',
        message: `${u.name} is now ${!u.isActive ? 'active' : 'disabled'}.`,
      });
      await loadAll();
    } catch (err) {
      const msg = axios.isAxiosError(err)
        ? (err.response?.data as { error?: { message?: string } } | undefined)?.error?.message
        : undefined;
      setBanner({ kind: 'error', message: msg || 'Failed to update user status.' });
    }
  };

  const handleChangeUserRole = async (u: UserDto, role: 'admin' | 'employee') => {
    try {
      await api.patch(`/users/${u.id}/role`, { role });
      await loadAll();
    } catch (err) {
      const msg = axios.isAxiosError(err)
        ? (err.response?.data as { error?: { message?: string } } | undefined)?.error?.message
        : undefined;
      setBanner({ kind: 'error', message: msg || 'Failed to update user role.' });
    }
  };

  return (
    <div className="space-y-4 max-w-5xl">
      <div>
        <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
          <Settings className="w-5 h-5 text-[#17365D]" />
          <span>Administrator Console</span>
        </h1>
        <p className="text-xs text-slate-600 mt-0.5">
          Manage company settings, read-only brand tokens, persistent cloud assets, senders, and
          employee access.
        </p>
      </div>

      {/* Tabs */}
      <div className="flex flex-wrap gap-2">
        {(
          [
            ['company', 'Company & Smart Fit'],
            ['assets', 'Brand Assets'],
            ['senders', 'Sender Profiles'],
            ['users', 'Users & Access'],
            ['audit', 'Audit Logs'],
          ] as Array<[SettingsTab, string]>
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={`px-4 min-h-[42px] rounded-lg border text-sm font-semibold cursor-pointer ${
              tab === key
                ? 'bg-[#17365D] text-white border-[#17365D]'
                : 'bg-white text-slate-700 border-slate-300'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {banner ? (
        <div
          className={`rounded-lg border px-3.5 py-2.5 text-sm ${
            banner.kind === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-red-50 border-red-200 text-red-700'
          }`}
        >
          {banner.message}
        </div>
      ) : null}

      {/* Tab 1: Company & Smart Fit + Read-only Brand Tokens */}
      {tab === 'company' && settings ? (
        <div className="space-y-4">
          <section className="bg-white rounded-xl border border-slate-200 p-4 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-900">
                Operational &amp; Smart Fit Thresholds (v{settings.version})
              </h2>
              <button
                type="button"
                disabled={savingSettings}
                onClick={() => void handleSaveSettings()}
                className="inline-flex items-center gap-1.5 px-4 min-h-[40px] rounded-lg bg-[#17365D] text-white text-xs font-semibold cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                <span>{savingSettings ? 'Saving...' : 'Save Settings'}</span>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Company Name
                </label>
                <input
                  type="text"
                  value={settings.companyName}
                  onChange={(e) => setSettings({ ...settings, companyName: e.target.value })}
                  className="w-full min-h-[42px] px-3 py-1.5 rounded-lg border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Default VAT (%)
                </label>
                <input
                  type="number"
                  value={settings.defaultVatRate}
                  onChange={(e) =>
                    setSettings({ ...settings, defaultVatRate: Number(e.target.value) })
                  }
                  className="w-full min-h-[42px] px-3 py-1.5 rounded-lg border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Employee Visibility Scope
                </label>
                <select
                  value={settings.employeeVisibilityScope}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      employeeVisibilityScope: e.target.value as 'all' | 'own',
                    })
                  }
                  className="w-full min-h-[42px] px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-sm"
                >
                  <option value="all">All company quotations</option>
                  <option value="own">Own quotations only</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Calibri Min Font Floor (pt)
                </label>
                <input
                  type="number"
                  step="0.25"
                  value={settings.smartFitFloors.calibriBodyMinPt}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      smartFitFloors: {
                        ...settings.smartFitFloors,
                        calibriBodyMinPt: Number(e.target.value),
                      },
                    })
                  }
                  className="w-full min-h-[42px] px-3 py-1.5 rounded-lg border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Arial Bold Min Font Floor (pt)
                </label>
                <input
                  type="number"
                  step="0.25"
                  value={settings.smartFitFloors.arialStrongMinPt}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      smartFitFloors: {
                        ...settings.smartFitFloors,
                        arialStrongMinPt: Number(e.target.value),
                      },
                    })
                  }
                  className="w-full min-h-[42px] px-3 py-1.5 rounded-lg border border-slate-300 text-sm"
                />
              </div>
              <label className="flex items-center gap-2 min-h-[42px] pt-5 text-xs font-semibold text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={settings.lockQuotationOnPdfGeneration}
                  onChange={(e) =>
                    setSettings({ ...settings, lockQuotationOnPdfGeneration: e.target.checked })
                  }
                  className="w-4 h-4 accent-[#17365D]"
                />
                <span>Lock quotation on PDF generation</span>
              </label>
            </div>
          </section>

          {/* Read-Only Brand Tokens Card */}
          <section className="bg-slate-50 rounded-xl border border-slate-200 p-4 space-y-3">
            <div className="flex items-center gap-2">
              <Lock className="w-4 h-4 text-slate-600" />
              <h2 className="text-sm font-bold text-slate-900">
                Read-Only Brand Colours &amp; Typography Tokens (v{BRAND_TOKEN_VERSION})
              </h2>
            </div>
            <p className="text-xs text-slate-600">
              Brand palette and typography tokens are read-only here; changing them requires a{' '}
              <code>templateVersion</code> bump so historical quotations keep rendering identically.
            </p>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
              {[
                ['Navy Header', BRAND_COLORS.navy, 'text-white'],
                ['Label Fill', BRAND_COLORS.label, 'text-black'],
                ['Value / Page', BRAND_COLORS.white, 'text-black'],
                ['Text / Borders', BRAND_COLORS.black, 'text-white'],
              ].map(([name, hex, textCls]) => (
                <div
                  key={name}
                  className={`p-2.5 rounded-lg border border-slate-300 font-semibold ${textCls}`}
                  style={{ backgroundColor: hex }}
                >
                  <div>{name}</div>
                  <div className="font-mono">{hex}</div>
                </div>
              ))}
            </div>
            <div className="text-xs text-slate-700 space-y-1">
              <div>
                <strong>--font-body:</strong> <code>{BRAND_FONTS.body}</code>
              </div>
              <div>
                <strong>--font-strong:</strong> <code>{BRAND_FONTS.strong}</code>
              </div>
            </div>
          </section>
        </div>
      ) : null}

      {/* Tab 2: Persistent Brand Assets */}
      {tab === 'assets' ? (
        <section className="bg-white rounded-xl border border-slate-200 p-4 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <div>
              <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                <ImageIcon className="w-4 h-4 text-[#17365D]" />
                <span>Persistent Brand Assets (GridFS / Object Storage)</span>
              </h2>
              <p className="text-xs text-slate-500">
                Stored privately in persistent cloud storage with SHA-256 checksums and version
                pinning.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <select
                value={uploadType}
                onChange={(e) => setUploadType(e.target.value as AssetDto['assetType'])}
                className="min-h-[40px] px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-semibold"
              >
                <option value="letterhead">Letterhead</option>
                <option value="seal">Company Seal (PNG/JPG)</option>
                <option value="logo">Logo</option>
                <option value="watermark">Watermark</option>
                <option value="footer">Footer</option>
              </select>

              <label className="inline-flex items-center gap-1.5 px-4 min-h-[40px] rounded-lg bg-[#17365D] text-white text-xs font-semibold cursor-pointer">
                <Upload className="w-3.5 h-3.5" />
                <span>{uploadingAsset ? 'Uploading...' : 'Upload New Version'}</span>
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/svg+xml"
                  className="hidden"
                  onChange={(e) => void handleAssetFileChange(e.target.files?.[0])}
                />
              </label>
            </div>
          </div>

          <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
            {assets.length === 0 ? (
              <p className="p-4 text-xs text-slate-500">
                No uploaded assets in database yet (run seed or upload above).
              </p>
            ) : (
              assets.map((a) => (
                <div
                  key={a.id}
                  className="p-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-bold uppercase text-[#17365D]">{a.assetType}</span>
                      <span className="px-2 py-0.5 rounded bg-slate-100 font-semibold">
                        v{a.version}
                      </span>
                      {a.isActive ? (
                        <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700 font-semibold">
                          Active
                        </span>
                      ) : null}
                    </div>
                    <p className="text-slate-700 mt-0.5">{a.filename}</p>
                    <p className="text-slate-500 font-mono">
                      {a.storageProvider} · {a.widthPx ?? '?'}×{a.heightPx ?? '?'} (ratio{' '}
                      {a.aspectRatio ?? '?'}) · sha256:{a.checksumSha256.slice(0, 12)}…
                    </p>
                  </div>
                </div>
              ))
            )}
          </div>
        </section>
      ) : null}

      {/* Tab 3: Sender Profiles */}
      {tab === 'senders' ? (
        <section className="bg-white rounded-xl border border-slate-200 p-4 space-y-4">
          <h2 className="text-sm font-bold text-slate-900">Signatory Sender Profiles</h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <input
              type="text"
              placeholder="Full Name"
              value={newSender.name}
              onChange={(e) => setNewSender({ ...newSender, name: e.target.value })}
              className="min-h-[42px] px-3 py-1.5 rounded-lg border border-slate-300 text-sm"
            />
            <input
              type="tel"
              placeholder="+971 5X XXX XXXX"
              value={newSender.mobile}
              onChange={(e) => setNewSender({ ...newSender, mobile: e.target.value })}
              className="min-h-[42px] px-3 py-1.5 rounded-lg border border-slate-300 text-sm"
            />
            <button
              type="button"
              onClick={() => void handleCreateSender()}
              className="inline-flex items-center justify-center gap-1.5 px-4 min-h-[42px] rounded-lg bg-[#17365D] text-white text-sm font-semibold cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>Add Signatory</span>
            </button>
          </div>

          <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
            {senders.map((s) => (
              <div key={s.id} className="p-3 flex items-center justify-between gap-3 text-sm">
                <div>
                  <p className="font-bold text-slate-900">{s.name}</p>
                  <p className="text-xs text-slate-600">{s.mobile}</p>
                </div>
                <button
                  type="button"
                  onClick={() => void handleToggleSender(s)}
                  className={`px-3 min-h-[36px] rounded-lg border text-xs font-semibold cursor-pointer ${
                    s.isActive
                      ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                      : 'border-slate-200 bg-slate-100 text-slate-500'
                  }`}
                >
                  {s.isActive ? 'Active' : 'Inactive'}
                </button>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      {/* Tab 4: Users & Offboarding */}
      {tab === 'users' ? (
        <section className="bg-white rounded-xl border border-slate-200 p-4 space-y-4">
          <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <Users className="w-4 h-4 text-[#17365D]" />
            <span>Employee Accounts &amp; Offboarding</span>
          </h2>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
            <input
              type="text"
              placeholder="Name"
              value={newUser.name}
              onChange={(e) => setNewUser({ ...newUser, name: e.target.value })}
              className="min-h-[42px] px-3 py-1.5 rounded-lg border border-slate-300 text-sm"
            />
            <input
              type="email"
              placeholder="Work email"
              value={newUser.email}
              onChange={(e) => setNewUser({ ...newUser, email: e.target.value })}
              className="min-h-[42px] px-3 py-1.5 rounded-lg border border-slate-300 text-sm"
            />
            <input
              type="password"
              placeholder="Password (8+ chars)"
              value={newUser.password}
              onChange={(e) => setNewUser({ ...newUser, password: e.target.value })}
              className="min-h-[42px] px-3 py-1.5 rounded-lg border border-slate-300 text-sm"
            />
            <div className="flex gap-2">
              <select
                value={newUser.role}
                onChange={(e) =>
                  setNewUser({ ...newUser, role: e.target.value as 'admin' | 'employee' })
                }
                className="min-h-[42px] px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs"
              >
                <option value="employee">Employee</option>
                <option value="admin">Admin</option>
              </select>
              <button
                type="button"
                onClick={() => void handleCreateUser()}
                className="flex-1 inline-flex items-center justify-center gap-1 px-3 min-h-[42px] rounded-lg bg-[#17365D] text-white text-xs font-semibold cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Create</span>
              </button>
            </div>
          </div>

          <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg">
            {users.map((u) => (
              <div
                key={u.id}
                className="p-3 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-sm"
              >
                <div>
                  <p className="font-bold text-slate-900">{u.name}</p>
                  <p className="text-xs text-slate-500">{u.email}</p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    value={u.role}
                    onChange={(e) =>
                      void handleChangeUserRole(u, e.target.value as 'admin' | 'employee')
                    }
                    className="min-h-[36px] px-2.5 py-1 rounded-lg border border-slate-300 bg-white text-xs font-semibold"
                  >
                    <option value="employee">Employee</option>
                    <option value="admin">Administrator</option>
                  </select>
                  <button
                    type="button"
                    onClick={() => void handleToggleUserActive(u)}
                    className={`inline-flex items-center gap-1 px-3 min-h-[36px] rounded-lg border text-xs font-semibold cursor-pointer ${
                      u.isActive
                        ? 'border-red-200 text-red-700 hover:bg-red-50'
                        : 'border-emerald-200 text-emerald-700 hover:bg-emerald-50'
                    }`}
                  >
                    {u.isActive ? (
                      <>
                        <UserX className="w-3.5 h-3.5" />
                        <span>Disable</span>
                      </>
                    ) : (
                      <>
                        <UserCheck className="w-3.5 h-3.5" />
                        <span>Re-enable</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            ))}
          </div>
          <p className="text-[11px] text-slate-500 flex items-center gap-1.5">
            <ShieldCheck className="w-3.5 h-3.5 text-[#17365D]" />
            Disabling a user immediately revokes their active session on the next API request.
          </p>
        </section>
      ) : null}

      {/* Tab 5: Audit Logs */}
      {tab === 'audit' ? (
        <section className="bg-white rounded-xl border border-slate-200 p-4 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <FileText className="w-4 h-4 text-[#17365D]" />
              <span>Security &amp; Activity Audit Trail</span>
            </h2>
            <div className="flex gap-2">
              <input
                type="search"
                placeholder="Filter action (e.g. pdf, override)..."
                value={auditFilter}
                onChange={(e) => setAuditFilter(e.target.value)}
                className="min-h-[38px] px-3 py-1 rounded-lg border border-slate-300 text-xs"
              />
              <button
                type="button"
                onClick={() => void loadAll()}
                className="px-3 min-h-[38px] rounded-lg border border-slate-300 text-xs font-semibold cursor-pointer"
              >
                Refresh
              </button>
            </div>
          </div>

          <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg max-h-[480px] overflow-y-auto">
            {auditLogs.length === 0 ? (
              <p className="p-4 text-xs text-slate-500">No audit events recorded yet.</p>
            ) : (
              auditLogs.map((log) => (
                <div key={log.id} className="p-3 text-xs space-y-0.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold text-[#17365D]">{log.action}</span>
                    <span className="text-slate-400">
                      {new Date(log.createdAt).toLocaleString()}
                    </span>
                  </div>
                  <p className="text-slate-700">
                    Actor: {log.actorEmail || 'system'} · Entity: {log.entityType}{' '}
                    {log.entityId ? `(${log.entityId})` : ''}
                  </p>
                </div>
              ))
            )}
          </div>
        </section>
      ) : null}
    </div>
  );
}
