import { BookOpen, ChevronDown, ChevronUp, EyeOff, Search, Table2, X } from 'lucide-react';
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { TAB_MANUALS, TAB_ORDER, WORKFLOW_OUTCOMES } from '../config/userManual';
import { pickManualButton, pickTabManual, pickWorkflowRow } from '../config/userManualI18n';
import type { NavTab } from '../pages/DashboardPage';
import { makeL } from '../i18n';
import type { LangCode } from '../types';

export const GuideHintsContext = createContext<boolean>(true);

export function useGuideHints(): boolean {
  return useContext(GuideHintsContext);
}

interface ButtonHintProps {
  text: string;
  children: ReactNode;
  className?: string;
}

/**
 * Wraps an action button with a crisp, optional 1-line usage/benefit hint above it.
 * Controlled globally by GuideHintsContext so users can hide all hints in 1 click.
 */
export function ButtonHint({ text, children, className = '' }: ButtonHintProps) {
  const showHints = useGuideHints();
  if (!showHints) return <>{children}</>;
  return (
    <div className={`inline-flex flex-col items-start gap-0.5 ${className}`}>
      <span className="hidden sm:block text-[10px] leading-tight text-slate-500 dark:text-slate-400 max-w-[200px] truncate">
        {text}
      </span>
      {children}
    </div>
  );
}

interface TabGuideBarProps {
  tab: NavTab;
  lang: LangCode;
  showGuide: boolean;
  onHideGuide: () => void;
  onOpenFullManual: (tab: NavTab) => void;
}

