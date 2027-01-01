import {
  CheckCircle2,
  Clock,
  Download,
  LogIn,
  LogOut,
  Save,
  Target,
  Trash2,
  UserCheck,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { makeL } from '../i18n';
import {
  deleteStaffAttendance,
  recordStaffPayroll,
  tsMillis,
  upsertStaffAttendance,
  upsertStaffTarget,
} from '../services/erpService';
import type {
  AttendanceStatus,
  LangCode,
  SaleMemo,
  StaffAttendance,
  StaffTarget,
  UserProfile,
} from '../types';
import { exportCsvFile, formatBdt } from '../utils/format';
import { formatUserError } from '../utils/friendlyError';

interface StaffAttendancePanelProps {
  lang: LangCode;
  isAdminView: boolean;
  orgId: string;
  uid: string;
  userName: string;
  staffUsers: UserProfile[];
  sales: SaleMemo[];
  attendances: StaffAttendance[];
  targets: StaffTarget[];
  onRefresh: () => Promise<void>;
}

const STATUS_LABELS: Record<AttendanceStatus, { label: string; cls: string }> = {
  present: {
    label: 'Present',
    cls: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800',
  },
  late: {
    label: 'Late',
    cls: 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-800',
  },
  half_day: {
    label: 'Half Day',
    cls: 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/40 dark:text-blue-300 dark:border-blue-800',
  },
  absent: {
    label: 'Absent',
    cls: 'bg-red-50 text-red-700 border-red-200 dark:bg-red-950/40 dark:text-red-300 dark:border-red-800',
  },
  leave: {
    label: 'Leave',
    cls: 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
  },
};

function currentHHMM(): string {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function getSaleNet(s: SaleMemo): number {
  return (
    (s.subtotal || 0) -
    (s.discount || 0) -
    (s.loyaltyDiscountAmount || 0) +
    (s.courierCharge || 0) +
    (s.vatAmount || 0)
  );
}

export function StaffAttendancePanel({
  lang,
  isAdminView,
  orgId,
  uid,
  userName,
  staffUsers,
  sales,
  attendances,
  targets,
  onRefresh,
}: StaffAttendancePanelProps) {
  const L = makeL(lang);
  const todayStr = new Date().toISOString().slice(0, 10);
  const [selectedDate, setSelectedDate] = useState(todayStr);
  const [selectedMonth, setSelectedMonth] = useState(() => new Date().toISOString().slice(0, 7));
  const [busyKey, setBusyKey] = useState('');
  const [msg, setMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  // Target editor form
  const [targetStaffUid, setTargetStaffUid] = useState('');
  const [dailyTargetInput, setDailyTargetInput] = useState(0);
  const [monthlyTargetInput, setMonthlyTargetInput] = useState(0);
  const [commissionPctInput, setCommissionPctInput] = useState(1);
  const [targetNote, setTargetNote] = useState('');
  const [savingTarget, setSavingTarget] = useState(false);

  const memberList = useMemo(() => {
    const map = new Map<string, { uid: string; name: string; role: string }>();
    for (const u of staffUsers) {
      map.set(u.uid, { uid: u.uid, name: u.displayName || u.email, role: u.role });
    }
    if (!map.has(uid)) {
      map.set(uid, { uid, name: userName, role: isAdminView ? 'admin' : 'staff' });
    }
    for (const s of sales) {
      if (s.createdBy && !map.has(s.createdBy)) {
        map.set(s.createdBy, { uid: s.createdBy, name: s.createdByName || 'Staff', role: 'staff' });
      }
    }
    return isAdminView
      ? Array.from(map.values())
      : Array.from(map.values()).filter((m) => m.uid === uid);
  }, [staffUsers, uid, userName, isAdminView, sales]);

  const myTodayAttendance = useMemo(
    () => attendances.find((a) => a.staffUid === uid && a.date === todayStr) || null,
    [attendances, uid, todayStr]
  );

  const activeSales = useMemo(
    () => sales.filter((s) => s.paymentStatus !== 'returned'),
    [sales]
  );

  const performanceRows = useMemo(() => {
    return memberList.map((m) => {
      const monthSalesList = activeSales.filter((s) => {
        if (s.createdBy !== m.uid) return false;
        const ms = tsMillis(s.createdAt);
        if (!ms) return false;
        return new Date(ms).toISOString().slice(0, 7) === selectedMonth;
      });
      const todaySalesTotal = activeSales
        .filter((s) => {
          if (s.createdBy !== m.uid) return false;
          const ms = tsMillis(s.createdAt);
          if (!ms) return false;
          return new Date(ms).toISOString().slice(0, 10) === selectedDate;
        })
        .reduce((sum, s) => sum + getSaleNet(s), 0);
      const monthSalesTotal = monthSalesList.reduce((sum, s) => sum + getSaleNet(s), 0);
      const target =
        targets.find((t) => t.staffUid === m.uid && t.month === selectedMonth) || null;
      const monthAtt = attendances.filter(
        (a) => a.staffUid === m.uid && a.date.startsWith(selectedMonth)
      );
      const presentDays = monthAtt.filter(
        (a) => a.status === 'present' || a.status === 'late'
      ).length;
      const halfDays = monthAtt.filter((a) => a.status === 'half_day').length;
      const effectiveDays = presentDays + halfDays * 0.5;
      const commissionPct = target?.commissionPct || 0;
      const earnedCommission = Math.round((monthSalesTotal * commissionPct) / 100);
      const dailyPct =
        target && target.dailyTargetBdt > 0
          ? Math.min(100, Math.round((todaySalesTotal / target.dailyTargetBdt) * 100))
          : 0;
      const monthlyPct =
        target && target.monthlyTargetBdt > 0
          ? Math.min(100, Math.round((monthSalesTotal / target.monthlyTargetBdt) * 100))
          : 0;
      const dateRecord =
        attendances.find((a) => a.staffUid === m.uid && a.date === selectedDate) || null;
      return {
        ...m,
        todaySalesTotal,
        monthSalesTotal,
        invoiceCount: monthSalesList.length,
        target,
        effectiveDays,
        commissionPct,
        earnedCommission,
        dailyPct,
        monthlyPct,
        dateRecord,
      };
    });
  }, [memberList, activeSales, targets, attendances, selectedMonth, selectedDate]);

  const handleSelfCheckInOut = async (mode: 'in' | 'out') => {
    setBusyKey(`self_${mode}`);
    setMsg(null);
    try {
      const now = currentHHMM();
      await upsertStaffAttendance({
        orgId,
        staffUid: uid,
        staffName: userName,
        date: todayStr,
        status: myTodayAttendance?.status || 'present',
        ...(mode === 'in'
          ? { checkInTime: myTodayAttendance?.checkInTime || now }
          : { checkOutTime: now, checkInTime: myTodayAttendance?.checkInTime || now }),
        actorUid: uid,
      });
      await onRefresh();
      setMsg({
        type: 'ok',
        text:
          mode === 'in'
            ? L(`চেক-ইন সম্পন্ন (${now})`, `Checked in at ${now}`, `चेक-इन (${now})`, `چیک ان (${now})`)
            : L(`চেক-আউট সম্পন্ন (${now})`, `Checked out at ${now}`, `चेक-आउट (${now})`, `چیک آؤٹ (${now})`),
      });
    } catch (err) {
      setMsg({ type: 'err', text: formatUserError(err, lang) });
    } finally {
      setBusyKey('');
    }
  };

  const handleAdminMarkAttendance = async (
    staffUid: string,
    staffName: string,
    status: AttendanceStatus
  ) => {
    setBusyKey(`att_${staffUid}`);
    setMsg(null);
    try {
      const existing = attendances.find((a) => a.staffUid === staffUid && a.date === selectedDate);
      await upsertStaffAttendance({
        orgId,
        staffUid,
        staffName,
        date: selectedDate,
        status,
        checkInTime:
          existing?.checkInTime ||
          (status === 'present' || status === 'late' || status === 'half_day'
            ? currentHHMM()
            : undefined),
        actorUid: uid,
      });
      await onRefresh();
    } catch (err) {
      setMsg({ type: 'err', text: formatUserError(err, lang) });
    } finally {
      setBusyKey('');
    }
  };

  const handleSaveTarget = async (e: React.FormEvent) => {
    e.preventDefault();
    const chosenUid = targetStaffUid || memberList[0]?.uid;
    const chosen = memberList.find((m) => m.uid === chosenUid);
    if (!chosen) return;
    setSavingTarget(true);
    setMsg(null);
    try {
      await upsertStaffTarget({
        orgId,
        staffUid: chosen.uid,
        staffName: chosen.name,
        month: selectedMonth,
        dailyTargetBdt: dailyTargetInput,
        monthlyTargetBdt: monthlyTargetInput,
        commissionPct: commissionPctInput,
        notes: targetNote,
        updatedBy: uid,
      });
      await onRefresh();
      setMsg({
        type: 'ok',
        text: L(
          `${chosen.name}-এর টার্গেট ও কমিশন (${commissionPctInput}%) সেভ হয়েছে!`,
          `Target & commission (${commissionPctInput}%) saved for ${chosen.name}!`,
          `${chosen.name} का लक्ष्य सेव हो गया!`,
          `${chosen.name} کا ہدف محفوظ ہو گیا!`
        ),
      });
    } catch (err) {
      setMsg({ type: 'err', text: formatUserError(err, lang) });
    } finally {
      setSavingTarget(false);
    }
  };

  const handlePayCommission = async (row: (typeof performanceRows)[number]) => {
    if (row.earnedCommission <= 0) return;
    setBusyKey(`pay_${row.uid}`);
    setMsg(null);
    try {
      await recordStaffPayroll(orgId, {
        staffUid: row.uid,
        staffName: row.name,
        payoutType: 'Commission',
        monthLabel: selectedMonth,
        amount: row.earnedCommission,
        paymentMethod: 'Cash',
        notes: `${row.commissionPct}% sales commission on ${formatBdt(row.monthSalesTotal)}`,
        createdBy: uid,
        createdByName: userName,
      });
      await onRefresh();
      setMsg({
        type: 'ok',
        text: L(
          `${row.name}-এর কমিশন ${formatBdt(row.earnedCommission)} পে-রোলে যুক্ত হয়েছে!`,
          `Commission ${formatBdt(row.earnedCommission)} recorded for ${row.name}!`,
          `कमीशन दर्ज हो गया!`,
          `کمیشن درج ہو گیا!`
        ),
      });
    } catch (err) {
      setMsg({ type: 'err', text: formatUserError(err, lang) });
    } finally {
      setBusyKey('');
    }
  };

  const handleExportCsv = () => {
    const headers = [
      'Staff Name',
      'Month',
      'Effective Days',
      'Today Sales',
      'Daily Target',
      'Monthly Sales',
      'Monthly Target',
      'Commission %',
      'Earned Commission',
    ];
    const rows = performanceRows.map((r) => [
      r.name,
      selectedMonth,
      r.effectiveDays,
      r.todaySalesTotal,
      r.target?.dailyTargetBdt || 0,
      r.monthSalesTotal,
      r.target?.monthlyTargetBdt || 0,
      r.commissionPct,
      r.earnedCommission,
    ]);
    exportCsvFile(`hishabdesk_attendance_commission_${selectedMonth}.csv`, headers, rows);
  };

  const monthRecords = useMemo(
    () =>
      attendances.filter(
        (a) =>
          a.date.startsWith(selectedMonth) && (isAdminView || a.staffUid === uid)
      ),
    [attendances, selectedMonth, isAdminView, uid]
  );

  return (
    <div className="space-y-4">
      {/* Top Self Check-in / Check-out Strip */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
            <Clock className="w-5 h-5" />
          </div>
          <div>
            <div className="text-sm font-bold text-slate-900 dark:text-white">
              {L('আজকের হাজিরা', "Today's Check-in", 'आज की उपस्थिति', 'آج کی حاضری')} · {todayStr}
            </div>
            <div className="text-xs text-slate-500 font-mono">
              {myTodayAttendance ? (
                <>
                  {STATUS_LABELS[myTodayAttendance.status].label} · In:{' '}
                  {myTodayAttendance.checkInTime || '—'} · Out:{' '}
                  {myTodayAttendance.checkOutTime || '—'}
                </>
              ) : (
                L('এখনো চেক-ইন করা হয়নি', 'Not checked in yet', 'अभी चेक-इन नहीं हुआ', 'ابھی چیک ان نہیں ہوا')
              )}
            </div>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={busyKey === 'self_in' || Boolean(myTodayAttendance?.checkInTime)}
            onClick={() => handleSelfCheckInOut('in')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold disabled:opacity-50"
          >
            <LogIn className="w-3.5 h-3.5" />
            {L('চেক-ইন', 'Check In', 'चेक-इन', 'چیک ان')}
          </button>
          <button
            type="button"
            disabled={busyKey === 'self_out' || !myTodayAttendance?.checkInTime}
            onClick={() => handleSelfCheckInOut('out')}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-slate-900 dark:bg-slate-700 hover:opacity-90 text-white text-xs font-semibold disabled:opacity-50"
          >
            <LogOut className="w-3.5 h-3.5" />
            {L('চেক-আউট', 'Check Out', 'चेक-आउट', 'چیک آؤٹ')}
          </button>
        </div>
      </div>

      {msg && (
        <div
          className={`p-3 rounded-lg text-xs border ${
            msg.type === 'ok'
              ? 'bg-emerald-50 dark:bg-emerald-950/30 border-emerald-200 dark:border-emerald-900 text-emerald-800 dark:text-emerald-200'
              : 'bg-red-50 dark:bg-red-950/30 border-red-200 dark:border-red-900 text-red-800 dark:text-red-200'
          }`}
        >
          {msg.text}
        </div>
      )}

      {/* Filter & Export Bar */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex flex-wrap items-center gap-3">
          <div>
            <label className="block text-[11px] text-slate-500 mb-1">
              {L('হাজিরার তারিখ', 'Attendance Date', 'उपस्थिति तिथि', 'حاضری کی تاریخ')}
            </label>
            <input
              type="date"
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
              className="px-3 py-1.5 font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
            />
          </div>
          <div>
            <label className="block text-[11px] text-slate-500 mb-1">
              {L('মাস (টার্গেট ও কমিশন)', 'Month (Targets & Comm.)', 'माह (लक्ष्य/कमीशन)', 'مہینہ')}
            </label>
            <input
              type="month"
              value={selectedMonth}
              onChange={(e) => setSelectedMonth(e.target.value)}
              className="px-3 py-1.5 font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
            />
          </div>
        </div>
        <button
          type="button"
          onClick={handleExportCsv}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 font-semibold"
        >
          <Download className="w-3.5 h-3.5" />
          {L('Excel / CSV এক্সপোর্ট', 'Export CSV', 'CSV निर्यात', 'CSV برآمد')}
        </button>
      </div>

      {/* Staff Attendance + Daily/Monthly Target + Commission Table */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center gap-2 text-sm font-bold">
          <UserCheck className="w-4 h-4 text-blue-600" />
          <span>
            {L(
              'স্টাফ হাজিরা, সেলস টার্গেট ও অটো কমিশন',
              'Staff Attendance, Sales Targets & Commission',
              'स्टाफ उपस्थिति, बिक्री लक्ष्य और कमीशन',
              'اسٹاف حاضری، سیلز ٹارگٹ اور کمیشن'
            )}
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 dark:bg-slate-950/60 text-slate-500 border-b border-slate-200 dark:border-slate-800">
              <tr>
                <th className="px-4 py-2.5 text-left font-medium">Staff</th>
                <th className="px-4 py-2.5 text-left font-medium">{selectedDate} Status</th>
                <th className="px-4 py-2.5 text-right font-medium">Present Days</th>
                <th className="px-4 py-2.5 text-right font-medium">Daily Target</th>
                <th className="px-4 py-2.5 text-right font-medium">Monthly Sales / Target</th>
                <th className="px-4 py-2.5 text-right font-medium">Auto Commission</th>
                {isAdminView && <th className="px-4 py-2.5 text-right font-medium">Action</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {performanceRows.map((row) => (
                <tr key={row.uid} className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40">
                  <td className="px-4 py-3">
                    <div className="font-semibold text-slate-900 dark:text-white">{row.name}</div>
                    <div className="text-[11px] text-slate-500">
                      {row.role} · {row.invoiceCount} memos
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    {isAdminView ? (
                      <div className="flex flex-wrap items-center gap-1.5">
                        <select
                          value={row.dateRecord?.status || ''}
                          disabled={busyKey === `att_${row.uid}`}
                          onChange={(e) => {
                            if (e.target.value) {
                              handleAdminMarkAttendance(
                                row.uid,
                                row.name,
                                e.target.value as AttendanceStatus
                              );
                            }
                          }}
                          className={`px-2 py-1 rounded border text-[11px] font-semibold ${
                            row.dateRecord
                              ? STATUS_LABELS[row.dateRecord.status].cls
                              : 'bg-white dark:bg-slate-950 border-slate-200 dark:border-slate-700'
                          }`}
                        >
                          <option value="">Mark...</option>
                          <option value="present">Present</option>
                          <option value="late">Late</option>
                          <option value="half_day">Half Day</option>
                          <option value="absent">Absent</option>
                          <option value="leave">Leave</option>
                        </select>
                        {row.dateRecord?.checkInTime && (
                          <span className="font-mono text-[10px] text-slate-500">
                            {row.dateRecord.checkInTime}
                            {row.dateRecord.checkOutTime ? `–${row.dateRecord.checkOutTime}` : ''}
                          </span>
                        )}
                      </div>
                    ) : row.dateRecord ? (
                      <span
                        className={`inline-block px-2 py-0.5 rounded border text-[11px] font-semibold ${
                          STATUS_LABELS[row.dateRecord.status].cls
                        }`}
                      >
                        {STATUS_LABELS[row.dateRecord.status].label}
                      </span>
                    ) : (
                      <span className="text-slate-500 dark:text-slate-400">—</span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-right font-mono tabular-nums font-semibold">
                    {row.effectiveDays}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="font-mono tabular-nums font-semibold text-slate-900 dark:text-white">
                      {formatBdt(row.todaySalesTotal)}
                    </div>
                    <div className="text-[11px] font-mono text-slate-500">
                      / {formatBdt(row.target?.dailyTargetBdt || 0)}
                    </div>
                    {row.target && row.target.dailyTargetBdt > 0 && (
                      <div className="w-24 ml-auto mt-1 h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                        <div
                          className={`h-full rounded-full ${
                            row.dailyPct >= 100 ? 'bg-emerald-500' : 'bg-blue-500'
                          }`}
                          style={{ width: `${row.dailyPct}%` }}
                        />
                      </div>
                    )}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="font-mono tabular-nums font-semibold text-slate-900 dark:text-white">
                      {formatBdt(row.monthSalesTotal)}
                    </div>
                    <div className="text-[11px] font-mono text-slate-500">
                      / {formatBdt(row.target?.monthlyTargetBdt || 0)} ({row.monthlyPct}%)
                    </div>
                    {row.target && row.target.monthlyTargetBdt > 0 && (
                      <div className="w-28 ml-auto mt-1 h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                        <div
                          className={`h-full rounded-full ${
                            row.monthlyPct >= 100 ? 'bg-emerald-500' : 'bg-blue-500'
                          }`}
                          style={{ width: `${row.monthlyPct}%` }}
                        />
                      </div>
                    )}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="font-mono tabular-nums font-bold text-emerald-600 dark:text-emerald-400">
                      {formatBdt(row.earnedCommission)}
                    </div>
                    <div className="text-[11px] font-mono text-slate-500">
                      {row.commissionPct}% rate
                    </div>
                  </td>
                  {isAdminView && (
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        disabled={row.earnedCommission <= 0 || busyKey === `pay_${row.uid}`}
                        onClick={() => handlePayCommission(row)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-semibold disabled:opacity-40 whitespace-nowrap"
                      >
                        <CheckCircle2 className="w-3 h-3" />
                        {L('কমিশন দিন', 'Pay Comm.', 'कमीशन दें', 'کمیشن دیں')}
                      </button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Admin Target & Commission Setup Form */}
      {isAdminView && (
        <form
          onSubmit={handleSaveTarget}
          className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-4 space-y-3 text-xs"
        >
          <div className="font-bold text-sm flex items-center gap-2 text-slate-900 dark:text-white">
            <Target className="w-4 h-4 text-blue-600" />
            <span>
              {L(
                `স্টাফ টার্গেট ও কমিশন সেট করুন (${selectedMonth})`,
                `Set Staff Target & Commission (${selectedMonth})`,
                `स्टाफ लक्ष्य और कमीशन सेट करें (${selectedMonth})`,
                `اسٹاف ٹارگٹ اور کمیشن سیٹ کریں (${selectedMonth})`
              )}
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">Staff</label>
              <select
                value={targetStaffUid || memberList[0]?.uid || ''}
                onChange={(e) => {
                  const chosen = e.target.value;
                  setTargetStaffUid(chosen);
                  const existing = targets.find(
                    (t) => t.staffUid === chosen && t.month === selectedMonth
                  );
                  if (existing) {
                    setDailyTargetInput(existing.dailyTargetBdt);
                    setMonthlyTargetInput(existing.monthlyTargetBdt);
                    setCommissionPctInput(existing.commissionPct);
                    setTargetNote(existing.notes || '');
                  }
                }}
                className="w-full px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
              >
                {memberList.map((m) => (
                  <option key={m.uid} value={m.uid}>
                    {m.name}
                  </option>
                ))}
              </select>
              <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                {L('যার টার্গেট সেট করছেন।', 'Select staff member.')}
              </p>
            </div>
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">
                {L('দৈনিক টার্গেট', 'Daily Target', 'दैनिक लक्ष्य', 'روزانہ ہدف')}
              </label>
              <input
                type="number"
                min={0}
                value={dailyTargetInput}
                onChange={(e) => setDailyTargetInput(Math.max(0, Number(e.target.value) || 0))}
                className="w-full px-3 py-2 font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
              />
              <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                {L('প্রতিদিনের বিক্রির লক্ষ্য; না চাইলে 0।', 'Daily sales goal; 0 if unused.')}
              </p>
            </div>
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">
                {L('মাসিক টার্গেট', 'Monthly Target', 'मासिक लक्ष्य', 'ماہانہ ہدف')}
              </label>
              <input
                type="number"
                min={0}
                value={monthlyTargetInput}
                onChange={(e) => setMonthlyTargetInput(Math.max(0, Number(e.target.value) || 0))}
                className="w-full px-3 py-2 font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
              />
              <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                {L('পুরো মাসের বিক্রির লক্ষ্য।', 'Monthly sales goal.')}
              </p>
            </div>
            <div>
              <label className="block text-[11px] text-slate-500 mb-1">
                {L('কমিশন %', 'Commission %', 'कमीशन %', 'کمیشن %')}
              </label>
              <input
                type="number"
                min={0}
                max={50}
                step="0.25"
                value={commissionPctInput}
                onChange={(e) => setCommissionPctInput(Math.max(0, Math.min(50, Number(e.target.value) || 0)))}
                className="w-full px-3 py-2 font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950"
              />
              <p className="mt-1 text-[10px] text-slate-500 dark:text-slate-400 leading-snug">
                {L('বিক্রির ওপর কত % কমিশন পাবেন।', 'Commission % on sales.')}
              </p>
            </div>
            <div className="flex items-end">
              <button
                type="submit"
                disabled={savingTarget}
                className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-semibold disabled:opacity-50"
              >
                <Save className="w-3.5 h-3.5" />
                {savingTarget ? L('সেভ হচ্ছে...', 'Saving...', 'सेव...', 'محفوظ...') : L('টার্গেট সেভ', 'Save Target', 'सेव करें', 'محفوظ کریں')}
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Monthly Attendance History Log */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-200 dark:border-slate-800 text-xs font-bold text-slate-800 dark:text-slate-200">
          {L(`মাসিক হাজিরা লগ (${selectedMonth})`, `Attendance Log (${selectedMonth})`, `उपस्थिति लॉग (${selectedMonth})`, `حاضری لاگ (${selectedMonth})`)}
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="bg-slate-50 dark:bg-slate-950/60 text-slate-500 border-b border-slate-200 dark:border-slate-800">
              <tr>
                <th className="px-4 py-2 text-left font-medium">Date</th>
                <th className="px-4 py-2 text-left font-medium">Staff</th>
                <th className="px-4 py-2 text-left font-medium">Status</th>
                <th className="px-4 py-2 text-left font-medium">In / Out</th>
                {isAdminView && <th className="px-4 py-2 text-right font-medium">Remove</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {monthRecords.slice(0, 50).map((att) => (
                <tr key={att.id}>
                  <td className="px-4 py-2 font-mono">{att.date}</td>
                  <td className="px-4 py-2 font-medium">{att.staffName}</td>
                  <td className="px-4 py-2">
                    <span
                      className={`inline-block px-2 py-0.5 rounded border text-[11px] font-semibold ${
                        STATUS_LABELS[att.status].cls
                      }`}
                    >
                      {STATUS_LABELS[att.status].label}
                    </span>
                  </td>
                  <td className="px-4 py-2 font-mono text-slate-600 dark:text-slate-400">
                    {att.checkInTime || '—'} → {att.checkOutTime || '—'}
                  </td>
                  {isAdminView && (
                    <td className="px-4 py-2 text-right">
                      <button
                        type="button"
                        onClick={async () => {
                          await deleteStaffAttendance(att.id);
                          await onRefresh();
                        }}
                        className="p-1 rounded text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  )}
                </tr>
              ))}
              {monthRecords.length === 0 && (
                <tr>
                  <td colSpan={isAdminView ? 5 : 4} className="px-4 py-6 text-center text-slate-500">
                    {L('এই মাসে কোনো হাজিরা রেকর্ড নেই।', 'No attendance records for this month.', 'इस महीने कोई रिकॉर्ड नहीं।', 'اس مہینے کوئی ریکارڈ نہیں۔')}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
