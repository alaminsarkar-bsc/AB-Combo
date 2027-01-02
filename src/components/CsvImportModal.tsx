import { AlertCircle, CheckCircle2, Download, Upload, X } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { makeL } from '../i18n';
import type { LangCode } from '../types';
import {
  applySavedCsvMappingPreset,
  autoMapHeaders,
  detectLikelyHeaderRow,
  inferFieldsFromTemplateHeaders,
  remapRowsToTemplate,
  saveCsvMappingPreset,
  type CsvFieldDef,
} from '../utils/csvSmartMapper';
import {
  detectCsvDelimiter,
  exportCsvFile,
  parseCsvRows,
  type CsvDelimiter,
} from '../utils/format';
import { useBackHandler } from '../hooks/useMobileBack';
import { formatUserError } from '../utils/friendlyError';
import { CsvColumnMapperBox } from './CsvColumnMapperBox';

export interface CsvImportColumn {
  key: string;
  label: string;
  align?: 'left' | 'right';
}

interface CsvImportModalProps<T extends Record<string, unknown>> {
  open: boolean;
  onClose: () => void;
  lang: LangCode;
  title: string;
  subtitle?: string;
  templateFilename: string;
  templateHeaders: string[];
  templateSampleRows: (string | number)[][];
  placeholder?: string;
  previewColumns: CsvImportColumn[];
  /** Optional custom field definitions overriding auto-inferred aliases */
  fieldDefs?: CsvFieldDef[];
  parseRows: (rows: string[][]) => { items: T[]; skippedCount: number };
  onImport: (items: T[]) => Promise<number>;
  importButtonLabel?: (count: number) => string;
}

