import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  Edit3,
  Plus,
  Trash2,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { makeL } from '../i18n';
import {
  deleteRecurringExpense,
  payRecurringExpenseNow,
  saveRecurringExpense,
} from '../services/erpService';
import type {
  LangCode,
  LedgerPaymentMethod,
  RecurringExpense,
  RecurringFrequency,
} from '../types';
import { formatBdt } from '../utils/format';
import { formatUserError } from '../utils/friendlyError';

const PAYMENT_METHODS: LedgerPaymentMethod[] = [
  'Cash',
  'bKash',
  'Nagad',
  'Rocket',
  'Bank Transfer',
  'UPI',
  'JazzCash',
  'Easypaisa',
];

const DEFAULT_CATEGORIES = [
  'Shop Rent',
  'Electricity Bill',
  'Internet / WiFi',
  'Staff Salary',
  'Security / Guard',
  'Software / Hosting',
  'Cleaning / Maintenance',
  'Conveyance',
  'Other Fixed Bill',
];

function getTodayStr(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function daysDiffFromToday(dateStr: string): number {
  if (!dateStr) return 999;
  const [y, m, d] = dateStr.split('-').map(Number);
  if (!y || !m || !d) return 999;
  const target = new Date(y, m - 1, d);
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  return Math.round((target.getTime() - today.getTime()) / (1000 * 60 * 60 * 24));
}

interface RecurringExpensesPanelProps {
  lang: LangCode;
  orgId: string;
  uid: string;
  userName: string;
  recurringExpenses: RecurringExpense[];
  onRefresh: () => Promise<void>;
}

export function RecurringExpensesPanel({
  lang,
  orgId,
  uid,
  userName,
  recurringExpenses,
  onRefresh,
}: RecurringExpensesPanelProps) {
  const L = makeL(lang);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState(DEFAULT_CATEGORIES[0]);
  const [amount, setAmount] = useState<number>(0);
  const [paymentMethod, setPaymentMethod] = useState<LedgerPaymentMethod>('Cash');
  const [frequency, setFrequency] = useState<RecurringFrequency>('monthly');
  const [nextDueDate, setNextDueDate] = useState(getTodayStr());
  const [notes, setNotes] = useState('');
  const [active, setActive] = useState(true);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState('');
  const [msg, setMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const summary = useMemo(() => {
    let overdue = 0;
    let dueSoon = 0;
    let monthlyTotal = 0;
    recurringExpenses.forEach((e) => {
      if (!e.active) return;
      const diff = daysDiffFromToday(e.nextDueDate);
      if (diff < 0) overdue += 1;
      else if (diff <= 7) dueSoon += 1;
      if (e.frequency === 'weekly') monthlyTotal += e.amount * 4.33;
      else if (e.frequency === 'yearly') monthlyTotal += e.amount / 12;
      else monthlyTotal += e.amount;
    });
    return { overdue, dueSoon, monthlyTotal: Math.round(monthlyTotal) };
  }, [recurringExpenses]);

  const sorted = useMemo(
    () =>
      [...recurringExpenses].sort((a, b) => {
        if (a.active !== b.active) return a.active ? -1 : 1;
        return (a.nextDueDate || '').localeCompare(b.nextDueDate || '');
      }),
    [recurringExpenses]
  );

  const resetForm = () => {
    setEditingId(null);
    setTitle('');
    setCategory(DEFAULT_CATEGORIES[0]);
    setAmount(0);
    setPaymentMethod('Cash');
    setFrequency('monthly');
    setNextDueDate(getTodayStr());
    setNotes('');
    setActive(true);
  };

  const startEdit = (e: RecurringExpense) => {
    setEditingId(e.id);
    setTitle(e.title);
    setCategory(e.category);
    setAmount(e.amount);
    setPaymentMethod(e.paymentMethod);
    setFrequency(e.frequency);
    setNextDueDate(e.nextDueDate);
    setNotes(e.notes || '');
    setActive(e.active);
    setMsg(null);
  };

  const handleSave = async (ev: React.FormEvent) => {
    ev.preventDefault();
    if (!title.trim() || amount <= 0) return;
    setSaving(true);
    setMsg(null);
    try {
      await saveRecurringExpense(
        orgId,
        {
          title: title.trim(),
          category: category.trim() || 'Other Fixed Bill',
          amount,
          paymentMethod,
          frequency,
          nextDueDate,
          active,
          notes: notes.trim(),
          createdBy: uid,
        },
        editingId || undefined
      );
      resetForm();
      setMsg({
        type: 'ok',
        text: L('পুনরাবৃত্ত খরচ সেভ হয়েছে।', 'Recurring bill saved.', 'बिल सेव हो गया।', 'بل محفوظ ہو گیا۔'),
      });
      await onRefresh();
    } catch (err) {
      setMsg({ type: 'err', text: formatUserError(err, lang) });
    } finally {
      setSaving(false);
    }
  };

  const handlePayNow = async (exp: RecurringExpense) => {
    setBusyId(exp.id);
    setMsg(null);
    try {
      const nextDue = await payRecurringExpenseNow({ orgId, uid, userName, expense: exp });
      setMsg({
        type: 'ok',
        text: L(
          `"${exp.title}" (${formatBdt(exp.amount)}) ক্যাশবুকে এন্ট্রি হয়েছে! পরবর্তী তারিখ: ${nextDue}`,
          `Recorded "${exp.title}" (${formatBdt(exp.amount)}) in Cashbook! Next due: ${nextDue}`,
          `कैशबुक में दर्ज! अगली तिथि: ${nextDue}`,
          `کیش بک میں درج! اگلی تاریخ: ${nextDue}`
        ),
      });
      await onRefresh();
    } catch (err) {
      setMsg({ type: 'err', text: formatUserError(err, lang) });
    } finally {
      setBusyId('');
    }
  };

  const handleDelete = async (exp: RecurringExpense) => {
    setBusyId(exp.id);
    setMsg(null);
    try {
      await deleteRecurringExpense(exp.id);
      if (editingId === exp.id) resetForm();
      await onRefresh();
    } catch (err) {
      setMsg({ type: 'err', text: formatUserError(err, lang) });
    } finally {
      setBusyId('');
    }
  };

  return (
    <div className="space-y-4">
      {/* Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <div className="text-[11px] font-medium text-slate-500">
            {L('মেয়াদোত্তীর্ণ বিল (Overdue)', 'Overdue Bills', 'अतिदेय बिल', 'تاخیر شدہ بل')}
          </div>
          <div className={`text-2xl font-bold mt-1 tabular-nums ${summary.overdue > 0 ? 'text-red-600' : 'text-slate-900 dark:text-white'}`}>
            {summary.overdue}
          </div>
        </div>
        <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <div className="text-[11px] font-medium text-slate-500">
            {L('আগামী ৭ দিনে দেয়', 'Due Within 7 Days', '7 दिनों में देय', '7 دن میں واجب الادا')}
          </div>
          <div className={`text-2xl font-bold mt-1 tabular-nums ${summary.dueSoon > 0 ? 'text-amber-600' : 'text-slate-900 dark:text-white'}`}>
            {summary.dueSoon}
          </div>
        </div>
        <div className="p-4 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800">
          <div className="text-[11px] font-medium text-slate-500">
            {L('আনুমানিক মাসিক ফিক্সড খরচ', 'Est. Monthly Fixed Overhead', 'मासिक निश्चित खर्च', 'ماہانہ مقررہ اخراجات')}
          </div>
          <div className="text-2xl font-bold mt-1 tabular-nums text-blue-600 dark:text-blue-400">
            {formatBdt(summary.monthlyTotal)}
          </div>
        </div>
      </div>

      {/* Add / Edit Form */}
      <form
        onSubmit={handleSave}
        className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3"
      >
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
            <CalendarClock className="w-4 h-4 text-blue-600" />
            {editingId
              ? L('রিমাইন্ডার আপডেট করুন', 'Edit Recurring Bill', 'बिल संपादित करें', 'بل میں ترمیم')
              : L('নতুন পুনরাবৃত্ত খরচ (ভাড়া / বিল / বেতন)', 'Add Recurring Bill / Reminder', 'नया नियमित खर्च जोड़ें', 'نیا ماہانہ بل شامل کریں')}
          </h3>
          {editingId && (
            <button
              type="button"
              onClick={resetForm}
              className="text-xs text-slate-500 hover:text-slate-900 dark:hover:text-white underline"
            >
              {L('বাতিল', 'Cancel', 'रद्द', 'منسوخ')}
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs">
          <input
            type="text"
            required
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder={L('নাম (যেমন: দোকান ভাড়া)', 'Title (e.g. Shop Rent)', 'नाम (जैसे दुकान किराया)', 'نام (مثلاً دکان کا کرایہ)')}
            className="px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
          />
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
          >
            {DEFAULT_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
          <input
            type="number"
            min={1}
            required
            value={amount || ''}
            onChange={(e) => setAmount(Number(e.target.value) || 0)}
            placeholder={L('টাকার পরিমাণ', 'Amount', 'राशि', 'رقم')}
            className="px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950 tabular-nums"
          />
          <select
            value={frequency}
            onChange={(e) => setFrequency(e.target.value as RecurringFrequency)}
            className="px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
          >
            <option value="monthly">{L('মাসিক (Monthly)', 'Monthly', 'मासिक', 'ماہانہ')}</option>
            <option value="weekly">{L('সাপ্তাহিক (Weekly)', 'Weekly', 'साप्ताहिक', 'ہفتہ وار')}</option>
            <option value="yearly">{L('বার্ষিক (Yearly)', 'Yearly', 'वार्षिक', 'سالانہ')}</option>
          </select>
          <select
            value={paymentMethod}
            onChange={(e) => setPaymentMethod(e.target.value as LedgerPaymentMethod)}
            className="px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
          >
            {PAYMENT_METHODS.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
          <input
            type="date"
            required
            value={nextDueDate}
            onChange={(e) => setNextDueDate(e.target.value)}
            className="px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
          />
          <input
            type="text"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder={L('মন্তব্য / বিল অ্যাকাউন্ট নং', 'Notes / Meter No', 'नोट्स', 'نوٹس')}
            className="px-3 py-2 border border-slate-200 dark:border-slate-700 rounded-lg bg-slate-50 dark:bg-slate-950"
          />
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white font-semibold rounded-lg disabled:opacity-50"
          >
            <Plus className="w-3.5 h-3.5" />
            {saving
              ? L('সেভ হচ্ছে...', 'Saving...', 'सेव...', 'محفوظ...')
              : editingId
                ? L('আপডেট করুন', 'Update', 'अपडेट', 'اپ ڈیٹ')
                : L('সেভ করুন', 'Save Bill', 'सेव करें', 'محفوظ کریں')}
          </button>
        </div>

        <p className="text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
          {L('নাম, ধরন, টাকা ও পরবর্তী তারিখ আবশ্যক — সময় হলে অটো অ্যালার্ট দেখাবে। মন্তব্য/মিটার নং ঐচ্ছিক।', 'Title, category, amount & next due date are required for reminders. Notes are optional.')}
        </p>

        <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400">
          <input
            type="checkbox"
            checked={active}
            onChange={(e) => setActive(e.target.checked)}
          />
          {L('অ্যালার্ট চালু রাখুন', 'Active reminder', 'अलर्ट चालू रखें', 'الرٹ فعال رکھیں')}
        </label>
      </form>

      {msg && (
        <div
          className={`p-3 rounded-xl border text-xs font-medium flex items-center gap-2 ${
            msg.type === 'ok'
              ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-900 text-emerald-800 dark:text-emerald-300'
              : 'bg-red-50 dark:bg-red-950/30 border-red-200 dark:border-red-900 text-red-800 dark:text-red-300'
          }`}
        >
          {msg.type === 'ok' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          ) : (
            <AlertTriangle className="w-4 h-4 shrink-0" />
          )}
          <span>{msg.text}</span>
        </div>
      )}

      {/* List */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        {sorted.length === 0 ? (
          <div className="p-10 text-center text-xs text-slate-500">
            {L(
              'কোনো পুনরাবৃত্ত খরচ সেট করা নেই। দোকান ভাড়া, বিদ্যুৎ বিল বা ইন্টারনেট বিল যোগ করে রাখুন।',
              'No recurring bills yet. Add shop rent, electricity, internet, or salaries above.',
              'कोई नियमित खर्च नहीं है।',
              'کوئی ماہانہ بل شامل نہیں ہے۔'
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 dark:bg-slate-950 text-slate-500 border-b border-slate-200 dark:border-slate-800">
                <tr>
                  <th className="px-4 py-2.5 text-start">{L('খরচের নাম', 'Bill / Category', 'बिल', 'بل')}</th>
                  <th className="px-4 py-2.5 text-start">{L('সময়কাল', 'Cycle', 'चक्र', 'مدت')}</th>
                  <th className="px-4 py-2.5 text-start">{L('পরবর্তী তারিখ', 'Next Due', 'अगली तिथि', 'اگلی تاریخ')}</th>
                  <th className="px-4 py-2.5 text-end">{L('পরিমাণ', 'Amount', 'राशि', 'رقم')}</th>
                  <th className="px-4 py-2.5 text-end">{L('অ্যাকশন', 'Actions', 'कार्रवाई', 'عمل')}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {sorted.map((exp) => {
                  const diff = daysDiffFromToday(exp.nextDueDate);
                  const isOverdue = exp.active && diff < 0;
                  const isSoon = exp.active && diff >= 0 && diff <= 7;
                  return (
                    <tr
                      key={exp.id}
                      className={`${!exp.active ? 'opacity-55' : ''} ${
                        isOverdue ? 'bg-red-50/40 dark:bg-red-950/15' : isSoon ? 'bg-amber-50/40 dark:bg-amber-950/15' : ''
                      }`}
                    >
                      <td className="px-4 py-2.5">
                        <div className="font-semibold text-slate-900 dark:text-white">{exp.title}</div>
                        <div className="text-[11px] text-slate-500">
                          {exp.category} · {exp.paymentMethod}
                          {exp.lastPaidDate ? ` · Last: ${exp.lastPaidDate}` : ''}
                        </div>
                      </td>
                      <td className="px-4 py-2.5 capitalize">{exp.frequency}</td>
                      <td className="px-4 py-2.5">
                        <div className="font-medium tabular-nums">{exp.nextDueDate}</div>
                        {exp.active && (
                          <div
                            className={`text-[10px] font-semibold ${
                              isOverdue
                                ? 'text-red-600'
                                : isSoon
                                  ? 'text-amber-600'
                                  : 'text-slate-400'
                            }`}
                          >
                            {isOverdue
                              ? L(`${Math.abs(diff)} দিন ওভারডিউ`, `${Math.abs(diff)}d overdue`, `${Math.abs(diff)} दिन विलंबित`, `${Math.abs(diff)} دن تاخیر`)
                              : diff === 0
                                ? L('আজই দেয়!', 'Due today!', 'आज देय!', 'آج واجب الادا!')
                                : L(`${diff} দিন বাকি`, `In ${diff}d`, `${diff} दिन बाद`, `${diff} دن باقی`)}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-2.5 text-end font-semibold tabular-nums">
                        {formatBdt(exp.amount)}
                      </td>
                      <td className="px-4 py-2.5 text-end">
                        <div className="inline-flex items-center gap-1.5">
                          <button
                            type="button"
                            disabled={busyId === exp.id}
                            onClick={() => handlePayNow(exp)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold rounded-lg disabled:opacity-50 whitespace-nowrap"
                          >
                            <CheckCircle2 className="w-3 h-3" />
                            {L('পে ও রেকর্ড', 'Pay & Record', 'भुगतान दर्ज', 'ادائیگی درج')}
                          </button>
                          <button
                            type="button"
                            onClick={() => startEdit(exp)}
                            className="p-1.5 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"
                            title="Edit"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={busyId === exp.id}
                            onClick={() => handleDelete(exp)}
                            className="p-1.5 border border-red-200 dark:border-red-900 text-red-600 rounded-lg hover:bg-red-50 dark:hover:bg-red-950/40 disabled:opacity-50"
                            title="Delete"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
