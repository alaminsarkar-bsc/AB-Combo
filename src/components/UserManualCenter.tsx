import { BookOpen, ChevronDown, ChevronUp, EyeOff, Search, Table2, X } from 'lucide-react';
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { TAB_MANUALS, TAB_ORDER, WORKFLOW_OUTCOMES } from '../config/userManual';
import type { NavTab } from '../pages/DashboardPage';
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
  const manual = TAB_MANUALS[tab];

  if (!showGuide || !manual) return null;

  return (
    <section
      aria-label={lang === 'bn' ? 'ট্যাব ব্যবহার গাইড' : 'Tab Usage Guide'}
      className="no-print mb-3 rounded-xl bg-slate-50/90 dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800 overflow-hidden"
    >
      <div className="px-3 sm:px-4 py-2 sm:py-2.5 flex items-center justify-between gap-2">
        <div className="min-w-0 flex-1 flex items-center gap-2 text-xs">
          <BookOpen className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400 shrink-0" />
          <div className="min-w-0 truncate">
            <span className="font-semibold text-slate-900 dark:text-white">
              {lang === 'bn' ? `${manual.titleBn} গাইড` : `${manual.titleEn} Guide`}
            </span>
            <span aria-hidden="true" className="hidden sm:inline mx-1.5 text-slate-300 dark:text-slate-700">·</span>
            <span className="hidden sm:inline text-slate-600 dark:text-slate-300">
              {lang === 'bn' ? manual.oneLineBn : manual.oneLineEn}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setDetailsOpen((v) => !v)}
            className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <span>{detailsOpen ? (lang === 'bn' ? 'কম' : 'Less') : (lang === 'bn' ? 'বিস্তারিত' : 'Tips')}</span>
            {detailsOpen ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
          </button>

          <button
            type="button"
            onClick={() => setTableOpen((v) => !v)}
            className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
          >
            <Table2 className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
            <span>
              {lang === 'bn'
                ? `বাটন গাইড (${manual.buttons.length})`
                : `Buttons (${manual.buttons.length})`}
            </span>
            {tableOpen ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>

          <button
            type="button"
            onClick={() => onOpenFullManual(tab)}
            title={lang === 'bn' ? 'পূর্ণাঙ্গ ম্যানুয়াল' : 'Full Manual'}
            aria-label={lang === 'bn' ? 'পূর্ণাঙ্গ ম্যানুয়াল' : 'Full Manual'}
            className="inline-flex items-center gap-1 px-2 sm:px-2.5 py-1 text-[11px] font-medium rounded-lg bg-slate-900 dark:bg-blue-600 text-white hover:opacity-90 whitespace-nowrap"
          >
            <BookOpen className="w-3 h-3 sm:w-3.5 sm:h-3.5 shrink-0" />
            <span className="hidden sm:inline">{lang === 'bn' ? 'ম্যানুয়াল' : 'Manual'}</span>
          </button>

          <button
            type="button"
            onClick={onHideGuide}
            title={lang === 'bn' ? 'গাইড লুকান (হেডার থেকে আবার চালু করতে পারবেন)' : 'Hide guides'}
            aria-label={lang === 'bn' ? 'গাইড লুকান' : 'Hide guides'}
            className="inline-flex items-center justify-center p-1 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded-lg hover:bg-slate-200/60 dark:hover:bg-slate-800"
          >
            <EyeOff className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {detailsOpen && (
        <div className="px-3 sm:px-4 pb-3 pt-1 border-t border-slate-200/80 dark:border-slate-800 space-y-2">
          <p className="sm:hidden text-[11px] text-slate-600 dark:text-slate-300">
            {lang === 'bn' ? manual.oneLineBn : manual.oneLineEn}
          </p>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-x-4 gap-y-1.5 text-[11px] leading-relaxed text-slate-600 dark:text-slate-400">
            <div>
              <strong className="text-slate-800 dark:text-slate-200">
                {lang === 'bn' ? 'কীভাবে এড করবেন: ' : 'How to Add: '}
              </strong>
              <span>{lang === 'bn' ? manual.howToAddBn : manual.howToAddEn}</span>
            </div>
            <div>
              <strong className="text-slate-800 dark:text-slate-200">
                {lang === 'bn' ? 'এডিট / ডিলিট: ' : 'Edit / Delete: '}
              </strong>
              <span>{lang === 'bn' ? manual.howToDeleteBn : manual.howToDeleteEn}</span>
            </div>
            <div>
              <strong className="text-emerald-700 dark:text-emerald-400">
                {lang === 'bn' ? 'সুবিধা / ভবিষ্যতে কী হবে: ' : 'Benefit: '}
              </strong>
              <span>{lang === 'bn' ? manual.benefitBn : manual.benefitEn}</span>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setTableOpen((v) => !v)}
            className="sm:hidden inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-200"
          >
            <Table2 className="w-3.5 h-3.5 text-blue-600 dark:text-blue-400" />
            <span>
              {lang === 'bn'
                ? `বাটন গাইড (${manual.buttons.length})`
                : `Buttons (${manual.buttons.length})`}
            </span>
            {tableOpen ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
          </button>
        </div>
      )}

      {tableOpen && (
        <div className="border-t border-slate-200 dark:border-slate-800 overflow-x-auto bg-white dark:bg-slate-950/60">
          <table className="w-full text-[11px] border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-left text-slate-500 dark:text-slate-400 bg-slate-50/70 dark:bg-slate-900/50">
                <th className="px-4 py-2 font-medium whitespace-nowrap">
                  {lang === 'bn' ? 'বাটন / অপশন' : 'Button / Action'}
                </th>
                <th className="px-4 py-2 font-medium">
                  {lang === 'bn' ? 'কীভাবে ব্যবহার করবেন' : 'How to Use'}
                </th>
                <th className="px-4 py-2 font-medium">
                  {lang === 'bn' ? 'কী সুবিধা / ভবিষ্যতে কী হবে' : 'Benefit & Outcome'}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {manual.buttons.map((row) => (
                <tr key={row.buttonEn} className="align-top">
                  <td className="px-4 py-2 font-semibold text-slate-900 dark:text-white whitespace-nowrap">
                    {lang === 'bn' ? row.buttonBn : row.buttonEn}
                  </td>
                  <td className="px-4 py-2 text-slate-600 dark:text-slate-300">
                    {lang === 'bn' ? row.howToBn : row.howToEn}
                  </td>
                  <td className="px-4 py-2 text-emerald-700 dark:text-emerald-400">
                    {lang === 'bn' ? row.benefitBn : row.benefitEn}
                  </td>
                </tr>
              ))}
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
        return (
          entry.titleBn.toLowerCase().includes(q) ||
          entry.titleEn.toLowerCase().includes(q) ||
          entry.purposeBn.toLowerCase().includes(q) ||
          entry.purposeEn.toLowerCase().includes(q) ||
          entry.howToAddBn.toLowerCase().includes(q) ||
          entry.howToDeleteBn.toLowerCase().includes(q) ||
          entry.benefitBn.toLowerCase().includes(q) ||
          entry.buttons.some(
            (b) =>
              b.buttonBn.toLowerCase().includes(q) ||
              b.buttonEn.toLowerCase().includes(q) ||
              b.benefitBn.toLowerCase().includes(q)
          )
        );
      });
  }, [availableTabs, search]);

  const activeEntry = TAB_MANUALS[selectedTab] || TAB_MANUALS.dashboard;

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
                {lang === 'bn'
                  ? 'HishabDesk — সম্পূর্ণ ইউজার ম্যানুয়াল ও সুবিধা গাইড'
                  : 'HishabDesk — Complete User Manual & Benefits Guide'}
              </span>
            </h2>
            <p className="text-xs text-slate-500">
              {lang === 'bn'
                ? 'প্রতিটি ট্যাব কী কাজে লাগে, ডাটা কীভাবে এড ও ডিলিট করবেন এবং কোন বাটনে চাপলে ভবিষ্যতে কী সুবিধা পাবেন।'
                : 'What every tab does, how to add/edit/delete data, and the real business outcome of each action.'}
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
              {lang === 'bn' ? 'সব ট্যাবের টেবিল' : 'All Tabs Table'}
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
              {lang === 'bn' ? 'প্রতিটি বাটনের গাইড' : 'Button-by-Button'}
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
              {lang === 'bn' ? 'কী করলে কী সুবিধা?' : 'What Happens Next?'}
            </button>
          </div>

          {section === 'overview' && (
            <div className="relative flex-1 min-w-[200px] max-w-xs">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={lang === 'bn' ? 'ট্যাব বা বাটন খুঁজুন...' : 'Search tabs or buttons...'}
                className="w-full pl-8 pr-3 py-1.5 text-xs bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg"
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
                  <tr className="text-left">
                    <th className="px-4 py-3 font-medium whitespace-nowrap">
                      {lang === 'bn' ? 'ট্যাবের নাম' : 'Tab'}
                    </th>
                    <th className="px-4 py-3 font-medium">
                      {lang === 'bn' ? 'কী কাজে লাগে' : 'Purpose'}
                    </th>
                    <th className="px-4 py-3 font-medium">
                      {lang === 'bn' ? 'ডাটা কীভাবে এড করবেন' : 'How to Add'}
                    </th>
                    <th className="px-4 py-3 font-medium">
                      {lang === 'bn' ? 'এডিট / ডিলিট নিয়ম' : 'Edit / Delete'}
                    </th>
                    <th className="px-4 py-3 font-medium">
                      {lang === 'bn' ? 'ভবিষ্যতের সুবিধা' : 'Future Benefit'}
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {filteredOverview.map((entry) => (
                    <tr
                      key={entry.id}
                      className="align-top hover:bg-slate-50/70 dark:hover:bg-slate-800/30"
                    >
                      <td className="px-4 py-3 whitespace-nowrap">
                        <div className="font-semibold text-slate-900 dark:text-white">
                          {lang === 'bn' ? entry.titleBn : entry.titleEn}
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
                            {lang === 'bn' ? 'বাটন গাইড →' : 'Buttons →'}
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
                                {lang === 'bn' ? 'ট্যাবে যান' : 'Open'}
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-slate-600 dark:text-slate-300 min-w-[180px]">
                        {lang === 'bn' ? entry.purposeBn : entry.purposeEn}
                      </td>
                      <td className="px-4 py-3 text-slate-600 dark:text-slate-300 min-w-[200px]">
                        {lang === 'bn' ? entry.howToAddBn : entry.howToAddEn}
                      </td>
                      <td className="px-4 py-3 text-slate-600 dark:text-slate-300 min-w-[190px]">
                        {lang === 'bn' ? entry.howToDeleteBn : entry.howToDeleteEn}
                      </td>
                      <td className="px-4 py-3 text-emerald-700 dark:text-emerald-400 min-w-[190px]">
                        {lang === 'bn' ? entry.benefitBn : entry.benefitEn}
                      </td>
                    </tr>
                  ))}
                  {filteredOverview.length === 0 && (
                    <tr>
                      <td colSpan={5} className="px-4 py-8 text-center text-slate-500">
                        {lang === 'bn' ? 'কোনো মিল পাওয়া যায়নি।' : 'No matching entries found.'}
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
                      {lang === 'bn' ? m.titleBn : m.titleEn}
                    </button>
                  );
                })}
              </div>

              <div className="p-4 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                    {lang === 'bn' ? activeEntry.titleBn : activeEntry.titleEn}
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
                      {lang === 'bn' ? 'এই ট্যাবে যান →' : 'Go to this tab →'}
                    </button>
                  )}
                </div>
                <p className="text-slate-600 dark:text-slate-300">
                  <strong className="text-slate-900 dark:text-white">
                    {lang === 'bn' ? 'কাজ: ' : 'Purpose: '}
                  </strong>
                  {lang === 'bn' ? activeEntry.purposeBn : activeEntry.purposeEn}
                </p>
                <p className="text-slate-600 dark:text-slate-300">
                  <strong className="text-slate-900 dark:text-white">
                    {lang === 'bn' ? 'ডাটা এড: ' : 'How to Add: '}
                  </strong>
                  {lang === 'bn' ? activeEntry.howToAddBn : activeEntry.howToAddEn}
                </p>
                <p className="text-slate-600 dark:text-slate-300">
                  <strong className="text-slate-900 dark:text-white">
                    {lang === 'bn' ? 'এডিট / ডিলিট: ' : 'Edit / Delete: '}
                  </strong>
                  {lang === 'bn' ? activeEntry.howToDeleteBn : activeEntry.howToDeleteEn}
                </p>
                <p className="text-emerald-700 dark:text-emerald-400">
                  <strong>{lang === 'bn' ? 'সুবিধা: ' : 'Benefit: '}</strong>
                  {lang === 'bn' ? activeEntry.benefitBn : activeEntry.benefitEn}
                </p>
              </div>

              <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-xl">
                <table className="w-full text-xs border-collapse">
                  <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500 border-b border-slate-200 dark:border-slate-800">
                    <tr className="text-left">
                      <th className="px-4 py-3 font-medium whitespace-nowrap">
                        {lang === 'bn' ? 'বাটন / অপশন' : 'Button / Option'}
                      </th>
                      <th className="px-4 py-3 font-medium">
                        {lang === 'bn' ? 'কীভাবে ব্যবহার করবেন' : 'How to Use'}
                      </th>
                      <th className="px-4 py-3 font-medium">
                        {lang === 'bn' ? 'কী সুবিধা / ভবিষ্যতে কী হবে' : 'Benefit & Future Outcome'}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {activeEntry.buttons.map((b) => (
                      <tr key={b.buttonEn} className="align-top">
                        <td className="px-4 py-3 font-semibold text-slate-900 dark:text-white whitespace-nowrap">
                          {lang === 'bn' ? b.buttonBn : b.buttonEn}
                        </td>
                        <td className="px-4 py-3 text-slate-600 dark:text-slate-300">
                          {lang === 'bn' ? b.howToBn : b.howToEn}
                        </td>
                        <td className="px-4 py-3 text-emerald-700 dark:text-emerald-400">
                          {lang === 'bn' ? b.benefitBn : b.benefitEn}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {section === 'benefits' && (
            <div className="space-y-3">
              <p className="text-xs text-slate-600 dark:text-slate-400">
                {lang === 'bn'
                  ? 'নিচের টেবিলে সহজ ভাষায় দেখুন—কোন কাজটি করলে সাথে সাথে কী হয় এবং ভবিষ্যতে আপনার ব্যবসার কী বড় সুবিধা পাবেন।'
                  : 'Clear overview of what happens right away and the long-term advantage of each workflow.'}
              </p>
              <div className="overflow-x-auto border border-slate-200 dark:border-slate-800 rounded-xl">
                <table className="w-full text-xs border-collapse">
                  <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500 border-b border-slate-200 dark:border-slate-800">
                    <tr className="text-left">
                      <th className="px-4 py-3 font-medium whitespace-nowrap">
                        {lang === 'bn' ? 'আপনি কী করবেন?' : 'Action'}
                      </th>
                      <th className="px-4 py-3 font-medium">
                        {lang === 'bn' ? 'সাথে সাথে কী হবে?' : 'Immediate Result'}
                      </th>
                      <th className="px-4 py-3 font-medium">
                        {lang === 'bn' ? 'ভবিষ্যতে কী সুবিধা পাবেন?' : 'Long-Term Benefit'}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {WORKFLOW_OUTCOMES.map((row) => (
                      <tr key={row.actionEn} className="align-top">
                        <td className="px-4 py-3 font-semibold text-slate-900 dark:text-white min-w-[180px]">
                          {lang === 'bn' ? row.actionBn : row.actionEn}
                        </td>
                        <td className="px-4 py-3 text-slate-600 dark:text-slate-300 min-w-[220px]">
                          {lang === 'bn' ? row.immediateBn : row.immediateEn}
                        </td>
                        <td className="px-4 py-3 text-emerald-700 dark:text-emerald-400 min-w-[250px]">
                          {lang === 'bn' ? row.futureBenefitBn : row.futureBenefitEn}
                        </td>
                      </tr>
                    ))}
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
