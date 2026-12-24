import { Columns3, RotateCcw, Sparkles } from 'lucide-react';
import { makeL } from '../i18n';
import type { LangCode } from '../types';
import {
  excelColLetter,
  type CsvFieldDef,
} from '../utils/csvSmartMapper';
import type { CsvDelimiter } from '../utils/format';

interface CsvColumnMapperBoxProps {
  lang: LangCode;
  rawRows: string[][];
  fields: CsvFieldDef[];
  delimiter: CsvDelimiter | 'auto';
  detectedDelimiter: CsvDelimiter;
  onDelimiterChange: (next: CsvDelimiter | 'auto') => void;
  hasHeader: boolean;
  headerRowIndex: number;
  onHeaderModeChange: (hasHeader: boolean, headerRowIndex: number) => void;
  mapping: Record<string, number>;
  onMappingChange: (fieldKey: string, colIdx: number) => void;
  onResetAutoMap: () => void;
  usedSavedPreset?: boolean;
  children?: React.ReactNode;
}

export function CsvColumnMapperBox({
  lang,
  rawRows,
  fields,
  delimiter,
  detectedDelimiter,
  onDelimiterChange,
  hasHeader,
  headerRowIndex,
  onHeaderModeChange,
  mapping,
  onMappingChange,
  onResetAutoMap,
  usedSavedPreset,
  children,
}: CsvColumnMapperBoxProps) {
  const L = makeL(lang);
  if (rawRows.length === 0) return null;

  const maxCols = rawRows.reduce((m, r) => Math.max(m, r.length), 0);
  const headerRow = hasHeader && rawRows[headerRowIndex] ? rawRows[headerRowIndex] : [];
  const sampleRow = hasHeader
    ? rawRows[headerRowIndex + 1] || []
    : rawRows[0] || [];

  const mappedCount = fields.filter((f) => typeof mapping[f.key] === 'number' && mapping[f.key] >= 0).length;
  const maxHeaderScan = Math.min(6, rawRows.length);

  const delimLabel = (d: CsvDelimiter) =>
    d === '\t' ? 'TAB' : d === ';' ? 'Semicolon (;)' : d === '|' ? 'Pipe (|)' : 'Comma (,)';

  return (
    <div className="border border-blue-200 dark:border-blue-900/70 bg-blue-50/40 dark:bg-blue-950/20 rounded-xl p-3.5 space-y-3">
      {/* Top toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-2 min-w-0">
          <Columns3 className="w-4 h-4 text-blue-600 dark:text-blue-400 shrink-0" />
          <div className="min-w-0">
            <div className="text-xs font-semibold text-slate-900 dark:text-white flex flex-wrap items-center gap-1.5">
              <span>
                {L(
                  'স্মার্ট কলাম ম্যাপিং (যেকোনো সফটওয়্যারের CSV)',
                  'Smart Column Mapping (Any Software CSV)',
                  'स्मार्ट कॉलम मैपिंग (किसी भी सॉफ्टवेयर की CSV)',
                  'اسمارٹ کالم میپنگ (کسی بھی سافٹ ویئر کی CSV)'
                )}
              </span>
              <span className="text-[11px] font-medium px-1.5 py-0.5 rounded bg-blue-100 dark:bg-blue-900/60 text-blue-800 dark:text-blue-200 tabular-nums">
                {mappedCount}/{fields.length}
              </span>
              {usedSavedPreset && (
                <span className="inline-flex items-center gap-1 text-[10px] font-medium text-emerald-700 dark:text-emerald-300">
                  <Sparkles className="w-3 h-3" />
                  {L('সেভ করা ম্যাপিং', 'Saved preset', 'सेव मैपिंग', 'محفوظ میپنگ')}
                </span>
              )}
            </div>
            <p className="text-[11px] text-slate-600 dark:text-slate-400">
              {L(
                'কোনো কলাম ভুল জায়গায় গেলে নিচের ড্রপডাউন থেকে সঠিক কলাম বেছে দিন — প্রিভিউ সাথে সাথে আপডেট হবে।',
                'Verify or change which column from your file fills each field below. Preview updates live.',
                'नीचे ड्रॉपडाउन से चुनें कि आपकी फ़ाइल का कौन सा कॉलम किस फ़ील्ड में जाएगा।',
                'نیچے ڈراپ ڈاؤن سے منتخب کریں کہ آپ کی فائل کا کون سا کالم کس فیلڈ میں جائے گا۔'
              )}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onResetAutoMap}
          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 whitespace-nowrap shrink-0"
        >
          <RotateCcw className="w-3 h-3" />
          {L('অটো-ম্যাচ রিসেট', 'Reset Auto-Match', 'ऑटो-मैच रीसेट', 'آٹو میچ ری سیٹ')}
        </button>
      </div>

      {/* File structure controls */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-[11px]">
        <label className="flex items-center justify-between gap-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg px-2.5 py-1.5">
          <span className="text-slate-600 dark:text-slate-400 whitespace-nowrap font-medium">
            {L('হেডার সারি:', 'Header Row:', 'हेडर पंक्ति:', 'ہیڈر قطار:')}
          </span>
          <select
            value={hasHeader ? String(headerRowIndex) : 'none'}
            onChange={(e) => {
              if (e.target.value === 'none') {
                onHeaderModeChange(false, 0);
              } else {
                onHeaderModeChange(true, Number(e.target.value) || 0);
              }
            }}
            className="min-w-0 flex-1 max-w-[230px] bg-transparent font-medium text-slate-900 dark:text-white focus:outline-none truncate"
          >
            {Array.from({ length: maxHeaderScan }).map((_, idx) => {
              const previewText = (rawRows[idx] || []).slice(0, 3).filter(Boolean).join(', ');
              return (
                <option key={idx} value={String(idx)} className="bg-white dark:bg-slate-900">
                  {L(`সারি ${idx + 1}`, `Row ${idx + 1}`, `पंक्ति ${idx + 1}`, `قطار ${idx + 1}`)}
                  {previewText ? `: ${previewText.slice(0, 28)}` : ''}
                </option>
              );
            })}
            <option value="none" className="bg-white dark:bg-slate-900">
              {L('হেডার নেই (সরাসরি ডাটা)', 'No header row (data only)', 'हेडर नहीं', 'ہیڈر نہیں')}
            </option>
          </select>
        </label>

        <label className="flex items-center justify-between gap-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg px-2.5 py-1.5">
          <span className="text-slate-600 dark:text-slate-400 whitespace-nowrap font-medium">
            {L('সেপারেটর:', 'Delimiter:', 'विभाजक:', 'سیپریٹر:')}
          </span>
          <select
            value={delimiter}
            onChange={(e) => onDelimiterChange(e.target.value as CsvDelimiter | 'auto')}
            className="min-w-0 flex-1 max-w-[230px] bg-transparent font-medium text-slate-900 dark:text-white focus:outline-none"
          >
            <option value="auto" className="bg-white dark:bg-slate-900">
              {L(`অটো (${delimLabel(detectedDelimiter)})`, `Auto (${delimLabel(detectedDelimiter)})`, `ऑटो (${delimLabel(detectedDelimiter)})`, `آٹو (${delimLabel(detectedDelimiter)})`)}
            </option>
            <option value="," className="bg-white dark:bg-slate-900">Comma (,)</option>
            <option value=";" className="bg-white dark:bg-slate-900">Semicolon (;)</option>
            <option value={"\t"} className="bg-white dark:bg-slate-900">Tab (Excel / Sheets)</option>
            <option value="|" className="bg-white dark:bg-slate-900">Pipe (|)</option>
          </select>
        </label>
      </div>

      {/* Column mapping grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
        {fields.map((field) => {
          const selectedCol = typeof mapping[field.key] === 'number' ? mapping[field.key] : -1;
          const isMapped = selectedCol >= 0;
          const isMissingRequired = Boolean(field.required && !isMapped);
          return (
            <label
              key={field.key}
              className={`block rounded-lg border px-2.5 py-1.5 bg-white dark:bg-slate-900 transition-colors ${
                isMissingRequired
                  ? 'border-rose-400 dark:border-rose-700'
                  : isMapped
                    ? 'border-emerald-300 dark:border-emerald-800/80'
                    : 'border-slate-200 dark:border-slate-800'
              }`}
            >
              <div className="flex items-center justify-between gap-1 text-[10px] font-semibold mb-0.5">
                <span className={isMissingRequired ? 'text-rose-700 dark:text-rose-300' : 'text-slate-700 dark:text-slate-300 truncate'}>
                  {field.label}
                </span>
                <span
                  className={
                    isMissingRequired
                      ? 'text-rose-600 dark:text-rose-400 shrink-0'
                      : isMapped
                        ? 'text-emerald-600 dark:text-emerald-400 shrink-0'
                        : 'text-slate-400 shrink-0'
                  }
                >
                  {isMissingRequired
                    ? L('দরকার', 'Required', 'ज़रूरी', 'لازمی')
                    : isMapped
                      ? L('ম্যাচ হয়েছে', 'Mapped', 'मैच हुआ', 'میچ')
                      : L('বাদ', 'Skip', 'छोड़ें', 'چھوڑیں')}
                </span>
              </div>
              <select
                value={selectedCol}
                onChange={(e) => onMappingChange(field.key, Number(e.target.value))}
                className="w-full text-[11px] bg-transparent text-slate-900 dark:text-white focus:outline-none truncate"
              >
                <option value={-1} className="bg-white dark:bg-slate-900">
                  {L('— বাদ দিন / খালি রাখুন —', '— Skip / Leave empty —', '— छोड़ें / खाली रखें —', '— چھوڑیں / خالی رکھیں —')}
                </option>
                {Array.from({ length: maxCols }).map((_, cIdx) => {
                  const colLetter = excelColLetter(cIdx);
                  const hLabel = hasHeader && headerRow[cIdx] ? headerRow[cIdx] : `Col ${colLetter}`;
                  const sampleVal = (sampleRow[cIdx] || '').slice(0, 26);
                  return (
                    <option key={cIdx} value={cIdx} className="bg-white dark:bg-slate-900">
                      [{colLetter}] {hLabel}{sampleVal ? ` · "${sampleVal}"` : ''}
                    </option>
                  );
                })}
              </select>
            </label>
          );
        })}
      </div>

      {children}
    </div>
  );
}
