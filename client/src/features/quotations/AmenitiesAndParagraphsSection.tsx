import { useState } from 'react';
import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  ArrowDown,
  ArrowUp,
  Copy,
  Eye,
  EyeOff,
  MapPin,
  Plus,
  SlidersHorizontal,
  Sparkles,
  Trash2,
} from 'lucide-react';
import {
  useFieldArray,
  type Control,
  type UseFormRegister,
  type UseFormSetValue,
  type UseFormWatch,
} from 'react-hook-form';
import type {
  ParagraphAlign,
  ParagraphBoxStyle,
  ParagraphLocation,
  ParagraphStyleConfig,
  ProposalType,
} from '@phoenix/document-template';
import type { QuotationFormValues } from './quotationFormSchema';
import { RichTextParagraphInput } from './RichTextParagraphInput';

interface AmenitiesAndParagraphsSectionProps {
  proposalType: ProposalType;
  control: Control<QuotationFormValues>;
  register: UseFormRegister<QuotationFormValues>;
  watch: UseFormWatch<QuotationFormValues>;
  setValue: UseFormSetValue<QuotationFormValues>;
}

const LOCATION_OPTIONS: Array<{ value: ParagraphLocation; label: string }> = [
  { value: 'after_table1', label: 'Above Table 2 (After Header)' },
  { value: 'after_table2', label: 'Below Table 2 (Main Body)' },
  { value: 'before_signature', label: 'Before Signature' },
  { value: 'after_signature', label: 'After Signature (Footer Note)' },
];

const UTILITIES_QUICK_PRESETS = [
  {
    label: 'All-Inclusive (Landlord)',
    html: '<strong>Utilities &amp; Services:</strong> DEWA (Electricity &amp; Water), Cooking Gas, General Maintenance, Cleaning &amp; AMCs — all borne by the landlord.',
  },
  {
    label: 'Tenant-Borne Utilities',
    html: '<strong>Utilities &amp; Services:</strong> DEWA (Electricity &amp; Water), Cooking Gas, Sewerage, and Chilled Water charges are to be borne directly by the tenant.',
  },
  {
    label: 'Bulleted Services List',
    html: '<strong>Utilities &amp; Services Included:</strong><ul><li><strong>DEWA</strong> (Electricity &amp; Water Supply)</li><li><strong>Cooking Gas</strong> &amp; Kitchen Fuel</li><li><strong>General Maintenance</strong>, Common Area Cleaning &amp; Annual AMCs</li></ul>',
  },
];

type BlockRef =
  | { kind: 'builtin'; key: 'utilities' | 'amenities' | 'availabilityLine' | 'closing'; order: number }
  | { kind: 'custom'; index: number; id: string; order: number };

