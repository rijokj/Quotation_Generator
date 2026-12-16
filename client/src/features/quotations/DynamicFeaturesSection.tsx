import { useState } from 'react';
import { ArrowDown, ArrowUp, Eye, EyeOff, GripVertical, Plus, Trash2 } from 'lucide-react';
import {
  useFieldArray,
  type Control,
  type FieldErrors,
  type UseFormRegister,
  type UseFormWatch,
} from 'react-hook-form';
import type { QuotationFormValues } from './quotationFormSchema';

interface DynamicFeaturesSectionProps {
  control: Control<QuotationFormValues>;
  register: UseFormRegister<QuotationFormValues>;
  watch: UseFormWatch<QuotationFormValues>;
  errors: FieldErrors<QuotationFormValues>;
  setValue: (
    name: `features.${number}.isVisible`,
    value: boolean,
    options?: { shouldDirty?: boolean },
  ) => void;
}

export function DynamicFeaturesSection({
  control,
  register,
  watch,
  errors,
  setValue,
}: DynamicFeaturesSectionProps) {
  const { fields, append, remove, move } = useFieldArray({
    control,
    name: 'features',
  });

  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const watchedFeatures = watch('features');

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            Table 2 Heading (Optional)
          </label>
          <input
            type="text"
            placeholder="e.g. Property Overview & Specifications"
            {...register('table2Title')}
            className="w-full min-h-[44px] px-3 py-2 rounded-lg border border-slate-300 text-sm"
          />
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            Column 1 Header
          </label>
          <input
            type="text"
            {...register('table2HeaderCol1')}
            className="w-full min-h-[44px] px-3 py-2 rounded-lg border border-slate-300 text-sm"
          />
        </div>
        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1">
            Column 2 Header
          </label>
          <input
            type="text"
            {...register('table2HeaderCol2')}
            className="w-full min-h-[44px] px-3 py-2 rounded-lg border border-slate-300 text-sm"
          />
        </div>
      </div>

      <p className="text-xs text-slate-500 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
        Add unlimited rows, reorder, edit labels/values, or hide optional rows. Commercial figures
        can be typed directly here; automated calculation bindings arrive in Phase 6.
      </p>

      {errors.features?.message ? (
        <p className="text-xs text-red-600">{errors.features.message}</p>
      ) : null}

      <div className="space-y-2.5">
        {fields.map((field, index) => {
          const isVisible = watchedFeatures?.[index]?.isVisible ?? field.isVisible;
          const rowError = errors.features?.[index];

          return (
            <div
              key={field.id}
              draggable
              onDragStart={() => setDragIndex(index)}
              onDragOver={(e) => e.preventDefault()}
              onDrop={() => {
                if (dragIndex !== null && dragIndex !== index) {
                  move(dragIndex, index);
                }
                setDragIndex(null);
              }}
              className={`rounded-xl border p-3 transition-colors ${
                isVisible
                  ? 'bg-white border-slate-200'
                  : 'bg-slate-50 border-dashed border-slate-300 opacity-75'
              }`}
            >
              <div className="flex flex-col sm:flex-row sm:items-start gap-2.5">
                <div className="flex items-center justify-between sm:justify-start gap-1">
                  <span
                    className="hidden sm:inline-flex items-center justify-center w-8 h-10 text-slate-400 cursor-grab"
                    title="Drag to reorder"
                  >
                    <GripVertical className="w-4 h-4" />
                  </span>
                  <span className="text-xs font-bold text-slate-400 w-6 text-center">
                    #{index + 1}
                  </span>

                  <div className="flex sm:hidden items-center gap-1">
                    <button
                      type="button"
                      onClick={() => index > 0 && move(index, index - 1)}
                      disabled={index === 0}
                      aria-label="Move row up"
                      className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg border border-slate-200 disabled:opacity-40"
                    >
                      <ArrowUp className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => index < fields.length - 1 && move(index, index + 1)}
                      disabled={index === fields.length - 1}
                      aria-label="Move row down"
                      className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg border border-slate-200 disabled:opacity-40"
                    >
                      <ArrowDown className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setValue(`features.${index}.isVisible`, !isVisible, { shouldDirty: true })
                      }
                      aria-label={isVisible ? 'Hide row' : 'Show row'}
                      className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg border border-slate-200"
                    >
                      {isVisible ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
                    </button>
                    <button
                      type="button"
                      onClick={() => remove(index)}
                      disabled={fields.length <= 1}
                      aria-label="Delete row"
                      className="min-w-[44px] min-h-[44px] flex items-center justify-center rounded-lg border border-red-200 text-red-600 disabled:opacity-40"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                <div className="flex-1 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <input
                      type="text"
                      placeholder="Feature / Parameter label"
                      {...register(`features.${index}.label`)}
                      className="w-full min-h-[44px] px-3 py-2 rounded-lg border border-slate-300 text-sm font-semibold"
                    />
                    {rowError?.label ? (
                      <p className="text-xs text-red-600 mt-1">{rowError.label.message}</p>
                    ) : null}
                  </div>
                  <div>
                    <input
                      type="text"
                      placeholder="Details / Value"
                      {...register(`features.${index}.value`)}
                      className="w-full min-h-[44px] px-3 py-2 rounded-lg border border-slate-300 text-sm"
                    />
                  </div>
                </div>

                <div className="hidden sm:flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => index > 0 && move(index, index - 1)}
                    disabled={index === 0}
                    title="Move up"
                    className="min-w-[40px] min-h-[44px] flex items-center justify-center rounded-lg border border-slate-200 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
                  >
                    <ArrowUp className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => index < fields.length - 1 && move(index, index + 1)}
                    disabled={index === fields.length - 1}
                    title="Move down"
                    className="min-w-[40px] min-h-[44px] flex items-center justify-center rounded-lg border border-slate-200 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
                  >
                    <ArrowDown className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setValue(`features.${index}.isVisible`, !isVisible, { shouldDirty: true })
                    }
                    title={isVisible ? 'Hide row in PDF' : 'Show row in PDF'}
                    className="min-w-[40px] min-h-[44px] flex items-center justify-center rounded-lg border border-slate-200 hover:bg-slate-50 cursor-pointer"
                  >
                    {isVisible ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
                  </button>
                  <button
                    type="button"
                    onClick={() => remove(index)}
                    disabled={fields.length <= 1}
                    title="Delete row"
                    className="min-w-[40px] min-h-[44px] flex items-center justify-center rounded-lg border border-red-200 text-red-600 hover:bg-red-50 disabled:opacity-40 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      <button
        type="button"
        onClick={() => append({ label: '', value: '', isVisible: true })}
        className="inline-flex items-center gap-2 px-4 min-h-[44px] rounded-lg border border-[#17365D] text-[#17365D] text-sm font-semibold hover:bg-slate-50 cursor-pointer"
      >
        <Plus className="w-4 h-4" />
        <span>Add Feature Row</span>
      </button>
    </div>
  );
}
