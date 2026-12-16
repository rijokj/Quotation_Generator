import { useEffect, useState } from 'react';
import axios from 'axios';
import { Eye, EyeOff, LayoutTemplate, Plus, Save, Trash2 } from 'lucide-react';
import { BRAND_COLORS } from '@phoenix/document-template/tokens';
import { api } from '../services/api';

interface TemplateRow {
  label: string;
  value: string;
  order: number;
  isVisible: boolean;
}

interface QuotationTemplateDto {
  id: string;
  _id?: string;
  type: 'rental' | 'sale';
  name: string;
  version: number;
  brandTokenVersion: number;
  defaultTitleBannerPrefix?: string;
  defaultSubjectPrefix?: string;
  table2Title?: string;
  table2Headers: [string, string];
  defaultFeatures: TemplateRow[];
  defaultParagraphs: {
    utilities?: string;
    availabilityLine?: string;
    closing?: string;
    amenitiesTitle?: string;
    amenitySubsections?: Array<{ heading: string; items: string[] }>;
  };
  defaultLayout: {
    smartFit: boolean;
    layoutMode: 'standard' | 'compact';
    fontScale: number;
  };
}

export function TemplatesPage() {
  const [templates, setTemplates] = useState<QuotationTemplateDto[]>([]);
  const [selectedId, setSelectedId] = useState<string>('');
  const [draft, setDraft] = useState<QuotationTemplateDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [banner, setBanner] = useState<{ kind: 'success' | 'error'; message: string } | null>(null);

  useEffect(() => {
    api
      .get<{ templates: QuotationTemplateDto[] }>('/templates')
      .then((res) => {
        const list = res.data.templates ?? [];
        setTemplates(list);
        if (list.length > 0) {
          const first = list[0];
          const firstId = first.id ?? first._id ?? '';
          setSelectedId(firstId);
          setDraft(structuredClone(first));
        }
      })
      .catch(() => setBanner({ kind: 'error', message: 'Failed to load templates.' }))
      .finally(() => setLoading(false));
  }, []);

  const handleSelect = (tpl: QuotationTemplateDto) => {
    const id = tpl.id ?? tpl._id ?? '';
    setSelectedId(id);
    setDraft(structuredClone(tpl));
    setBanner(null);
  };

  const handlePublish = async () => {
    if (!draft || !selectedId) return;
    setSaving(true);
    setBanner(null);
    try {
      const res = await api.put<{ template: QuotationTemplateDto }>(`/templates/${selectedId}`, {
        name: draft.name,
        defaultTitleBannerPrefix: draft.defaultTitleBannerPrefix ?? '',
        defaultSubjectPrefix: draft.defaultSubjectPrefix ?? '',
        table2Title: draft.table2Title ?? '',
        table2Headers: draft.table2Headers,
        defaultFeatures: draft.defaultFeatures.map((r, idx) => ({
          ...r,
          order: idx + 1,
        })),
        defaultParagraphs: draft.defaultParagraphs,
        defaultLayout: draft.defaultLayout,
      });
      const updated = res.data.template;
      setTemplates((prev) =>
        prev.map((t) => ((t.id ?? t._id) === selectedId ? updated : t)),
      );
      setDraft(structuredClone(updated));
      setBanner({
        kind: 'success',
        message: `Published ${updated.name} (Template v${updated.version}). Historical quotations retain prior versions.`,
      });
    } catch (err) {
      const msg = axios.isAxiosError(err)
        ? (err.response?.data as { error?: { message?: string } } | undefined)?.error?.message
        : undefined;
      setBanner({ kind: 'error', message: msg || 'Failed to publish template.' });
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return <div className="p-6 text-sm text-slate-500">Loading templates...</div>;
  }

  return (
    <div className="space-y-4 max-w-4xl">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 flex items-center gap-2">
            <LayoutTemplate className="w-5 h-5 text-[#17365D]" />
            <span>Quotation Templates</span>
          </h1>
          <p className="text-xs text-slate-600 mt-0.5">
            Publishing changes increments <code>templateVersion</code> so historical quotations keep
            their original layout and defaults.
          </p>
        </div>

        {draft ? (
          <button
            type="button"
            disabled={saving}
            onClick={() => void handlePublish()}
            className="inline-flex items-center justify-center gap-2 px-4 min-h-[44px] rounded-lg text-sm font-semibold text-white cursor-pointer disabled:opacity-60"
            style={{ backgroundColor: BRAND_COLORS.navy }}
          >
            <Save className="w-4 h-4" />
            <span>{saving ? 'Publishing...' : `Publish Version ${draft.version + 1}`}</span>
          </button>
        ) : null}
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

      <div className="flex flex-wrap gap-2">
        {templates.map((tpl) => {
          const id = tpl.id ?? tpl._id ?? '';
          const active = id === selectedId;
          return (
            <button
              key={id}
              type="button"
              onClick={() => handleSelect(tpl)}
              className={`px-4 min-h-[42px] rounded-lg border text-sm font-semibold cursor-pointer ${
                active
                  ? 'bg-[#17365D] text-white border-[#17365D]'
                  : 'bg-white text-slate-700 border-slate-300'
              }`}
            >
              {tpl.type.toUpperCase()} — v{tpl.version}
            </button>
          );
        })}
      </div>

      {draft ? (
        <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Template Name
              </label>
              <input
                type="text"
                value={draft.name}
                onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                className="w-full min-h-[42px] px-3 py-1.5 rounded-lg border border-slate-300 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Default Layout Mode
              </label>
              <select
                value={draft.defaultLayout?.layoutMode ?? 'standard'}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    defaultLayout: {
                      ...draft.defaultLayout,
                      layoutMode: e.target.value as 'standard' | 'compact',
                    },
                  })
                }
                className="w-full min-h-[42px] px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-sm"
              >
                <option value="standard">Standard</option>
                <option value="compact">Compact</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Table 2 Heading
              </label>
              <input
                type="text"
                value={draft.table2Title ?? ''}
                onChange={(e) => setDraft({ ...draft, table2Title: e.target.value })}
                className="w-full min-h-[42px] px-3 py-1.5 rounded-lg border border-slate-300 text-sm"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Column 1 Header
                </label>
                <input
                  type="text"
                  value={draft.table2Headers[0]}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      table2Headers: [e.target.value, draft.table2Headers[1]],
                    })
                  }
                  className="w-full min-h-[42px] px-3 py-1.5 rounded-lg border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Column 2 Header
                </label>
                <input
                  type="text"
                  value={draft.table2Headers[1]}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      table2Headers: [draft.table2Headers[0], e.target.value],
                    })
                  }
                  className="w-full min-h-[42px] px-3 py-1.5 rounded-lg border border-slate-300 text-sm"
                />
              </div>
            </div>
          </div>

          <div className="space-y-2 pt-2 border-t border-slate-200">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-slate-900">Starter Table 2 Rows</h2>
              <button
                type="button"
                onClick={() =>
                  setDraft({
                    ...draft,
                    defaultFeatures: [
                      ...draft.defaultFeatures,
                      {
                        label: 'New Row',
                        value: '',
                        order: draft.defaultFeatures.length + 1,
                        isVisible: true,
                      },
                    ],
                  })
                }
                className="inline-flex items-center gap-1 px-3 min-h-[36px] rounded-lg border border-[#17365D] text-[#17365D] text-xs font-semibold cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Row</span>
              </button>
            </div>

            {draft.defaultFeatures.map((row, idx) => (
              <div key={idx} className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center">
                <input
                  type="text"
                  value={row.label}
                  onChange={(e) => {
                    const next = [...draft.defaultFeatures];
                    next[idx] = { ...next[idx], label: e.target.value };
                    setDraft({ ...draft, defaultFeatures: next });
                  }}
                  className="sm:col-span-4 min-h-[40px] px-3 py-1.5 rounded-lg border border-slate-300 text-sm font-semibold"
                />
                <input
                  type="text"
                  value={row.value}
                  onChange={(e) => {
                    const next = [...draft.defaultFeatures];
                    next[idx] = { ...next[idx], value: e.target.value };
                    setDraft({ ...draft, defaultFeatures: next });
                  }}
                  className="sm:col-span-6 min-h-[40px] px-3 py-1.5 rounded-lg border border-slate-300 text-sm"
                />
                <div className="sm:col-span-2 flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => {
                      const next = [...draft.defaultFeatures];
                      next[idx] = { ...next[idx], isVisible: !next[idx].isVisible };
                      setDraft({ ...draft, defaultFeatures: next });
                    }}
                    className="min-w-[38px] min-h-[38px] flex items-center justify-center rounded-lg border border-slate-200"
                    title="Toggle default visibility"
                  >
                    {row.isVisible ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setDraft({
                        ...draft,
                        defaultFeatures: draft.defaultFeatures.filter((_, i) => i !== idx),
                      })
                    }
                    className="min-w-[38px] min-h-[38px] flex items-center justify-center rounded-lg border border-red-200 text-red-600"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>

          <div className="space-y-3 pt-2 border-t border-slate-200">
            <h2 className="text-sm font-bold text-slate-900">Starter Paragraphs</h2>
            {draft.type === 'rental' ? (
              <>
                <textarea
                  rows={2}
                  value={draft.defaultParagraphs.utilities ?? ''}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      defaultParagraphs: {
                        ...draft.defaultParagraphs,
                        utilities: e.target.value,
                      },
                    })
                  }
                  placeholder="Utilities & Services..."
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
                <input
                  type="text"
                  value={draft.defaultParagraphs.availabilityLine ?? ''}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      defaultParagraphs: {
                        ...draft.defaultParagraphs,
                        availabilityLine: e.target.value,
                      },
                    })
                  }
                  placeholder="Availability statement..."
                  className="w-full min-h-[40px] px-3 py-1.5 rounded-lg border border-slate-300 text-sm"
                />
              </>
            ) : null}
            <textarea
              rows={2}
              value={draft.defaultParagraphs.closing ?? ''}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  defaultParagraphs: {
                    ...draft.defaultParagraphs,
                    closing: e.target.value,
                  },
                })
              }
              placeholder="Closing paragraph..."
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
            />
          </div>
        </div>
      ) : null}
    </div>
  );
}