function ParagraphStyleControlsPanel({
  styleCfg,
  defaultAlign = 'left',
  onUpdate,
  onReset,
}: {
  styleCfg: ParagraphStyleConfig | undefined;
  defaultAlign?: ParagraphAlign;
  onUpdate: (patch: Partial<ParagraphStyleConfig>) => void;
  onReset: () => void;
}) {
  const align = styleCfg?.align ?? defaultAlign;
  const fontFamily = styleCfg?.fontFamily ?? 'body';
  const fontSizePt = styleCfg?.fontSizePt;
  const lineHeight = styleCfg?.lineHeight ?? 1.32;
  const indentLeftPt = styleCfg?.indentLeftPt ?? 0;
  const marginTopPt = styleCfg?.marginTopPt;
  const marginBottomPt = styleCfg?.marginBottomPt;
  const boxStyle = styleCfg?.boxStyle ?? 'none';

  return (
    <div className="rounded-lg border border-slate-200 bg-white p-2.5 space-y-2.5 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-1.5 border-b border-slate-100">
        <span className="font-bold text-[#17365D]">Paragraph Layout &amp; Typography Controls</span>
        <button
          type="button"
          onClick={onReset}
          className="text-[11px] font-semibold text-slate-500 hover:text-slate-800 underline cursor-pointer"
        >
          Reset to Default
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
        {/* Alignment */}
        <div>
          <label className="block text-[11px] font-semibold text-slate-600 mb-1">Alignment</label>
          <div className="grid grid-cols-4 rounded-lg border border-slate-200 overflow-hidden bg-slate-50">
            {(
              [
                { value: 'left', Icon: AlignLeft, title: 'Align Left' },
                { value: 'center', Icon: AlignCenter, title: 'Align Center' },
                { value: 'right', Icon: AlignRight, title: 'Align Right' },
                { value: 'justify', Icon: AlignJustify, title: 'Justify' },
              ] as const
            ).map(({ value, Icon, title }) => (
              <button
                key={value}
                type="button"
                title={title}
                onClick={() => onUpdate({ align: value })}
                className={`h-8 flex items-center justify-center cursor-pointer ${
                  align === value
                    ? 'bg-[#17365D] text-white'
                    : 'text-slate-600 hover:bg-slate-200/70'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
              </button>
            ))}
          </div>
        </div>

        {/* Font Family */}
        <div>
          <label className="block text-[11px] font-semibold text-slate-600 mb-1">Font Style</label>
          <select
            value={fontFamily}
            onChange={(e) => onUpdate({ fontFamily: e.target.value as 'body' | 'strong' })}
            className="w-full h-8 px-2 rounded-lg border border-slate-200 bg-white text-xs"
          >
            <option value="body">Calibri (Standard)</option>
            <option value="strong">Arial Bold (Heading)</option>
          </select>
        </div>

        {/* Font Size */}
        <div>
          <label className="block text-[11px] font-semibold text-slate-600 mb-1">
            Font Size (pt)
          </label>
          <select
            value={fontSizePt ?? ''}
            onChange={(e) =>
              onUpdate({ fontSizePt: e.target.value ? Number(e.target.value) : undefined })
            }
            className="w-full h-8 px-2 rounded-lg border border-slate-200 bg-white text-xs"
          >
            <option value="">Auto (9.5 pt Smart Fit)</option>
            {[7.5, 8, 8.5, 9, 9.5, 10, 10.5, 11, 12, 13, 14].map((sz) => (
              <option key={sz} value={sz}>
                {sz} pt
              </option>
            ))}
          </select>
        </div>

        {/* Line Spacing */}
        <div>
          <label className="block text-[11px] font-semibold text-slate-600 mb-1">
            Line Spacing
          </label>
          <select
            value={String(lineHeight)}
            onChange={(e) => onUpdate({ lineHeight: Number(e.target.value) })}
            className="w-full h-8 px-2 rounded-lg border border-slate-200 bg-white text-xs"
          >
            <option value="1.15">Tight (1.15)</option>
            <option value="1.32">Normal (1.32)</option>
            <option value="1.5">Relaxed (1.50)</option>
            <option value="1.75">Double (1.75)</option>
          </select>
        </div>

        {/* Box / Callout Style */}
        <div>
          <label className="block text-[11px] font-semibold text-slate-600 mb-1">
            Box / Highlight
          </label>
          <select
            value={boxStyle}
            onChange={(e) => onUpdate({ boxStyle: e.target.value as ParagraphBoxStyle })}
            className="w-full h-8 px-2 rounded-lg border border-slate-200 bg-white text-xs"
          >
            <option value="none">Plain (No Box)</option>
            <option value="tint">Light Blue Tint</option>
            <option value="accent_left">Navy Left Accent Bar</option>
            <option value="bordered">Black Border Box</option>
          </select>
        </div>

        {/* Left Indent */}
        <div>
          <label className="block text-[11px] font-semibold text-slate-600 mb-1">
            Left Indent ({indentLeftPt} pt)
          </label>
          <input
            type="range"
            min={0}
            max={48}
            step={4}
            value={indentLeftPt}
            onChange={(e) => onUpdate({ indentLeftPt: Number(e.target.value) })}
            className="w-full accent-[#17365D] h-8 cursor-pointer"
          />
        </div>

        {/* Top Margin */}
        <div>
          <label className="block text-[11px] font-semibold text-slate-600 mb-1">
            Space Above ({marginTopPt ?? 'Auto'} {typeof marginTopPt === 'number' ? 'pt' : ''})
          </label>
          <select
            value={typeof marginTopPt === 'number' ? String(marginTopPt) : ''}
            onChange={(e) =>
              onUpdate({ marginTopPt: e.target.value !== '' ? Number(e.target.value) : undefined })
            }
            className="w-full h-8 px-2 rounded-lg border border-slate-200 bg-white text-xs"
          >
            <option value="">Auto</option>
            {[0, 2, 4, 6, 8, 12, 16, 20].map((v) => (
              <option key={v} value={v}>
                {v} pt
              </option>
            ))}
          </select>
        </div>

        {/* Bottom Margin */}
        <div>
          <label className="block text-[11px] font-semibold text-slate-600 mb-1">
            Space Below ({marginBottomPt ?? 'Auto'}{' '}
            {typeof marginBottomPt === 'number' ? 'pt' : ''})
          </label>
          <select
            value={typeof marginBottomPt === 'number' ? String(marginBottomPt) : ''}
            onChange={(e) =>
              onUpdate({
                marginBottomPt: e.target.value !== '' ? Number(e.target.value) : undefined,
              })
            }
            className="w-full h-8 px-2 rounded-lg border border-slate-200 bg-white text-xs"
          >
            <option value="">Auto</option>
            {[0, 2, 4, 6, 8, 12, 16, 20].map((v) => (
              <option key={v} value={v}>
                {v} pt
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Whole-Block Style Toggles */}
      <div className="flex flex-wrap items-center gap-2 pt-1">
        <span className="text-[11px] font-semibold text-slate-600">Whole Block:</span>
        {(
          [
            { key: 'bold', label: 'All Bold' },
            { key: 'italic', label: 'All Italic' },
            { key: 'underline', label: 'All Underline' },
          ] as const
        ).map(({ key, label }) => {
          const active = Boolean(styleCfg?.[key]);
          return (
            <button
              key={key}
              type="button"
              onClick={() => onUpdate({ [key]: !active })}
              className={`px-2.5 py-1 rounded-md border text-[11px] font-semibold cursor-pointer ${
                active
                  ? 'bg-[#17365D] text-white border-[#17365D]'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              {label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function AmenitiesAndParagraphsSection({
  proposalType,
  control,
  register,
  watch,
  setValue,
}: AmenitiesAndParagraphsSectionProps) {
  const [expandedStyleKeys, setExpandedStyleKeys] = useState<Record<string, boolean>>({});

  const toggleStylePanel = (key: string) => {
    setExpandedStyleKeys((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const { fields: subsections, append, remove } = useFieldArray({
    control,
    name: 'paragraphs.amenitySubsections',
  });

  const {
    fields: customFields,
    append: appendCustom,
    remove: removeCustom,
  } = useFieldArray({
    control,
    name: 'paragraphs.customParagraphs',
  });

  const watchedParagraphs = watch('paragraphs');
  const watchedSubsections = watchedParagraphs?.amenitySubsections ?? [];
  const watchedLocations = watchedParagraphs?.locations ?? {
    utilities: 'after_table2',
    amenities: 'after_table2',
    availabilityLine: 'after_table2',
    closing: 'after_table2',
  };
  const watchedOrders = watchedParagraphs?.orders ?? {
    utilities: 10,
    amenities: 20,
    availabilityLine: 30,
    closing: 40,
  };
  const watchedStyles = watchedParagraphs?.styles ?? {};
  const watchedCustoms = watchedParagraphs?.customParagraphs ?? [];

  const orderedBlocks: BlockRef[] = [];
  if (proposalType === 'rental') {
    orderedBlocks.push({
      kind: 'builtin',
      key: 'utilities',
      order: watchedOrders.utilities ?? 10,
    });
    orderedBlocks.push({
      kind: 'builtin',
      key: 'availabilityLine',
      order: watchedOrders.availabilityLine ?? 30,
    });
  } else {
    orderedBlocks.push({
      kind: 'builtin',
      key: 'amenities',
      order: watchedOrders.amenities ?? 20,
    });
  }
  orderedBlocks.push({
    kind: 'builtin',
    key: 'closing',
    order: watchedOrders.closing ?? 40,
  });

  customFields.forEach((f, idx) => {
    const item = watchedCustoms[idx];
    orderedBlocks.push({
      kind: 'custom',
      index: idx,
      id: item?.id || f.id,
      order: typeof item?.order === 'number' ? item.order : 50 + idx * 10,
    });
  });

  orderedBlocks.sort((a, b) => a.order - b.order);

  const setBlockOrder = (block: BlockRef, nextOrder: number) => {
    if (block.kind === 'builtin') {
      setValue(`paragraphs.orders.${block.key}`, nextOrder, { shouldDirty: true });
    } else {
      setValue(`paragraphs.customParagraphs.${block.index}.order`, nextOrder, {
        shouldDirty: true,
      });
    }
  };

  const moveBlock = (blockPos: number, direction: -1 | 1) => {
    const targetPos = blockPos + direction;
    if (targetPos < 0 || targetPos >= orderedBlocks.length) return;
    const current = orderedBlocks[blockPos];
    const adjacent = orderedBlocks[targetPos];
    const curOrd = current.order;
    const adjOrd = adjacent.order === curOrd ? curOrd + direction : adjacent.order;
    setBlockOrder(current, adjOrd);
    setBlockOrder(adjacent, curOrd);
  };

  const addCustomParagraph = () => {
    const maxOrder = orderedBlocks.reduce((acc, b) => Math.max(acc, b.order), 40);
    appendCustom({
      id: `cp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      title: '',
      content: '',
      location: 'after_table2',
      align: 'left',
      order: maxOrder + 10,
      style: {
        visible: true,
        align: 'left',
        fontFamily: 'body',
        lineHeight: 1.32,
        indentLeftPt: 0,
        boxStyle: 'none',
      },
    });
  };

  const duplicateCustomParagraph = (cpIdx: number) => {
    const source = watchedCustoms[cpIdx];
    if (!source) return;
    const maxOrder = orderedBlocks.reduce((acc, b) => Math.max(acc, b.order), 40);
    appendCustom({
      id: `cp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      title: source.title ? `${source.title} (Copy)` : '',
      content: source.content,
      location: source.location,
      align: source.align ?? 'left',
      order: maxOrder + 10,
      style: source.style ? { ...source.style } : undefined,
    });
  };

  const updateBuiltinStyle = (
    key: 'utilities' | 'amenities' | 'availabilityLine' | 'closing',
    patch: Partial<ParagraphStyleConfig>,
  ) => {
    const cur = watchedStyles[key] ?? {};
    setValue(`paragraphs.styles.${key}`, { ...cur, ...patch }, { shouldDirty: true });
  };

  const updateCustomStyle = (cpIdx: number, patch: Partial<ParagraphStyleConfig>) => {
    const cur = watchedCustoms[cpIdx]?.style ?? {};
    const next = { ...cur, ...patch };
    setValue(`paragraphs.customParagraphs.${cpIdx}.style`, next, { shouldDirty: true });
    if (patch.align) {
      setValue(`paragraphs.customParagraphs.${cpIdx}.align`, patch.align, { shouldDirty: true });
    }
  };

  const renderPositionControls = (
    blockPos: number,
    styleKey: string,
    isVisible: boolean,
    onToggleVisible: () => void,
    locationValue: ParagraphLocation,
    onLocationChange: (next: ParagraphLocation) => void,
  ) => (
    <div className="flex flex-wrap items-center gap-1.5">
      <button
        type="button"
        onClick={onToggleVisible}
        title={isVisible ? 'Hide paragraph in PDF' : 'Show paragraph in PDF'}
        aria-label={isVisible ? 'Hide paragraph' : 'Show paragraph'}
        className={`h-7 px-2 rounded-lg border flex items-center gap-1 text-xs font-semibold cursor-pointer ${
          isVisible
            ? 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
            : 'border-amber-300 bg-amber-50 text-amber-800'
        }`}
      >
        {isVisible ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
        <span className="hidden sm:inline">{isVisible ? 'Shown' : 'Hidden'}</span>
      </button>

      <button
        type="button"
        onClick={() => toggleStylePanel(styleKey)}
        title="Advanced layout, typography, spacing & box controls"
        aria-expanded={Boolean(expandedStyleKeys[styleKey])}
        className={`h-7 px-2 rounded-lg border flex items-center gap-1 text-xs font-semibold cursor-pointer ${
          expandedStyleKeys[styleKey]
            ? 'border-[#17365D] bg-[#17365D] text-white'
            : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
        }`}
      >
        <SlidersHorizontal className="w-3.5 h-3.5" />
        <span>Style</span>
      </button>

      <div className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1">
        <MapPin className="w-3.5 h-3.5 text-[#17365D] shrink-0" />
        <select
          aria-label="Paragraph location in document"
          value={locationValue}
          onChange={(e) => onLocationChange(e.target.value as ParagraphLocation)}
          className="text-xs font-medium text-slate-700 bg-transparent focus:outline-none cursor-pointer"
        >
          {LOCATION_OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>
      </div>

      <div className="inline-flex items-center rounded-lg border border-slate-200 bg-white overflow-hidden">
        <button
          type="button"
          onClick={() => moveBlock(blockPos, -1)}
          disabled={blockPos === 0}
          title="Move paragraph earlier"
          aria-label="Move paragraph up"
          className="w-7 h-7 flex items-center justify-center text-slate-600 hover:bg-slate-100 disabled:opacity-35 cursor-pointer"
        >
          <ArrowUp className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          onClick={() => moveBlock(blockPos, 1)}
          disabled={blockPos === orderedBlocks.length - 1}
          title="Move paragraph later"
          aria-label="Move paragraph down"
          className="w-7 h-7 flex items-center justify-center text-slate-600 hover:bg-slate-100 border-l border-slate-200 disabled:opacity-35 cursor-pointer"
        >
          <ArrowDown className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 border border-slate-200 px-3 py-2">
        <p className="text-xs text-slate-600">
          Format with <strong>B / I / U / Lists / Colors</strong>, click <strong>Style</strong> for
          font size, alignment, indent, spacing &amp; callout boxes, or change <strong>Location</strong>.
        </p>
        <button
          type="button"
          onClick={addCustomParagraph}
          className="inline-flex items-center gap-1.5 px-3 min-h-[36px] rounded-lg bg-[#17365D] text-white text-xs font-semibold hover:opacity-95 cursor-pointer"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Add Paragraph</span>
        </button>
      </div>

      {orderedBlocks.map((block, blockPos) => {
        if (block.kind === 'builtin' && block.key === 'utilities') {
          const st = watchedStyles.utilities;
          const isVisible = st?.visible !== false;
          return (
            <div
              key="builtin-utilities"
              className={`rounded-xl border p-3 space-y-2.5 ${
                isVisible ? 'border-slate-200 bg-slate-50/70' : 'border-amber-200 bg-amber-50/40 opacity-80'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="text-xs font-bold text-slate-800">
                  Paragraph 1 — Utilities &amp; Services
                </label>
                {renderPositionControls(
                  blockPos,
                  'utilities',
                  isVisible,
                  () => updateBuiltinStyle('utilities', { visible: !isVisible }),
                  watchedLocations.utilities ?? 'after_table2',
                  (loc) => setValue('paragraphs.locations.utilities', loc, { shouldDirty: true }),
                )}
              </div>

              {/* Quick Utilities & Services Presets */}
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-500">
                  <Sparkles className="w-3 h-3 text-[#17365D]" />
                  Presets:
                </span>
                {UTILITIES_QUICK_PRESETS.map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() =>
                      setValue('paragraphs.utilities', preset.html, { shouldDirty: true })
                    }
                    className="px-2 py-0.5 rounded-full border border-slate-300 bg-white hover:bg-slate-100 text-[11px] font-medium text-slate-700 cursor-pointer"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>

              {expandedStyleKeys['utilities'] ? (
                <ParagraphStyleControlsPanel
                  styleCfg={st}
                  defaultAlign="left"
                  onUpdate={(patch) => updateBuiltinStyle('utilities', patch)}
                  onReset={() => setValue('paragraphs.styles.utilities', undefined, { shouldDirty: true })}
                />
              ) : null}

              <RichTextParagraphInput
                ariaLabel="Utilities & Services paragraph"
                value={watchedParagraphs?.utilities ?? ''}
                onChange={(next) => setValue('paragraphs.utilities', next, { shouldDirty: true })}
                placeholder="Utilities & Services details..."
              />
            </div>
          );
        }

        if (block.kind === 'builtin' && block.key === 'availabilityLine') {
          const st = watchedStyles.availabilityLine;
          const isVisible = st?.visible !== false;
          return (
            <div
              key="builtin-availability"
              className={`rounded-xl border p-3 space-y-2.5 ${
                isVisible ? 'border-slate-200 bg-slate-50/70' : 'border-amber-200 bg-amber-50/40 opacity-80'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="text-xs font-bold text-slate-800">
                  Availability Statement (Centered Bold)
                </label>
                {renderPositionControls(
                  blockPos,
                  'availabilityLine',
                  isVisible,
                  () => updateBuiltinStyle('availabilityLine', { visible: !isVisible }),
                  watchedLocations.availabilityLine ?? 'after_table2',
                  (loc) =>
                    setValue('paragraphs.locations.availabilityLine', loc, { shouldDirty: true }),
                )}
              </div>

              {expandedStyleKeys['availabilityLine'] ? (
                <ParagraphStyleControlsPanel
                  styleCfg={st}
                  defaultAlign="center"
                  onUpdate={(patch) => updateBuiltinStyle('availabilityLine', patch)}
                  onReset={() =>
                    setValue('paragraphs.styles.availabilityLine', undefined, { shouldDirty: true })
                  }
                />
              ) : null}

              <RichTextParagraphInput
                ariaLabel="Availability statement"
                value={watchedParagraphs?.availabilityLine ?? ''}
                minHeightPx={56}
                onChange={(next) =>
                  setValue('paragraphs.availabilityLine', next, { shouldDirty: true })
                }
                placeholder="Availability statement..."
              />
            </div>
          );
        }

        if (block.kind === 'builtin' && block.key === 'amenities') {
          const st = watchedStyles.amenities;
          const isVisible = st?.visible !== false;
          return (
            <div
              key="builtin-amenities"
              className={`rounded-xl border p-3 space-y-3 ${
                isVisible ? 'border-slate-200 bg-slate-50/70' : 'border-amber-200 bg-amber-50/40 opacity-80'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="text-xs font-bold text-slate-800">
                  Layout &amp; Amenities Section
                </label>
                {renderPositionControls(
                  blockPos,
                  'amenities',
                  isVisible,
                  () => updateBuiltinStyle('amenities', { visible: !isVisible }),
                  watchedLocations.amenities ?? 'after_table2',
                  (loc) => setValue('paragraphs.locations.amenities', loc, { shouldDirty: true }),
                )}
              </div>

              {expandedStyleKeys['amenities'] ? (
                <ParagraphStyleControlsPanel
                  styleCfg={st}
                  defaultAlign="left"
                  onUpdate={(patch) => updateBuiltinStyle('amenities', patch)}
                  onReset={() =>
                    setValue('paragraphs.styles.amenities', undefined, { shouldDirty: true })
                  }
                />
              ) : null}

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Amenities Section Title
                </label>
                <input
                  type="text"
                  placeholder="Layout & Amenities"
                  {...register('paragraphs.amenitiesTitle')}
                  className="w-full min-h-[42px] px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm"
                />
              </div>

              {subsections.map((sub, subIdx) => {
                const items = watchedSubsections?.[subIdx]?.items ?? [];
                return (
                  <div
                    key={sub.id}
                    className="rounded-xl border border-slate-200 bg-white p-3 space-y-2.5"
                  >
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        placeholder="Subsection heading (e.g. Ground Floor Facilities:)"
                        {...register(`paragraphs.amenitySubsections.${subIdx}.heading`)}
                        className="flex-1 min-h-[40px] px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-sm font-semibold"
                      />
                      <button
                        type="button"
                        onClick={() => remove(subIdx)}
                        aria-label="Remove subsection"
                        className="min-w-[40px] min-h-[40px] flex items-center justify-center rounded-lg border border-red-200 bg-white text-red-600 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>

                    <div className="space-y-2 pl-2">
                      {items.map((_, itemIdx) => (
                        <div key={itemIdx} className="flex items-center gap-2">
                          <input
                            type="text"
                            placeholder="Bullet item"
                            {...register(
                              `paragraphs.amenitySubsections.${subIdx}.items.${itemIdx}`,
                            )}
                            className="flex-1 min-h-[38px] px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-sm"
                          />
                          <button
                            type="button"
                            onClick={() => {
                              const next = items.filter((__, i) => i !== itemIdx);
                              setValue(`paragraphs.amenitySubsections.${subIdx}.items`, next, {
                                shouldDirty: true,
                              });
                            }}
                            aria-label="Remove bullet"
                            className="min-w-[38px] min-h-[38px] flex items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 cursor-pointer"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                      <button
                        type="button"
                        onClick={() => {
                          setValue(
                            `paragraphs.amenitySubsections.${subIdx}.items`,
                            [...items, ''],
                            { shouldDirty: true },
                          );
                        }}
                        className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#17365D] py-1 cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Add Bullet Item</span>
                      </button>
                    </div>
                  </div>
                );
              })}

              <button
                type="button"
                onClick={() => append({ heading: '', items: [''] })}
                className="inline-flex items-center gap-2 px-3.5 min-h-[40px] rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-800 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Add Amenities Subsection</span>
              </button>
            </div>
          );
        }

        if (block.kind === 'builtin' && block.key === 'closing') {
          const st = watchedStyles.closing;
          const isVisible = st?.visible !== false;
          return (
            <div
              key="builtin-closing"
              className={`rounded-xl border p-3 space-y-2.5 ${
                isVisible ? 'border-slate-200 bg-slate-50/70' : 'border-amber-200 bg-amber-50/40 opacity-80'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="text-xs font-bold text-slate-800">
                  Paragraph 2 — Overview &amp; Closing / Site Inspection
                </label>
                {renderPositionControls(
                  blockPos,
                  'closing',
                  isVisible,
                  () => updateBuiltinStyle('closing', { visible: !isVisible }),
                  watchedLocations.closing ?? 'after_table2',
                  (loc) => setValue('paragraphs.locations.closing', loc, { shouldDirty: true }),
                )}
              </div>

              {expandedStyleKeys['closing'] ? (
                <ParagraphStyleControlsPanel
                  styleCfg={st}
                  defaultAlign="left"
                  onUpdate={(patch) => updateBuiltinStyle('closing', patch)}
                  onReset={() => setValue('paragraphs.styles.closing', undefined, { shouldDirty: true })}
                />
              ) : null}

              <RichTextParagraphInput
                ariaLabel="Closing paragraph"
                value={watchedParagraphs?.closing ?? ''}
                onChange={(next) => setValue('paragraphs.closing', next, { shouldDirty: true })}
                placeholder="Closing paragraph..."
              />
            </div>
          );
        }

        if (block.kind === 'custom') {
          const cpIdx = block.index;
          const cpVal = watchedCustoms[cpIdx];
          const st = cpVal?.style;
          const isVisible = st?.visible !== false;
          const styleKey = `custom-${block.id}`;
          return (
            <div
              key={block.id}
              className={`rounded-xl border p-3 space-y-2.5 ${
                isVisible
                  ? 'border-[#17365D]/30 bg-blue-50/30'
                  : 'border-amber-200 bg-amber-50/40 opacity-80'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-bold text-[#17365D]">
                  Custom Paragraph #{cpIdx + 1}
                </span>

                <div className="flex flex-wrap items-center gap-1.5">
                  {renderPositionControls(
                    blockPos,
                    styleKey,
                    isVisible,
                    () => updateCustomStyle(cpIdx, { visible: !isVisible }),
                    cpVal?.location ?? 'after_table2',
                    (loc) =>
                      setValue(`paragraphs.customParagraphs.${cpIdx}.location`, loc, {
                        shouldDirty: true,
                      }),
                  )}

                  <button
                    type="button"
                    onClick={() => duplicateCustomParagraph(cpIdx)}
                    aria-label="Duplicate custom paragraph"
                    title="Duplicate custom paragraph"
                    className="w-7 h-7 flex items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 hover:bg-slate-50 cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5" />
                  </button>

                  <button
                    type="button"
                    onClick={() => removeCustom(cpIdx)}
                    aria-label="Delete custom paragraph"
                    title="Delete custom paragraph"
                    className="w-7 h-7 flex items-center justify-center rounded-lg border border-red-200 bg-white text-red-600 hover:bg-red-50 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {expandedStyleKeys[styleKey] ? (
                <ParagraphStyleControlsPanel
                  styleCfg={st ?? { align: cpVal?.align ?? 'left' }}
                  defaultAlign={cpVal?.align ?? 'left'}
                  onUpdate={(patch) => updateCustomStyle(cpIdx, patch)}
                  onReset={() => {
                    setValue(`paragraphs.customParagraphs.${cpIdx}.style`, undefined, {
                      shouldDirty: true,
                    });
                    setValue(`paragraphs.customParagraphs.${cpIdx}.align`, 'left', {
                      shouldDirty: true,
                    });
                  }}
                />
              ) : null}

              <input
                type="text"
                placeholder="Optional paragraph heading (e.g. Terms & Conditions)"
                {...register(`paragraphs.customParagraphs.${cpIdx}.title`)}
                className="w-full min-h-[38px] px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-sm font-semibold"
              />

              <RichTextParagraphInput
                ariaLabel={`Custom paragraph ${cpIdx + 1}`}
                value={cpVal?.content ?? ''}
                onChange={(next) =>
                  setValue(`paragraphs.customParagraphs.${cpIdx}.content`, next, {
                    shouldDirty: true,
                  })
                }
                placeholder="Write custom paragraph text..."
              />
            </div>
          );
        }

        return null;
      })}

      <button
        type="button"
        onClick={addCustomParagraph}
        className="w-full min-h-[44px] rounded-xl border border-dashed border-[#17365D]/40 bg-slate-50/60 hover:bg-slate-100 text-xs font-bold text-[#17365D] flex items-center justify-center gap-2 cursor-pointer"
      >
        <Plus className="w-4 h-4" />
        <span>Add Another Paragraph</span>
      </button>
    </div>
  );
}
