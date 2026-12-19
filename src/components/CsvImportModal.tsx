import { AlertCircle, CheckCircle2, Download, Upload, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { LangCode } from '../types';
import { exportCsvFile, parseCsvRows } from '../utils/format';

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
  parseRows,
  onImport,
  importButtonLabel,
}: CsvImportModalProps<T>) {
  const [rawText, setRawText] = useState('');
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const parsed = useMemo(() => {
    if (!rawText.trim()) return { items: [] as T[], skippedCount: 0 };
    const rows = parseCsvRows(rawText);
    if (rows.length === 0) return { items: [] as T[], skippedCount: 0 };
    return parseRows(rows);
  }, [rawText, parseRows]);

  if (!open) return null;

  const handleClose = () => {
    setStatusMsg(null);
    onClose();
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setStatusMsg(null);
    const reader = new FileReader();
    reader.onload = () => {
      setRawText(String(reader.result || ''));
    };
    reader.readAsText(file, 'utf-8');
    e.target.value = '';
  };

  const handleConfirm = async () => {
    if (parsed.items.length === 0) return;
    setBusy(true);
    setStatusMsg(null);
    try {
      const count = await onImport(parsed.items);
      setStatusMsg({
        type: 'ok',
        text:
          lang === 'bn'
            ? `সফলভাবে ${count}টি রেকর্ড ইমপোর্ট সম্পন্ন হয়েছে।`
            : `Successfully imported ${count} record(s).`,
      });
      setRawText('');
    } catch (err) {
      setStatusMsg({
        type: 'err',
        text:
          err instanceof Error
            ? err.message
            : lang === 'bn'
            ? 'ইমপোর্ট করতে সমস্যা হয়েছে।'
            : 'Import failed. Please check CSV format.',
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto no-print">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl w-full max-w-3xl overflow-hidden my-8 shadow-xl">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h3 className="text-base font-semibold text-slate-900 dark:text-white truncate">
              {title}
            </h3>
            {subtitle && (
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{subtitle}</p>
            )}
          </div>
          <button
            type="button"
            onClick={handleClose}
            className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 text-xs">
          {/* Step 1: Sample template download */}
          <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-lg bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800">
            <div className="min-w-0 flex-1">
              <div className="font-semibold text-slate-900 dark:text-white">
                {lang === 'bn'
                  ? '১. স্যাম্পল CSV টেমপ্লেট ডাউনলোড করুন বা সরাসরি ফাইল আপলোড করুন'
                  : '1. Download Sample CSV Template or Upload .csv File'}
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
              {lang === 'bn' ? 'স্যাম্পল CSV' : 'Sample CSV'}
            </button>
          </div>

          {/* Step 2: File picker */}
          <div className="space-y-1.5">
            <label className="block font-medium text-slate-700 dark:text-slate-300">
              {lang === 'bn' ? '২. .CSV ফাইল নির্বাচন করুন (Excel → Save As CSV)' : '2. Choose .CSV File'}
            </label>
            <input
              type="file"
              accept=".csv,text/csv"
              onChange={handleFileChange}
              className="block w-full text-xs text-slate-600 dark:text-slate-300 file:mr-3 file:py-1.5 file:px-3 file:rounded-lg file:border file:border-slate-300 dark:file:border-slate-700 file:bg-slate-100 dark:file:bg-slate-800 file:text-xs file:font-semibold file:text-slate-800 dark:file:text-slate-200 hover:file:bg-slate-200 dark:hover:file:bg-slate-700"
            />
          </div>

          {/* Step 3: Paste raw text */}
          <div className="space-y-1.5">
            <label className="block font-medium text-slate-700 dark:text-slate-300">
              {lang === 'bn' ? 'অথবা সরাসরি CSV লাইন পেস্ট করুন' : 'Or Paste CSV Rows Directly'}
            </label>
            <textarea
              rows={5}
              value={rawText}
              onChange={(e) => {
                setRawText(e.target.value);
                if (statusMsg) setStatusMsg(null);
              }}
              placeholder={placeholder || templateHeaders.join(',')}
              className="w-full p-2.5 font-mono text-[11px] border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950 focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          {/* Preview Table */}
          {parsed.items.length > 0 && (
            <div className="border border-slate-200 dark:border-slate-800 rounded-lg overflow-hidden">
              <div className="px-3 py-2 bg-slate-50 dark:bg-slate-950 font-semibold border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-2">
                <span className="text-slate-900 dark:text-white">
                  {lang === 'bn'
                    ? `প্রিভিউ প্রস্তুত: ${parsed.items.length}টি সারি শনাক্ত হয়েছে`
                    : `Preview Ready: ${parsed.items.length} row(s) detected`}
                  {parsed.skippedCount > 0 ? ` · ${parsed.skippedCount} skipped` : ''}
                </span>
                <span className="text-slate-500 font-normal">
                  {lang === 'bn' ? 'প্রথম ৬টি সারি দেখানো হচ্ছে' : 'Showing first 6 rows'}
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
                            col.align === 'right' ? 'text-right' : 'text-left'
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
                                ? 'text-right font-mono tabular-nums'
                                : 'text-left'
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
                {lang === 'bn'
                  ? 'কোনো বৈধ সারি পাওয়া যায়নি। স্যাম্পল CSV ফরম্যাট মিলিয়ে দেখুন।'
                  : 'No valid rows detected. Please match the sample CSV columns.'}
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

        <div className="px-5 py-4 border-t border-slate-200 dark:border-slate-800 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={handleClose}
            className="px-4 py-2 text-xs font-medium border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800"
          >
            {lang === 'bn' ? 'বন্ধ করুন' : 'Close'}
          </button>
          <button
            type="button"
            disabled={busy || parsed.items.length === 0}
            onClick={handleConfirm}
            className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-semibold bg-blue-600 hover:bg-blue-700 text-white rounded-lg disabled:opacity-50"
          >
            <Upload className="w-3.5 h-3.5" />
            {busy
              ? lang === 'bn'
                ? 'ইমপোর্ট হচ্ছে...'
                : 'Importing...'
              : importButtonLabel
              ? importButtonLabel(parsed.items.length)
              : lang === 'bn'
              ? `${parsed.items.length}টি রেকর্ড ইমপোর্ট করুন`
              : `Import ${parsed.items.length} Row(s)`}
          </button>
        </div>
      </div>
    </div>
  );
}
