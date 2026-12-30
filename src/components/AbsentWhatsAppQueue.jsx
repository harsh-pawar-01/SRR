import React, { useState, useEffect, useMemo } from 'react';
import { Send, AlertTriangle, CheckCircle2, Clock, X, MessageCircle } from 'lucide-react';

export function formatIndianWhatsAppPhone(raw) {
  const digits = String(raw || '').replace(/\D/g, '');
  if (!digits) {
    return { valid: false, waDigits: '', display: '', reason: 'Missing number' };
  }
  if (/^[6-9]\d{9}$/.test(digits)) {
    return { valid: true, waDigits: `91${digits}`, display: `+91 ${digits}`, reason: '' };
  }
  if (/^91[6-9]\d{9}$/.test(digits)) {
    return { valid: true, waDigits: digits, display: `+91 ${digits.slice(2)}`, reason: '' };
  }
  if (/^0[6-9]\d{9}$/.test(digits)) {
    return { valid: true, waDigits: `91${digits.slice(1)}`, display: `+91 ${digits.slice(1)}`, reason: '' };
  }
  return { valid: false, waDigits: '', display: raw, reason: 'Invalid number' };
}

export default function AbsentWhatsAppQueue({ absentStudents = [], date, onClose }) {
  const [openedIds, setOpenedIds] = useState(() => new Set());

  const queueKey = useMemo(
    () => `${date}|${absentStudents.map((s) => s.id).join(',')}`,
    [date, absentStudents]
  );

  useEffect(() => {
    setOpenedIds(new Set());
  }, [queueKey]);

  const items = useMemo(
    () =>
      absentStudents.map((s) => {
        const phone = formatIndianWhatsAppPhone(s.parent_mobile_no);
        const studentName = s.users?.name || 'Student';
        const parentName = s.parent_name || 'Parent';
        const classGrade = s.class_grade || '';
        const text = `Namaskar ${parentName},\nYour ward *${studentName}*${classGrade ? ` (${classGrade})` : ''} was marked *ABSENT* on ${date}. - SRR Academy`;
        const waUrl = phone.valid
          ? `https://wa.me/${phone.waDigits}?text=${encodeURIComponent(text)}`
          : null;
        return {
          id: s.id,
          studentName,
          studentCode: s.student_code || s.class_grade || '',
          parentName,
          phone,
          waUrl,
          opened: openedIds.has(s.id),
        };
      }),
    [absentStudents, date, openedIds]
  );

  const validPending = items.filter((i) => i.phone.valid && !i.opened);
  const openedCount = items.filter((i) => i.opened).length;
  const invalidCount = items.filter((i) => !i.phone.valid).length;

  const openOne = (item) => {
    if (!item?.waUrl) return;
    window.open(item.waUrl, '_blank', 'noopener,noreferrer');
    setOpenedIds((prev) => {
      const next = new Set(prev);
      next.add(item.id);
      return next;
    });
  };

  const sendNext = () => {
    if (validPending.length === 0) return;
    openOne(validPending[0]);
  };

  if (items.length === 0) {
    return (
      <div className="p-4 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 flex items-center justify-between text-xs text-emerald-800 dark:text-emerald-200">
        <span className="flex items-center gap-2 font-semibold">
          <CheckCircle2 className="w-4 h-4" /> No absent students for {date}. No WhatsApp alerts queued.
        </span>
        {onClose && (
          <button type="button" onClick={onClose} className="cursor-pointer opacity-70 hover:opacity-100">
            <X className="w-4 h-4" />
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="p-5 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-emerald-200 dark:border-slate-700 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="space-y-1">
          <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
            <MessageCircle className="w-4 h-4 text-green-600" />
            WhatsApp Absent Alert Queue ({date})
          </h3>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            Each click opens one WhatsApp chat via wa.me. Status tracks <strong>Opened</strong> vs <strong>Pending</strong> only — wa.me cannot confirm message delivery.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={validPending.length === 0}
            onClick={sendNext}
            className="px-4 py-2 bg-green-600 hover:bg-green-700 disabled:bg-slate-300 dark:disabled:bg-slate-700 disabled:text-slate-500 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:cursor-not-allowed"
          >
            <Send className="w-3.5 h-3.5" />
            Send next ({validPending.length} left)
          </button>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-slate-800 dark:hover:text-white cursor-pointer"
              title="Close queue"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      <div className="flex flex-wrap gap-3 text-[11px] font-bold">
        <span className="px-2.5 py-1 rounded-full bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700">
          Absent: {items.length}
        </span>
        <span className="px-2.5 py-1 rounded-full bg-blue-50 dark:bg-blue-950 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800">
          Opened: {openedCount}
        </span>
        <span className="px-2.5 py-1 rounded-full bg-amber-50 dark:bg-amber-950 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800">
          Pending: {validPending.length}
        </span>
        {invalidCount > 0 && (
          <span className="px-2.5 py-1 rounded-full bg-rose-50 dark:bg-rose-950 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800">
            Missing / Invalid: {invalidCount}
          </span>
        )}
      </div>

      <div className="space-y-2">
        {items.map((item) => (
          <div
            key={item.id}
            data-testid={`wa-row-${item.id}`}
            className="p-3.5 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs"
          >
            <div className="space-y-0.5">
              <div className="flex items-center gap-2 flex-wrap">
                <strong className="text-slate-900 dark:text-white">{item.studentName}</strong>
                {item.studentCode && (
                  <span className="font-mono text-[10px] text-emerald-600">{item.studentCode}</span>
                )}
                {!item.phone.valid ? (
                  <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-rose-100 dark:bg-rose-950 text-rose-700 dark:text-rose-300">
                    <AlertTriangle className="w-3 h-3" /> {item.phone.reason}
                  </span>
                ) : item.opened ? (
                  <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-blue-100 dark:bg-blue-950 text-blue-700 dark:text-blue-300">
                    <CheckCircle2 className="w-3 h-3" /> Opened
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-100 dark:bg-amber-950 text-amber-700 dark:text-amber-300">
                    <Clock className="w-3 h-3" /> Pending
                  </span>
                )}
              </div>
              <p className="text-slate-500">
                Parent: {item.parentName} •{' '}
                {item.phone.valid ? (
                  <span className="font-mono text-slate-700 dark:text-slate-200">{item.phone.display}</span>
                ) : (
                  <span className="text-rose-600 font-semibold">
                    {item.phone.display ? `${item.phone.display} (${item.phone.reason})` : item.phone.reason}
                  </span>
                )}
              </p>
            </div>

            <button
              type="button"
              disabled={!item.phone.valid}
              onClick={() => openOne(item)}
              className={`px-3.5 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 shrink-0 ${
                !item.phone.valid
                  ? 'bg-slate-100 dark:bg-slate-800 text-slate-400 cursor-not-allowed'
                  : item.opened
                  ? 'bg-blue-50 dark:bg-blue-950 text-blue-700 dark:text-blue-300 border border-blue-200 dark:border-blue-800 hover:bg-blue-100 cursor-pointer'
                  : 'bg-green-600 hover:bg-green-700 text-white cursor-pointer'
              }`}
            >
              <Send className="w-3.5 h-3.5" />
              {item.opened ? 'Reopen WhatsApp' : 'Send WhatsApp'}
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
