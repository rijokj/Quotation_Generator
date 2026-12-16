import { useMemo } from 'react';
import { Calculator, Plus, RefreshCw, Trash2 } from 'lucide-react';
import {
  useFieldArray,
  type Control,
  type UseFormRegister,
  type UseFormSetValue,
  type UseFormWatch,
} from 'react-hook-form';
import {
  calculateFinancials,
  formatAed,
  syncFinancialsToFeatureRows,
  type FeeCalculationBasis,
} from '@phoenix/document-template';
import type { QuotationFormValues } from './quotationFormSchema';

interface FinancialCalculatorSectionProps {
  control: Control<QuotationFormValues>;
  register: UseFormRegister<QuotationFormValues>;
  watch: UseFormWatch<QuotationFormValues>;
  setValue: UseFormSetValue<QuotationFormValues>;
}

const BASIS_LABELS: Record<FeeCalculationBasis, string> = {
  annual_rent: 'Annual Contract Value',
  monthly_rent: 'Monthly Rent',
  contract_total: 'Contract Total',
  sale_price: 'Asking Sale Price',
  fixed_amount: 'Fixed AED Amount',
  custom_base: 'Custom Base Amount',
};

export function FinancialCalculatorSection({
  control,
  register,
  watch,
  setValue,
}: FinancialCalculatorSectionProps) {
  const { fields, append, remove } = useFieldArray({
    control,
    name: 'financials.fees',
  });

  const proposalType = watch('type');
  const financials = watch('financials');
  const currentFeatures = watch('features');

  const computed = useMemo(() => {
    if (financials.schemaMode !== 'structured') {
      return { summary: null, error: null };
    }
    try {
      const summary = calculateFinancials({
        type: proposalType,
        persons: financials.persons ? Number(financials.persons) : 0,
        monthlyRatePerPerson: financials.monthlyRatePerPerson || 0,
        contractMonths: financials.contractMonths ? Number(financials.contractMonths) : 12,
        paymentCheques: financials.paymentCheques ? Number(financials.paymentCheques) : 0,
        salePrice: financials.salePrice || 0,
        vatRatePercent: financials.vatRatePercent || 5,
        fees: financials.fees.map((f) => ({
          code: f.code,
          label: f.label || 'Fee',
          basis: f.basis,
          ratePercent: f.ratePercent || null,
          customBaseAmount: f.customBaseAmount || null,
          taxable: f.taxable,
          isOverridden: f.isOverridden,
          overrideAmount: f.overrideAmount || null,
        })),
      });
      return { summary, error: null };
    } catch (err) {
      return {
        summary: null,
        error: err instanceof Error ? err.message : 'Invalid financial value',
      };
    }
  }, [proposalType, financials]);

  const handleSyncToTable2 = () => {
    if (!computed.summary) return;
    const synced = syncFinancialsToFeatureRows(
      proposalType,
      currentFeatures.map((r, idx) => ({
        label: r.label,
        value: r.value,
        order: idx + 1,
        isVisible: r.isVisible,
      })),
      computed.summary,
    );
    setValue(
      'features',
      synced.map((r) => ({ label: r.label, value: r.value, isVisible: r.isVisible })),
      { shouldDirty: true },
    );
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex rounded-lg border border-slate-300 overflow-hidden">
          {(['structured', 'legacy_manual'] as const).map((mode) => (
            <button
              key={mode}
              type="button"
              onClick={() => setValue('financials.schemaMode', mode, { shouldDirty: true })}
              className={`px-3 min-h-[40px] text-xs font-semibold cursor-pointer ${
                financials.schemaMode === mode
                  ? 'bg-[#17365D] text-white'
                  : 'bg-white text-slate-700 hover:bg-slate-50'
              }`}
            >
              {mode === 'structured' ? 'Structured Calculator' : 'Manual Text Only'}
            </button>
          ))}
        </div>

        {financials.schemaMode === 'structured' && computed.summary ? (
          <button
            type="button"
            onClick={handleSyncToTable2}
            className="inline-flex items-center gap-1.5 px-3.5 min-h-[40px] rounded-lg border border-[#17365D] text-[#17365D] text-xs font-semibold hover:bg-slate-50 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Sync Figures to Table 2</span>
          </button>
        ) : null}
      </div>

      {financials.schemaMode === 'legacy_manual' ? (
        <p className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-lg p-3">
          Manual text mode active. Edit commercial terms directly inside Table 2 rows above. Switch
          to <strong>Structured Calculator</strong> at any time for decimal-safe calculations and
          automatic AED words.
        </p>
      ) : (
        <div className="space-y-4">
          {proposalType === 'rental' ? (
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Persons</label>
                <input
                  type="text"
                  inputMode="numeric"
                  placeholder="1860"
                  {...register('financials.persons')}
                  className="w-full min-h-[44px] px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Rent / Person (AED)
                </label>
                <input
                  type="text"
                  inputMode="decimal"
                  placeholder="1100"
                  {...register('financials.monthlyRatePerPerson')}
                  className="w-full min-h-[44px] px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Contract Months
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  {...register('financials.contractMonths')}
                  className="w-full min-h-[44px] px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Cheques</label>
                <input
                  type="text"
                  inputMode="numeric"
                  {...register('financials.paymentCheques')}
                  className="w-full min-h-[44px] px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">VAT (%)</label>
                <input
                  type="text"
                  inputMode="decimal"
                  {...register('financials.vatRatePercent')}
                  className="w-full min-h-[44px] px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Asking Sale Price (AED)
                </label>
                <input
                  type="text"
                  inputMode="decimal"
                  placeholder="50000000"
                  {...register('financials.salePrice')}
                  className="w-full min-h-[44px] px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">VAT (%)</label>
                <input
                  type="text"
                  inputMode="decimal"
                  {...register('financials.vatRatePercent')}
                  className="w-full min-h-[44px] px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>
            </div>
          )}

          {/* Configurable Fee Rows */}
          <div className="space-y-2.5">
            <p className="text-xs font-bold uppercase tracking-wide text-slate-600">
              Configurable Fees &amp; Calculation Bases
            </p>
            {fields.map((field, idx) => {
              const feeWatch = financials.fees[idx];
              const feeResult = computed.summary?.fees[idx];

              return (
                <div
                  key={field.id}
                  className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 space-y-2.5"
                >
                  <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
                    <input
                      type="text"
                      placeholder="Fee Label"
                      {...register(`financials.fees.${idx}.label`)}
                      className="min-h-[40px] px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-sm font-semibold"
                    />
                    <select
                      {...register(`financials.fees.${idx}.basis`)}
                      className="min-h-[40px] px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs"
                    >
                      {Object.entries(BASIS_LABELS).map(([val, lbl]) => (
                        <option key={val} value={val}>
                          Basis: {lbl}
                        </option>
                      ))}
                    </select>
                    {feeWatch?.basis === 'fixed_amount' ? (
                      <input
                        type="text"
                        inputMode="decimal"
                        placeholder="Fixed AED"
                        {...register(`financials.fees.${idx}.customBaseAmount`)}
                        className="min-h-[40px] px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-sm"
                      />
                    ) : (
                      <input
                        type="text"
                        inputMode="decimal"
                        placeholder="Rate %"
                        {...register(`financials.fees.${idx}.ratePercent`)}
                        className="min-h-[40px] px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-sm"
                      />
                    )}
                    <div className="flex items-center justify-between gap-2">
                      <label className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 cursor-pointer">
                        <input
                          type="checkbox"
                          {...register(`financials.fees.${idx}.taxable`)}
                          className="w-4 h-4 accent-[#17365D]"
                        />
                        <span>VAT Taxable</span>
                      </label>
                      <button
                        type="button"
                        onClick={() => remove(idx)}
                        aria-label="Remove fee"
                        className="min-w-[36px] min-h-[36px] flex items-center justify-center rounded-lg border border-red-200 bg-white text-red-600 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  {feeWatch?.basis === 'custom_base' ? (
                    <input
                      type="text"
                      inputMode="decimal"
                      placeholder="Custom Base Amount (AED)"
                      {...register(`financials.fees.${idx}.customBaseAmount`)}
                      className="w-full sm:w-64 min-h-[38px] px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs"
                    />
                  ) : null}

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-slate-200 text-xs">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-slate-600">
                        Computed:{' '}
                        <strong>
                          {feeResult ? formatAed(feeResult.computedAmount, true) : 'AED 0.00'}
                        </strong>
                      </span>
                      {feeResult && Number(feeResult.vatAmount) > 0 ? (
                        <span className="text-slate-500">
                          + VAT {formatAed(feeResult.vatAmount, true)}
                        </span>
                      ) : null}
                      {feeWatch?.isOverridden ? (
                        <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-900 font-bold">
                          Overridden
                        </span>
                      ) : null}
                    </div>

                    <div className="flex items-center gap-2">
                      <label className="inline-flex items-center gap-1.5 cursor-pointer">
                        <input
                          type="checkbox"
                          {...register(`financials.fees.${idx}.isOverridden`)}
                          className="w-4 h-4 accent-amber-600"
                        />
                        <span>Manual Override</span>
                      </label>
                      {feeWatch?.isOverridden ? (
                        <input
                          type="text"
                          inputMode="decimal"
                          placeholder="Override AED"
                          {...register(`financials.fees.${idx}.overrideAmount`)}
                          className="w-32 min-h-[34px] px-2 py-1 rounded border border-amber-400 bg-white text-xs font-semibold"
                        />
                      ) : null}
                    </div>
                  </div>
                </div>
              );
            })}

            <button
              type="button"
              onClick={() =>
                append({
                  code: `custom_${Date.now()}`,
                  label: 'Additional Fee',
                  basis: 'fixed_amount',
                  ratePercent: '',
                  customBaseAmount: '0',
                  taxable: false,
                  isOverridden: false,
                  overrideAmount: '',
                })
              }
              className="inline-flex items-center gap-1.5 px-3 min-h-[40px] rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-800 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Custom Fee</span>
            </button>
          </div>

          {computed.error ? (
            <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
              {computed.error}
            </div>
          ) : null}

          {computed.summary ? (
            <div className="rounded-xl border border-[#17365D]/20 bg-[#BDD7EE]/25 p-3.5 space-y-1.5 text-xs">
              <div className="flex items-center gap-1.5 font-bold text-[#17365D]">
                <Calculator className="w-4 h-4" />
                <span>Calculated Summary</span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-1">
                {proposalType === 'rental' ? (
                  <>
                    <div>
                      <span className="text-slate-600 block">Monthly Rent</span>
                      <strong>{formatAed(computed.summary.monthlyRent, true)}</strong>
                    </div>
                    <div>
                      <span className="text-slate-600 block">
                        Contract Rent ({computed.summary.contractMonths}m)
                      </span>
                      <strong>{formatAed(computed.summary.annualRent, true)}</strong>
                    </div>
                  </>
                ) : (
                  <div>
                    <span className="text-slate-600 block">Sale Price</span>
                    <strong>{formatAed(computed.summary.salePrice, true)}</strong>
                  </div>
                )}
                <div>
                  <span className="text-slate-600 block">Fees + VAT</span>
                  <strong>
                    {formatAed(computed.summary.feesSubtotal, true)} (+{' '}
                    {formatAed(computed.summary.vatTotal, true)} VAT)
                  </strong>
                </div>
                <div>
                  <span className="text-slate-600 block">Grand Total</span>
                  <strong>{formatAed(computed.summary.grandTotal, true)}</strong>
                </div>
              </div>
              <p className="pt-1.5 border-t border-slate-300/60 text-slate-800">
                <strong>Amount in Words:</strong> {computed.summary.amountInWords}
              </p>
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
}