export function TabGuideBar({
  tab,
  lang,
  showGuide,
  onHideGuide,
  onOpenFullManual,
}: TabGuideBarProps) {
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [tableOpen, setTableOpen] = useState(false);
  const L = makeL(lang);
  const manual = TAB_MANUALS[tab];

  if (!showGuide || !manual) return null;
  const localized = pickTabManual(manual, lang);

  return (
    <section
      aria-label={L('ট্যাব ব্যবহার গাইড', 'Tab Usage Guide', 'टैब उपयोग गाइड', 'ٹیب استعمال گائیڈ')}
      className="no-print mb-3 rounded-xl bg-slate-50/90 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 overflow-hidden"
    >
      <div className="px-3 sm:px-4 py-2 sm:py-2.5 flex items-center justify-between gap-2">
        <div className="min-w-0 flex-1 flex items-center gap-2 text-xs">
          <BookOpen className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
          <div className="min-w-0 truncate">
            <span className="font-semibold text-slate-900 dark:text-white">
              {L(`${localized.title} গাইড`, `${localized.title} Guide`, `${localized.title} गाइड`, `${localized.title} گائیڈ`)}
            </span>
            <span aria-hidden="true" className="hidden sm:inline mx-1.5 text-slate-300 dark:text-slate-700">·</span>
            <span className="hidden sm:inline text-slate-600 dark:text-slate-300">
              {localized.oneLine}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setDetailsOpen((v) => !v)}
            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <span>
              {detailsOpen
                ? L('কম', 'Less', 'कम', 'کم')
                : L('বিস্তারিত', 'Tips', 'टिप्स', 'تجاویز')}
            </span>
            {detailsOpen ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
          </button>

          <button
            type="button"
            onClick={() => setTableOpen((v) => !v)}
            className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <Table2 className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
            <span>
              {L(
                `বাটন গাইড (${manual.buttons.length})`,
                `Buttons (${manual.buttons.length})`,
                `बटन (${manual.buttons.length})`,
                `بٹن (${manual.buttons.length})`
              )}
            </span>
            {tableOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>

          <button
            type="button"
            onClick={() => onOpenFullManual(tab)}
            title={L('পূর্ণাঙ্গ ম্যানুয়াল', 'Full Manual', 'पूरा मैनुअल', 'مکمل مینوئل')}
            aria-label={L('পূর্ণাঙ্গ ম্যানুয়াল', 'Full Manual', 'पूरा मैनुअल', 'مکمل مینوئل')}
            className="inline-flex items-center gap-1 px-2 sm:px-2.5 py-1 text-[11px] font-medium rounded-lg bg-slate-900 dark:bg-blue-600 text-white hover:opacity-90 whitespace-nowrap"
          >
            <BookOpen className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0" />
            <span className="hidden sm:inline">{L('ম্যানুয়াল', 'Manual', 'मैनुअल', 'مینوئل')}</span>
          </button>

          <button
            type="button"
            onClick={onHideGuide}
            title={L('গাইড লুকান (হেডার থেকে আবার চালু করতে পারবেন)', 'Hide guides', 'गाइड छुपाएं', 'گائیڈ چھپائیں')}
            aria-label={L('গাইড লুকান', 'Hide guides', 'गाइड छुपाएं', 'گائیڈ چھپائیں')}
            className="inline-flex items-center justify-center p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded-lg hover:bg-slate-200/60 dark:hover:bg-slate-800"
          >
            <EyeOff className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {detailsOpen && (
        <div className="px-3 sm:px-4 pb-3 pt-1 border-t border-slate-200/80 dark:border-slate-800 space-y-2">
          <p className="sm:hidden text-[11px] text-slate-600 dark:text-slate-300">
            {localized.oneLine}
          </p>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-x-4 gap-y-1.5 text-[11px] leading-relaxed text-slate-600 dark:text-slate-400">
            <div>
              <strong className="text-slate-800 dark:text-slate-200">
                {L('কীভাবে এড করবেন: ', 'How to Add: ', 'कैसे जोड़ें: ', 'کیسے شامل کریں: ')}
              </strong>
              <span>{localized.howToAdd}</span>
            </div>
            <div>
              <strong className="text-slate-800 dark:text-slate-200">
                {L('এডিট / ডিলিট: ', 'Edit / Delete: ', 'संपादन / हटाएं: ', 'ترمیم / حذف: ')}
              </strong>
              <span>{localized.howToDelete}</span>
            </div>
            <div>
              <strong className="text-emerald-700 dark:text-emerald-400">
                {L('সুবিধা / ভবিষ্যতে কী হবে: ', 'Benefit: ', 'लाभ: ', 'فائدہ: ')}
              </strong>
              <span>{localized.benefit}</span>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setTableOpen((v) => !v)}
            className="sm:hidden inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-200"
          >
            <Table2 className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
            <span>
              {L(
                `বাটন গাইড (${manual.buttons.length})`,
                `Buttons (${manual.buttons.length})`,
                `बटन (${manual.buttons.length})`,
                `بٹن (${manual.buttons.length})`
              )}
            </span>
            {tableOpen ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
          </button>
        </div>
      )}

      {tableOpen && (
        <div className="border-t border-slate-200 dark:border-slate-800 overflow-x-auto bg-white dark:bg-slate-950/60">
          <table className="w-full text-[11px] border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-start text-slate-500 dark:text-slate-400 bg-slate-50/70 dark:bg-slate-900/50">
                <th className="px-4 py-2 font-medium whitespace-nowrap">
                  {L('বাটন / অপশন', 'Button / Action', 'बटन / विकल्प', 'بٹن / آپشن')}
                </th>
                <th className="px-4 py-2 font-medium">
                  {L('কীভাবে ব্যবহার করবেন', 'How to Use', 'उपयोग कैसे करें', 'استعمال کا طریقہ')}
                </th>
                <th className="px-4 py-2 font-medium">
                  {L('কী সুবিধা / ভবিষ্যতে কী হবে', 'Benefit & Outcome', 'लाभ व परिणाम', 'فائدہ اور نتیجہ')}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {manual.buttons.map((row) => {
                const btn = pickManualButton(tab, row, lang);
                return (
                <tr key={row.buttonEn} className="align-top">
                  <td className="px-4 py-2 font-semibold text-slate-900 dark:text-white whitespace-nowrap">
                    {btn.button}
                  </td>
                  <td className="px-4 py-2 text-slate-600 dark:text-slate-300">
                    {btn.howTo}
                  </td>
                  <td className="px-4 py-2 text-emerald-700 dark:text-emerald-400">
                    {btn.benefit}
                  </td>
                </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

interface UserManualModalProps {
  open: boolean;
  initialTab: NavTab;
  lang: LangCode;
  isSuperAdmin: boolean;
  onClose: () => void;
  onNavigateTab?: (tab: NavTab) => void;
}

type ManualSection = 'overview' | 'tab_detail' | 'benefits';

export function UserManualModal({
  open,
  initialTab,
  lang,
  isSuperAdmin,
  onClose,
  onNavigateTab,
}: UserManualModalProps) {
  const L = makeL(lang);
  const [section, setSection] = useState<ManualSection>('overview');
  const [selectedTab, setSelectedTab] = useState<NavTab>(initialTab);
  const [search, setSearch] = useState('');

  useEffect(() => {
    if (open) {
      setSelectedTab(initialTab);
    }
  }, [open, initialTab]);

  const availableTabs = useMemo(
    () => TAB_ORDER.filter((id) => (id === 'super_admin' ? isSuperAdmin : true)),
    [isSuperAdmin]
  );

  const filteredOverview = useMemo(() => {
    const q = search.trim().toLowerCase();
    return availableTabs
      .map((id) => TAB_MANUALS[id])
      .filter((entry) => {
        if (!q) return true;
        const loc = pickTabManual(entry, lang);
        return (
          entry.titleBn.toLowerCase().includes(q) ||
          entry.titleEn.toLowerCase().includes(q) ||
          loc.title.toLowerCase().includes(q) ||
          entry.purposeBn.toLowerCase().includes(q) ||
          entry.purposeEn.toLowerCase().includes(q) ||
          loc.purpose.toLowerCase().includes(q) ||
          entry.howToAddBn.toLowerCase().includes(q) ||
          loc.howToAdd.toLowerCase().includes(q) ||
          entry.howToDeleteBn.toLowerCase().includes(q) ||
          loc.howToDelete.toLowerCase().includes(q) ||
          entry.benefitBn.toLowerCase().includes(q) ||
          loc.benefit.toLowerCase().includes(q) ||
          entry.buttons.some((b) => {
            const lb = pickManualButton(entry.id, b, lang);
            return (
              b.buttonBn.toLowerCase().includes(q) ||
              b.buttonEn.toLowerCase().includes(q) ||
              lb.button.toLowerCase().includes(q) ||
              b.benefitBn.toLowerCase().includes(q) ||
              lb.benefit.toLowerCase().includes(q)
            );
          })
        );
      });
  }, [availableTabs, search, lang]);

  const activeEntry = TAB_MANUALS[selectedTab] || TAB_MANUALS.dashboard;
  const activeLoc = pickTabManual(activeEntry, lang);

  if (!open) return null;

  return (
    <div className="no-print fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-6">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl w-full max-w-5xl max-h-[90vh] flex flex-col overflow-hidden shadow-xl">
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
          <div className="space-y-0.5 min-w-0">
            <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2">
              <BookOpen className="w-5 h-5 text-blue-600 dark:text-blue-400 shrink-0" />
              <span>
                {L(
                  'HishabDesk — সম্পূর্ণ ইউজার ম্যানুয়াল ও সুবিধা গাইড',
                  'HishabDesk — Complete User Manual & Benefits Guide',
                  'HishabDesk — संपूर्ण यूज़र मैनुअल और लाभ गाइड',
                  'HishabDesk — مکمل یوزر مینوئل اور فوائد گائیڈ'
                )}
              </span>
            </h2>
            <p className="text-xs text-slate-500">
              {L(
                'প্রতিটি ট্যাব কী কাজে লাগে, ডাটা কীভাবে এড ও ডিলিট করবেন এবং কোন বাটনে চাপলে ভবিষ্যতে কী সুবিধা পাবেন।',
                'What every tab does, how to add/edit/delete data, and the real business outcome of each action.',
                'हर टैब का काम, डेटा जोड़ना/हटाना और प्रत्येक बटन का व्यावसायिक लाभ।',
                'ہر ٹیب کا کام، ڈیٹا شامل/حذف کرنے کا طریقہ اور ہر بٹن کا کاروباری فائدہ۔'
              )}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
            aria-label="Close User Manual"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Multi-Language, Multi-Country & Multi-Origin Quick Guide */}
        <div className="px-5 py-3 bg-blue-50/70 dark:bg-blue-950/30 border-b border-blue-200/70 dark:border-blue-900/60 text-[11px] sm:text-xs text-blue-950 dark:text-blue-100 grid grid-cols-1 md:grid-cols-3 gap-2.5">
          <div>
            <strong>{L('৪ ভাষা ও RTL: ', '4 Languages & RTL: ', '4 भाषाएं व RTL: ', '4 زبانیں اور RTL: ')}</strong>
            <span>
              {L(
                'হেডার বা মেনু থেকে বাংলা, English, हिन्दी বা اردو (স্বয়ংক্রিয় RTL লেআউট) নির্বাচন করুন।',
                'Switch between Bangla, English, Hindi & Urdu (automatic RTL layout) from the top bar.',
                'ऊपर से বাংলা, English, हिन्दी या اردو (ऑटो RTL लेआउट) चुनें।',
                'اوپر سے বাংলা، English، हिन्दी یا اردو (خودکار RTL لے آؤٹ) منتخب کریں۔'
              )}
            </span>
          </div>
          <div>
            <strong>{L('দেশ ও মুদ্রা: ', 'Country & Currency: ', 'देश और मुद्रा: ', 'ملک اور کرنسی: ')}</strong>
            <span>
              {L(
                'Settings থেকে বাংলাদেশ (৳), ভারত (₹), পাকিস্তান (Rs), UAE (AED) ও পেমেন্ট মেথড (UPI/JazzCash/bKash) সেট করুন।',
                'Configure BD (৳), IN (₹), PK (Rs), UAE (AED) & local wallets (UPI/JazzCash/Easypaisa/bKash) in Settings.',
                'Settings में भारत (₹), बांग्लादेश (৳), पाकिस्तान (Rs), UAE (AED) और UPI/JazzCash/bKash सेट करें।',
                'Settings میں پاکستان (Rs)، بھارت (₹)، بنگلہ دیش (৳)، UAE (AED) اور JazzCash/Easypaisa/UPI سیٹ کریں۔'
              )}
            </span>
          </div>
          <div>
            <strong>{L('মাল্টি-অরিজিন ইমপোর্ট: ', 'Multi-Origin Imports: ', 'मल्टी-ऑरिजिन इम्पोर्ट: ', 'ملٹی اوریجن امپورٹ: ')}</strong>
            <span>
              {L(
                'শুধু চায়না নয় — ভারত, পাকিস্তান, UAE ও লোকাল সাপ্লায়ার থেকে যেকোনো কারেন্সিতে ল্যান্ডেড কস্ট হিসাব করুন।',
                'Track landed costs from China, India, Pakistan, UAE, or local suppliers in their native FX currencies.',
                'चीन के साथ-साथ भारत, पाकिस्तान, UAE और लोकल सप्लायर से विदेशी मुद्रा लैंडेड कॉस्ट ट्रैक करें।',
                'چین کے علاوہ بھارت، پاکستان، UAE اور لوکل سپلائرز سے اپنی کرنسی میں لینڈڈ کاسٹ ٹریک کریں۔'
              )}
            </span>
          </div>
        </div>

        {/* Section Switcher + Search */}
        <div className="px-5 py-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/50 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-800 rounded-lg text-xs font-medium">
            <button
              type="button"
              onClick={() => setSection('overview')}
              className={`px-3 py-1.5 rounded-md transition-colors whitespace-nowrap ${
                section === 'overview'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              {L('সব ট্যাবের টেবিল', 'All Tabs Table', 'सभी टैब तालिका', 'تمام ٹیبز ٹیبل')}
            </button>
            <button
              type="button"
              onClick={() => setSection('tab_detail')}
              className={`px-3 py-1.5 rounded-md transition-colors whitespace-nowrap ${
                section === 'tab_detail'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              {L('প্রতিটি বাটনের গাইড', 'Button-by-Button', 'बटन गाइड', 'ہر بٹن کی گائیڈ')}
            </button>
            <button
              type="button"
              onClick={() => setSection('benefits')}
              className={`px-3 py-1.5 rounded-md transition-colors whitespace-nowrap ${
                section === 'benefits'
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              {L('কী করলে কী সুবিধা?', 'What Happens Next?', 'आगे क्या होगा?', 'آگے کیا ہوگا؟')}
            </button>
          </div>

          {section === 'overview' && (
            <div className="relative flex-1 min-w-[200px] max-w-xs">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute start-2.5 top-1/2 -translate-y-1/2" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={L('ট্যাব বা বাটন খুঁজুন...', 'Search tabs or buttons...', 'टैब या बटन खोजें...', 'ٹیب یا بٹن تلاش کریں...')}
                className="w-full ps-8 pe-3 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg"
              />
            </div>
          )}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {section === 'overview' && (
            <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-xl">
              <table className="w-full text-xs border-collapse">
                <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500 border-b border-slate-200 dark:border-slate-800">
                  <tr className="text-start">
                    <th className="px-4 py-3 font-medium whitespace-nowrap">
                      {L('ট্যাবের নাম', 'Tab', 'टैब', 'ٹیب')}
                    </th>
                    <th className="px-4 py-3 font-medium">
                      {L('কী কাজে লাগে', 'Purpose', 'उद्देश्य', 'مقصد')}
                    </th>
                    <th className="px-4 py-3 font-medium">
                      {L('ডাটা কীভাবে এড করবেন', 'How to Add', 'कैसे जोड़ें', 'کیسے شامل کریں')}
                    </th>
                    <th className="px-4 py-3 font-medium">
                      {L('এডিট / ডিলিট নিয়ম', 'Edit / Delete', 'संपादन / हटाएं', 'ترمیم / حذف')}
                    </th>
                    <th className="px-4 py-3 font-medium">
                      {L('ভবিষ্যতের সুবিধা', 'Future Benefit', 'भविष्य का लाभ', 'مستقبل کا فائدہ')}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredOverview.map((entry) => {
                    const loc = pickTabManual(entry, lang);
                    return (
                    <tr
                      key={entry.id}
                      className="align-top hover:bg-slate-50/70 dark:hover:bg-slate-800/30"
                    >
                      <td className="px-4 py-3 whitespace-nowrap">
                        <div className="font-semibold text-slate-900 dark:text-white">
                          {loc.title}
                        </div>
                        <div className="flex items-center gap-2 mt-1 text-[11px]">
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedTab(entry.id);
                              setSection('tab_detail');
                            }}
                            className="text-blue-600 dark:text-blue-400 hover:underline font-medium"
                          >
                            {L('বাটন গাইড →', 'Buttons →', 'बटन गाइड →', 'بٹن گائیڈ ←')}
                          </button>
                          {onNavigateTab && (
                            <>
                              <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">·</span>
                              <button
                                type="button"
                                onClick={() => {
                                  onNavigateTab(entry.id);
                                  onClose();
                                }}
                                className="text-slate-500 hover:text-slate-900 dark:hover:text-white hover:underline"
                              >
                                {L('ট্যাবে যান', 'Open', 'खोलें', 'کھولیں')}
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-slate-600 dark:text-slate-300 min-w-[180px]">
                        {loc.purpose}
                      </td>
                      <td className="px-4 py-3 text-slate-600 dark:text-slate-300 min-w-[200px]">
                        {loc.howToAdd}
                      </td>
                      <td className="px-4 py-3 text-slate-600 dark:text-slate-300 min-w-[190px]">
                        {loc.howToDelete}
                      </td>
                      <td className="px-4 py-3 text-emerald-700 dark:text-emerald-400 min-w-[190px]">
                        {loc.benefit}
                      </td>
                    </tr>
                    );
                  })}
                  {filteredOverview.length === 0 && (
                    <tr>
                      <td colSpan={5} className="px-4 py-8 text-center text-slate-500">
                        {L('কোনো মিল পাওয়া যায়নি।', 'No matching entries found.', 'कोई मेल नहीं मिला।', 'کوئی نتیجہ نہیں ملا۔')}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}

          {section === 'tab_detail' && (
            <div className="space-y-4">
              <div className="flex flex-wrap gap-1.5">
                {availableTabs.map((id) => {
                  const m = TAB_MANUALS[id];
                  const active = selectedTab === id;
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setSelectedTab(id)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors ${
                        active
                          ? 'bg-blue-600 border-blue-600 text-white'
                          : 'bg-white dark:bg-slate-950 border-slate-200 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                      }`}
                    >
                      {pickTabManual(m, lang).title}
                    </button>
                  );
                })}
              </div>

              <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    {activeLoc.title}
                  </h3>
                  {onNavigateTab && (
                    <button
                      type="button"
                      onClick={() => {
                        onNavigateTab(activeEntry.id);
                        onClose();
                      }}
                      className="text-xs font-semibold text-blue-600 dark:text-blue-400 hover:underline"
                    >
                      {L('এই ট্যাবে যান →', 'Go to this tab →', 'इस टैब पर जाएं →', 'اس ٹیب پر جائیں ←')}
                    </button>
                  )}
                </div>
                <p className="text-slate-600 dark:text-slate-300">
                  <strong className="text-slate-900 dark:text-white">
                    {L('কাজ: ', 'Purpose: ', 'उद्देश्य: ', 'مقصد: ')}
                  </strong>
                  {activeLoc.purpose}
                </p>
                <p className="text-slate-600 dark:text-slate-300">
                  <strong className="text-slate-900 dark:text-white">
                    {L('ডাটা এড: ', 'How to Add: ', 'कैसे जोड़ें: ', 'کیسے شامل کریں: ')}
                  </strong>
                  {activeLoc.howToAdd}
                </p>
                <p className="text-slate-600 dark:text-slate-300">
                  <strong className="text-slate-900 dark:text-white">
                    {L('এডিট / ডিলিট: ', 'Edit / Delete: ', 'संपादन / हटाएं: ', 'ترمیم / حذف: ')}
                  </strong>
                  {activeLoc.howToDelete}
                </p>
                <p className="text-emerald-700 dark:text-emerald-400">
                  <strong>{L('সুবিধা: ', 'Benefit: ', 'लाभ: ', 'فائدہ: ')}</strong>
                  {activeLoc.benefit}
                </p>
              </div>

              <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-xl">
                <table className="w-full text-xs border-collapse">
                  <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500 border-b border-slate-200 dark:border-slate-800">
                    <tr className="text-start">
                      <th className="px-4 py-3 font-medium whitespace-nowrap">
                        {L('বাটন / অপশন', 'Button / Option', 'बटन / विकल्प', 'بٹن / آپشن')}
                      </th>
                      <th className="px-4 py-3 font-medium">
                        {L('কীভাবে ব্যবহার করবেন', 'How to Use', 'उपयोग कैसे करें', 'استعمال کا طریقہ')}
                      </th>
                      <th className="px-4 py-3 font-medium">
                        {L('কী সুবিধা / ভবিষ্যতে কী হবে', 'Benefit & Future Outcome', 'लाभ व परिणाम', 'فائدہ اور نتیجہ')}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {activeEntry.buttons.map((b) => {
                      const lb = pickManualButton(activeEntry.id, b, lang);
                      return (
                      <tr key={b.buttonEn} className="align-top">
                        <td className="px-4 py-3 font-semibold text-slate-900 dark:text-white whitespace-nowrap">
                          {lb.button}
                        </td>
                        <td className="px-4 py-3 text-slate-600 dark:text-slate-300">
                          {lb.howTo}
                        </td>
                        <td className="px-4 py-3 text-emerald-700 dark:text-emerald-400">
                          {lb.benefit}
                        </td>
                      </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {section === 'benefits' && (
            <div className="space-y-3">
              <p className="text-xs text-slate-600 dark:text-slate-400">
                {L(
                  'নিচের টেবিলে সহজ ভাষায় দেখুন—কোন কাজটি করলে সাথে সাথে কী হয় এবং ভবিষ্যতে আপনার ব্যবসার কী বড় সুবিধা পাবেন।',
                  'Clear overview of what happens right away and the long-term advantage of each workflow.',
                  'नीचे देखें कि प्रत्येक कार्य का तुरंत क्या परिणाम होता है और दीर्घकालिक लाभ क्या है।',
                  'نیچے دیکھیں کہ ہر عمل کا فوری نتیجہ اور طویل مدتی فائدہ کیا ہے۔'
                )}
              </p>
              <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-xl">
                <table className="w-full text-xs border-collapse">
                  <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500 border-b border-slate-200 dark:border-slate-800">
                    <tr className="text-start">
                      <th className="px-4 py-3 font-medium whitespace-nowrap">
                        {L('আপনি কী করবেন?', 'Action', 'कार्य', 'عمل')}
                      </th>
                      <th className="px-4 py-3 font-medium">
                        {L('সাথে সাথে কী হবে?', 'Immediate Result', 'तुरंत परिणाम', 'فوری نتیجہ')}
                      </th>
                      <th className="px-4 py-3 font-medium">
                        {L('ভবিষ্যতে কী সুবিধা পাবেন?', 'Long-Term Benefit', 'दीर्घकालिक लाभ', 'طویل مدتی فائدہ')}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {WORKFLOW_OUTCOMES.map((row) => {
                      const lr = pickWorkflowRow(row, lang);
                      return (
                      <tr key={row.actionEn} className="align-top">
                        <td className="px-4 py-3 font-semibold text-slate-900 dark:text-white min-w-[180px]">
                          {lr.action}
                        </td>
                        <td className="px-4 py-3 text-slate-600 dark:text-slate-300 min-w-[220px]">
                          {lr.immediate}
                        </td>
                        <td className="px-4 py-3 text-emerald-700 dark:text-emerald-400 min-w-[250px]">
                          {lr.futureBenefit}
                        </td>
                      </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
