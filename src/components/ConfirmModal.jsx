import React from 'react';
import { AlertTriangle, X, Loader2 } from 'lucide-react';

export function ConfirmModal({
  open,
  title = 'Confirm Action',
  message = 'Are you sure you want to proceed?',
  confirmText = 'Confirm',
  cancelText = 'Cancel',
  variant = 'danger',
  loading = false,
  onConfirm,
  onCancel,
}) {
  if (!open) return null;

  const btnStyle =
    variant === 'danger'
      ? 'bg-rose-600 hover:bg-rose-700 text-white'
      : variant === 'warning'
      ? 'bg-amber-600 hover:bg-amber-700 text-white'
      : 'bg-emerald-600 hover:bg-emerald-700 text-white';

  return (
    <div className="fixed inset-0 z-[100] bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-2xl max-w-md w-full p-6 shadow-2xl space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div
              className={`p-2 rounded-xl ${
                variant === 'danger'
                  ? 'bg-rose-100 dark:bg-rose-950 text-rose-600 dark:text-rose-400'
                  : 'bg-amber-100 dark:bg-amber-950 text-amber-600 dark:text-amber-400'
              }`}
            >
              <AlertTriangle className="w-5 h-5" />
            </div>
            <h3 className="text-base font-bold text-slate-900 dark:text-white">{title}</h3>
          </div>
          <button
            onClick={onCancel}
            className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">{message}</p>

        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            disabled={loading}
            onClick={onCancel}
            className="px-4 py-2 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-bold rounded-xl cursor-pointer transition"
          >
            {cancelText}
          </button>
          <button
            type="button"
            disabled={loading}
            onClick={onConfirm}
            className={`px-4 py-2 text-xs font-bold rounded-xl cursor-pointer transition flex items-center gap-1.5 disabled:opacity-50 ${btnStyle}`}
          >
            {loading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            {confirmText}
          </button>
        </div>
      </div>
    </div>
  );
}

export function StatusBadge({ status }) {
  const map = {
    Active: 'bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300',
    Paid: 'bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300',
    Approved: 'bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300',
    Published: 'bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300',
    Credited: 'bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300',
    Present: 'bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300',
    Partial: 'bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300',
    Pending: 'bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-300',
    Submitted: 'bg-blue-100 dark:bg-blue-950 text-blue-800 dark:text-blue-300',
    Scheduled: 'bg-blue-100 dark:bg-blue-950 text-blue-800 dark:text-blue-300',
    Leave: 'bg-blue-100 dark:bg-blue-950 text-blue-800 dark:text-blue-300',
    Absent: 'bg-rose-100 dark:bg-rose-950 text-rose-800 dark:text-rose-300',
    Rejected: 'bg-rose-100 dark:bg-rose-950 text-rose-800 dark:text-rose-300',
    Overdue: 'bg-rose-100 dark:bg-rose-950 text-rose-800 dark:text-rose-300',
    Archived: 'bg-slate-200 dark:bg-slate-700 text-slate-700 dark:text-slate-300',
    Inactive: 'bg-rose-100 dark:bg-rose-950 text-rose-800 dark:text-rose-300',
  };
  return (
    <span
      className={`text-[10px] font-bold px-2.5 py-0.5 rounded-full inline-flex items-center whitespace-nowrap ${
        map[status] || 'bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300'
      }`}
    >
      {status}
    </span>
  );
}

export function Pagination({ page, totalPages, onPageChange }) {
  if (!totalPages || totalPages <= 1) return null;
  return (
    <div className="flex items-center justify-between pt-3 text-xs text-slate-500 dark:text-slate-400">
      <span>
        Page <strong className="text-slate-800 dark:text-white">{page}</strong> of{' '}
        <strong className="text-slate-800 dark:text-white">{totalPages}</strong>
      </span>
      <div className="flex gap-2">
        <button
          disabled={page <= 1}
          onClick={() => onPageChange(page - 1)}
          className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-emerald-50 dark:hover:bg-slate-700 disabled:opacity-40 cursor-pointer font-semibold"
        >
          Previous
        </button>
        <button
          disabled={page >= totalPages}
          onClick={() => onPageChange(page + 1)}
          className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-emerald-50 dark:hover:bg-slate-700 disabled:opacity-40 cursor-pointer font-semibold"
        >
          Next
        </button>
      </div>
    </div>
  );
}