export function CsvImportModal<T extends Record<string, unknown>>({
  open,
  onClose,
  lang,
  title,
  subtitle,
  templateFilename,
  templateHeaders,
  templateSampleRows,
  placeholder,
  previewColumns,
  fieldDefs,
  parseRows,
  onImport,
  importButtonLabel,
}: CsvImportModalProps<T>) {
  const L = makeL(lang);
  const [rawText, setRawText] = useState('');
  const [delimiter, setDelimiter] = useState<CsvDelimiter | 'auto'>('auto');
  const [headerOverride, setHeaderOverride] = useState<{ hasHeader: boolean; rowIndex: number } | null>(null);
  const [mapping, setMapping] = useState<Record<string, number>>({});
  const [usedSavedPreset, setUsedSavedPreset] = useState(false);
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  useBackHandler(open, onClose);

  const fields = useMemo(
    () => fieldDefs || inferFieldsFromTemplateHeaders(templateHeaders),
    [fieldDefs, templateHeaders]
  );
  const presetKey = useMemo(
    () => templateFilename.replace(/[^a-z0-9_]/gi, '_').toLowerCase(),
    [templateFilename]
  );

  const detectedDelimiter = useMemo(
    () => (rawText.trim() ? detectCsvDelimiter(rawText) : ','),
    [rawText]
  );

  const rawRows = useMemo(() => {
    if (!rawText.trim()) return [] as string[][];
    return parseCsvRows(rawText, delimiter === 'auto' ? undefined : delimiter);
  }, [rawText, delimiter]);

  const autoHeaderInfo = useMemo(
    () => detectLikelyHeaderRow(rawRows, fields),
    [rawRows, fields]
  );

  const effectiveHasHeader = headerOverride ? headerOverride.hasHeader : autoHeaderInfo.hasHeader;
  const effectiveHeaderRowIndex = headerOverride
    ? Math.min(headerOverride.rowIndex, Math.max(0, rawRows.length - 1))
    : autoHeaderInfo.headerRowIndex;

  // Auto-map columns whenever raw data, header row, or delimiter changes
  useEffect(() => {
    if (rawRows.length === 0) {
      setMapping({});
      setUsedSavedPreset(false);
      return;
    }
    const headers = effectiveHasHeader ? rawRows[effectiveHeaderRowIndex] || [] : rawRows[0] || [];
    const autoMap = autoMapHeaders(headers, fields, effectiveHasHeader);
    if (effectiveHasHeader) {
      const restored = applySavedCsvMappingPreset(presetKey, headers, fields, autoMap);
      if (restored) {
        setMapping(restored);
        setUsedSavedPreset(true);
        return;
      }
    }
    setMapping(autoMap);
    setUsedSavedPreset(false);
  }, [rawRows, effectiveHasHeader, effectiveHeaderRowIndex, fields, presetKey]);

  const dataRows = useMemo(() => {
    if (rawRows.length === 0) return [] as string[][];
    return effectiveHasHeader ? rawRows.slice(effectiveHeaderRowIndex + 1) : rawRows;
  }, [rawRows, effectiveHasHeader, effectiveHeaderRowIndex]);

  const parsed = useMemo(() => {
    if (dataRows.length === 0) return { items: [] as T[], skippedCount: 0 };
    const remapped = remapRowsToTemplate(dataRows, mapping, fields);
    return parseRows([templateHeaders, ...remapped]);
  }, [dataRows, mapping, fields, templateHeaders, parseRows]);

  if (!open) return null;

  const handleClose = () => {
    setStatusMsg(null);
    onClose();
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setStatusMsg(null);
    setHeaderOverride(null);
    setDelimiter('auto');
    const reader = new FileReader();
    reader.onload = () => {
      setRawText(String(reader.result || ''));
    };
    reader.readAsText(file, 'utf-8');
    e.target.value = '';
  };

  const handleMappingChange = (fieldKey: string, colIdx: number) => {
    setUsedSavedPreset(false);
    setMapping((prev) => {
      const next = { ...prev, [fieldKey]: colIdx };
      if (effectiveHasHeader && rawRows[effectiveHeaderRowIndex]) {
        saveCsvMappingPreset(presetKey, rawRows[effectiveHeaderRowIndex], next);
      }
      return next;
    });
  };

  const handleResetAutoMap = () => {
    if (rawRows.length === 0) return;
    const headers = effectiveHasHeader ? rawRows[effectiveHeaderRowIndex] || [] : rawRows[0] || [];
    const autoMap = autoMapHeaders(headers, fields, effectiveHasHeader);
    setMapping(autoMap);
    setUsedSavedPreset(false);
    try {
      localStorage.removeItem(`hishabdesk_csv_map_v1_${presetKey}`);
    } catch {
      // ignore
    }
  };

  const handleConfirm = async () => {
    if (parsed.items.length === 0) return;
    setBusy(true);
    setStatusMsg(null);
    try {
      if (effectiveHasHeader && rawRows[effectiveHeaderRowIndex]) {
        saveCsvMappingPreset(presetKey, rawRows[effectiveHeaderRowIndex], mapping);
      }
      const count = await onImport(parsed.items);
      setStatusMsg({
        type: 'ok',
        text: L(
          `সফলভাবে ${count}টি রেকর্ড ইমপোর্ট সম্পন্ন হয়েছে।`,
          `Successfully imported ${count} record(s).`,
          `सफलतापूर्वक ${count} रिकॉर्ड आयात किए गए।`,
          `کامیابی سے ${count} ریکارڈ امپورٹ ہو گئے۔`
        ),
      });
      setRawText('');
      setHeaderOverride(null);
    } catch (err) {
      setStatusMsg({
        type: 'err',
        text: formatUserError(
          err,
          lang,
          L(
            'ইমপোর্ট করতে সমস্যা হয়েছে।',
            'Import failed. Please check CSV format.',
            'आयात विफल रहा। CSV प्रारूप जांचें।',
            'امپورٹ ناکام رہا۔ CSV فارمیٹ چیک کریں۔'
          )
        ),
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 pt-[env(safe-area-inset-top,0px)] sm:pt-4 overflow-hidden no-print">
      <div className="bg-white dark:bg-slate-900 border-0 sm:border border-slate-200 dark:border-slate-800 rounded-none sm:rounded-xl w-full max-w-4xl h-full max-h-full sm:h-auto sm:max-h-[92dvh] flex flex-col overflow-hidden shadow-xl">
        <div className="px-4 sm:px-5 py-3.5 sm:py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3 shrink-0 bg-white dark:bg-slate-900">
          <div className="min-w-0">
            <h3 className="text-sm sm:text-base font-semibold text-slate-900 dark:text-white truncate">
              {title}
            </h3>
            {subtitle && (
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{subtitle}</p>
            )}
          </div>
          <button
            type="button"
            onClick={handleClose}
            className="p-2 -me-1 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 sm:p-5 space-y-4 text-xs flex-1 min-h-0 overflow-y-auto overscroll-contain">
          {/* Step 1: Sample template download */}
          <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
            <div className="min-w-0 flex-1">
              <div className="font-semibold text-slate-900 dark:text-white">
                {L(
                  '১. যেকোনো সফটওয়্যারের CSV / TSV ফাইল আপলোড করুন (কলাম মিল না থাকলেও হবে)',
                  '1. Upload Any Software CSV / TSV File (No Exact Header Match Needed)',
                  '1. किसी भी सॉफ्टवेयर की CSV / TSV फ़ाइल अपलोड करें',
                  '1. کسی بھی سافٹ ویئر کی CSV / TSV فائل اپ لوڈ کریں'
                )}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5 break-words">
                {templateHeaders.join(' · ')}
              </div>
            </div>
            <button
              type="button"
              onClick={() =>
                exportCsvFile(templateFilename, templateHeaders, templateSampleRows)
              }
              className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-slate-300 dark:border-slate-700 rounded-lg font-medium bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
            >
              <Download className="w-3.5 h-3.5" />
              {L('স্যাম্পল CSV', 'Sample CSV', 'सैंपल CSV', 'سیمپل CSV')}
            </button>
          </div>

          {/* Step 2: File picker */}
          <div className="space-y-1.5">
            <label className="block font-medium text-slate-700 dark:text-slate-300">
              {L('২. .CSV / .TSV ফাইল নির্বাচন করুন (Excel / Google Sheets / অন্য ERP থেকে এক্সপোর্ট)', '2. Choose .CSV / .TSV File (From Excel, Sheets, or Any ERP)', '2. .CSV / .TSV फ़ाइल चुनें', '2. .CSV / .TSV فائل منتخب کریں')}
            </label>
            <input
              type="file"
              accept=".csv,.tsv,.txt,text/csv,text/tab-separated-values"
              onChange={handleFileChange}
              className="block w-full text-xs text-slate-600 dark:text-slate-300 file:me-3 file:py-1.5 file:px-3 file:rounded-lg file:border file:border-slate-300 dark:file:border-slate-700 file:bg-slate-100 dark:file:bg-slate-800 file:text-xs file:font-semibold file:text-slate-800 dark:file:text-slate-200 hover:file:bg-slate-200 dark:hover:file:bg-slate-700"
            />
          </div>

          {/* Step 3: Paste raw text */}
          <div className="space-y-1.5">
            <label className="block font-medium text-slate-700 dark:text-slate-300">
              {L('অথবা Excel / Google Sheets থেকে সরাসরি কপি-পেস্ট করুন', 'Or Paste Directly From Excel / Google Sheets / CSV', 'या Excel / Google Sheets से सीधे पेस्ट करें', 'یا Excel / Google Sheets سے براہ راست پیسٹ کریں')}
            </label>
            <textarea
              rows={4}
              value={rawText}
              onChange={(e) => {
                setRawText(e.target.value);
                setHeaderOverride(null);
                if (statusMsg) setStatusMsg(null);
              }}
              placeholder={placeholder || templateHeaders.join(',')}
              className="w-full p-2.5 text-[11px] border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950 focus:outline-none focus:ring-2 focus:ring-blue-500 tabular-nums"
            />
          </div>

          {/* Step 4: Smart Column Mapper */}
          {rawRows.length > 0 && (
            <CsvColumnMapperBox
              lang={lang}
              rawRows={rawRows}
              fields={fields}
              delimiter={delimiter}
              detectedDelimiter={detectedDelimiter}
              onDelimiterChange={setDelimiter}
              hasHeader={effectiveHasHeader}
              headerRowIndex={effectiveHeaderRowIndex}
              onHeaderModeChange={(h, rIdx) => setHeaderOverride({ hasHeader: h, rowIndex: rIdx })}
              mapping={mapping}
              onMappingChange={handleMappingChange}
              onResetAutoMap={handleResetAutoMap}
              usedSavedPreset={usedSavedPreset}
            />
          )}

          {/* Preview Table */}
          {parsed.items.length > 0 && (
            <div className="border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
              <div className="px-3 py-2 bg-slate-50 dark:bg-slate-950 font-semibold border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                <span className="text-slate-900 dark:text-white">
                  {L(
                    `প্রিভিউ প্রস্তুত: ${parsed.items.length}টি সারি শনাক্ত হয়েছে`,
                    `Preview Ready: ${parsed.items.length} row(s) ready`,
                    `प्रीव्यू तैयार: ${parsed.items.length} पंक्तियां मिलीं`,
                    `پری ویو تیار: ${parsed.items.length} قطاریں ملیں`
                  )}
                  {parsed.skippedCount > 0 ? ` · ${parsed.skippedCount} skipped` : ''}
                </span>
                <span className="text-slate-500 font-normal">
                  {L('প্রথম ৬টি সারি দেখানো হচ্ছে', 'Showing first 6 rows', 'पहली 6 पंक्तियां दिख रही हैं', 'پہلی 6 قطاریں دکھائی جا رہی ہیں')}
                </span>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-[11px]">
                  <thead className="bg-slate-50/70 dark:bg-slate-900 text-slate-500">
                    <tr>
                      {previewColumns.map((col) => (
                        <th
                          key={col.key}
                          className={`px-2.5 py-1.5 font-medium ${
                            col.align === 'right' ? 'text-end' : 'text-start'
                          }`}
                        >
                          {col.label}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {parsed.items.slice(0, 6).map((item, idx) => (
                      <tr key={idx}>
                        {previewColumns.map((col) => (
                          <td
                            key={col.key}
                            className={`px-2.5 py-1.5 ${
                              col.align === 'right'
                                ? 'text-end tabular-nums'
                                : 'text-start'
                            }`}
                          >
                            {String(item[col.key] ?? '—')}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {rawText.trim().length > 0 && parsed.items.length === 0 && (
            <div className="p-3 rounded-lg bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-900 text-amber-800 dark:text-amber-300 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>
                {L(
                  'কোনো বৈধ সারি পাওয়া যায়নি। উপরের কলাম ম্যাপিং বক্সে প্রয়োজনীয় কলামগুলো ঠিকভাবে সিলেক্ট করুন।',
                  'No valid rows yet. Please map the required columns in the Smart Column Mapping box above.',
                  'कोई वैध पंक्ति नहीं मिली। कृपया ऊपर कॉलम मैपिंग बॉक्स में कॉलम सही से चुनें।',
                  'کوئی درست قطار نہیں ملی۔ براہ کرم اوپر کالم میپنگ باکس میں کالم درست منتخب کریں۔'
                )}
              </span>
            </div>
          )}

          {statusMsg && (
            <div
              className={`p-3 rounded-lg border font-medium flex items-center gap-2 ${
                statusMsg.type === 'ok'
                  ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-900 text-emerald-800 dark:text-emerald-300'
                  : 'bg-red-50 dark:bg-red-950/30 border-red-200 dark:border-red-900 text-red-800 dark:text-red-300'
              }`}
            >
              {statusMsg.type === 'ok' ? (
                <CheckCircle2 className="w-4 h-4 shrink-0" />
              ) : (
                <AlertCircle className="w-4 h-4 shrink-0" />
              )}
              <span>{statusMsg.text}</span>
            </div>
          )}
        </div>

        <div className="px-4 sm:px-5 py-3.5 sm:py-4 border-t border-slate-200 dark:border-slate-800 flex items-center justify-end gap-2 shrink-0 bg-white dark:bg-slate-900 pb-[max(0.875rem,env(safe-area-inset-bottom,0px))] sm:pb-4">
          <button
            type="button"
            onClick={handleClose}
            className="px-4 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            {L('বন্ধ করুন', 'Close', 'बंद करें', 'بند کریں')}
          </button>
          <button
            type="button"
            disabled={busy || parsed.items.length === 0}
            onClick={handleConfirm}
            className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white rounded-lg disabled:opacity-50"
          >
            <Upload className="w-3.5 h-3.5" />
            {busy
              ? L('ইমপোর্ট হচ্ছে...', 'Importing...', 'आयात हो रहा है...', 'امپورٹ ہو رہا ہے...')
              : importButtonLabel
                ? importButtonLabel(parsed.items.length)
                : L(
                    `${parsed.items.length}টি রেকর্ড ইমপোর্ট করুন`,
                    `Import ${parsed.items.length} Row(s)`,
                    `${parsed.items.length} रिकॉर्ड आयात करें`,
                    `${parsed.items.length} ریکارڈ امپورٹ کریں`
                  )}
          </button>
        </div>
      </div>
    </div>
  );
}
