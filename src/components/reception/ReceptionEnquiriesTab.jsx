import React, { useState, useEffect, useCallback } from 'react';
import { Phone, MapPin, Clock, Trash2, Search, Loader2, X } from 'lucide-react';
import { api } from '../../api/client';
import { ConfirmModal, StatusBadge } from '../ConfirmModal';

export default function ReceptionEnquiriesTab({ onConvertToAdmission, notify }) {
  const [enquiries, setEnquiries] = useState([]);
  const [statusFilter, setStatusFilter] = useState('All');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [followModal, setFollowModal] = useState(null);
  const [followForm, setFollowForm] = useState({ status: 'Followed Up', follow_up_date: '', follow_up_notes: '' });
  const [confirmDel, setConfirmDel] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (statusFilter !== 'All') params.set('status', statusFilter);
      if (search.trim()) params.set('search', search.trim());
      const res = await api.get(`/api/consultations?${params.toString()}`);
      if (res.success) setEnquiries(res.data || []);
    } catch (err) {
      notify?.('error', err.message);
    } finally {
      setLoading(false);
    }
  }, [statusFilter, search, notify]);

  useEffect(() => { load(); }, [load]);

  const saveFollowUp = async (e) => {
    e.preventDefault();
    if (!followModal) return;
    try {
      const res = await api.patch(`/api/consultations/${followModal.id}`, followForm);
      if (res.success) {
        notify?.('success', res.message);
        setFollowModal(null);
        load();
      }
    } catch (err) {
      notify?.('error', err.message);
    }
  };

  const remove = async (item) => {
    try {
      await api.delete(`/api/consultations/${item.id}`);
      notify?.('success', 'Enquiry deleted.');
      setConfirmDel(null);
      load();
    } catch (err) {
      notify?.('error', err.message);
    }
  };

  return (
    <div className="bg-white dark:bg-slate-900 border border-emerald-100 dark:border-slate-800 rounded-3xl p-6 sm:p-8 shadow-sm space-y-5">
      <div>
        <span className="text-xs font-bold uppercase tracking-wider text-emerald-600 bg-emerald-50 dark:bg-emerald-950 px-3 py-1 rounded-full">Lead Pipeline</span>
        <h2 className="text-2xl font-bold text-slate-900 dark:text-white mt-2">Enquiries, Follow-Ups & Conversion</h2>
      </div>

      <div className="flex flex-wrap gap-3">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-4 h-4 absolute left-3 top-2.5 text-slate-400" />
          <input placeholder="Search student, parent, phone..." value={search} onChange={(e) => setSearch(e.target.value)} className="w-full pl-9 pr-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs" />
        </div>
        <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold">
          {['All', 'Pending', 'Followed Up', 'Enrolled', 'Closed'].map((s) => <option key={s}>{s}</option>)}
        </select>
      </div>

      {loading ? <div className="py-10 flex justify-center"><Loader2 className="w-5 h-5 animate-spin text-emerald-600" /></div> :
        enquiries.length === 0 ? <p className="text-sm text-slate-400 text-center py-8">No enquiries found.</p> : (
          <div className="grid md:grid-cols-2 gap-4">
            {enquiries.map((lead) => (
              <div key={lead.id} className="p-5 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 flex flex-col justify-between gap-3 text-xs">
                <div className="space-y-1.5">
                  <div className="flex justify-between items-start gap-2">
                    <div>
                      <h4 className="font-bold text-sm text-slate-900 dark:text-white">{lead.student_name}</h4>
                      <span className="text-slate-500">Parent: {lead.parent_name} • {lead.stream}</span>
                    </div>
                    <StatusBadge status={lead.status} />
                  </div>
                  <p className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300"><Phone className="w-3.5 h-3.5 text-emerald-600" /> {lead.contact_number} ({lead.email})</p>
                  <p className="flex items-center gap-1.5 text-slate-600 dark:text-slate-300"><MapPin className="w-3.5 h-3.5 text-emerald-600" /> {lead.address}</p>
                  <p className="flex items-center gap-1.5 text-slate-400"><Clock className="w-3.5 h-3.5" /> Next Follow-up: <strong>{lead.follow_up_date || 'Not scheduled'}</strong></p>
                  {lead.follow_up_notes && <p className="p-2 rounded-lg bg-white dark:bg-slate-700 italic text-slate-600 dark:text-slate-200">{lead.follow_up_notes}</p>}
                </div>
                <div className="flex flex-wrap gap-2 pt-1">
                  <a href={`tel:${lead.contact_number}`} className="px-3 py-1.5 bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded-xl font-bold">Call</a>
                  <button onClick={() => { setFollowModal(lead); setFollowForm({ status: lead.status, follow_up_date: lead.follow_up_date || '', follow_up_notes: '' }); }} className="px-3 py-1.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl font-bold cursor-pointer">
                    Log Follow-Up
                  </button>
                  {lead.status !== 'Enrolled' && (
                    <button onClick={() => onConvertToAdmission?.(lead)} className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl font-bold cursor-pointer">
                      Convert to Admission
                    </button>
                  )}
                  <button onClick={() => setConfirmDel(lead)} className="p-1.5 text-rose-500 hover:bg-rose-50 rounded-lg cursor-pointer ml-auto"><Trash2 className="w-3.5 h-3.5" /></button>
                </div>
              </div>
            ))}
          </div>
        )}

      {followModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <form onSubmit={saveFollowUp} className="bg-white dark:bg-slate-900 rounded-3xl max-w-md w-full p-6 shadow-2xl space-y-3 border border-emerald-100 dark:border-slate-700">
            <div className="flex justify-between items-center"><h3 className="font-bold">Follow-Up — {followModal.student_name}</h3><button type="button" onClick={() => setFollowModal(null)} className="text-slate-400 cursor-pointer"><X className="w-5 h-5" /></button></div>
            <select value={followForm.status} onChange={(e) => setFollowForm({ ...followForm, status: e.target.value })} className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-semibold">
              {['Pending', 'Followed Up', 'Enrolled', 'Closed'].map((s) => <option key={s}>{s}</option>)}
            </select>
            <input type="date" value={followForm.follow_up_date} onChange={(e) => setFollowForm({ ...followForm, follow_up_date: e.target.value })} className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs" />
            <textarea required rows={3} placeholder="Call summary / follow-up notes *" value={followForm.follow_up_notes} onChange={(e) => setFollowForm({ ...followForm, follow_up_notes: e.target.value })} className="w-full px-3 py-2 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs" />
            {Array.isArray(followModal.follow_up_history) && followModal.follow_up_history.length > 0 && (
              <div className="max-h-32 overflow-y-auto space-y-1 text-[11px] bg-slate-50 dark:bg-slate-800 p-2.5 rounded-xl">
                {followModal.follow_up_history.map((h, i) => <p key={i}><strong>{h.by}</strong> ({new Date(h.at).toLocaleDateString()}): {h.note}</p>)}
              </div>
            )}
            <button type="submit" className="w-full py-2.5 bg-emerald-600 text-white rounded-xl text-xs font-bold cursor-pointer">Save Follow-Up</button>
          </form>
        </div>
      )}

      <ConfirmModal
        open={Boolean(confirmDel)}
        title="Delete Enquiry"
        message={`Delete enquiry from "${confirmDel?.student_name}"?`}
        confirmText="Delete"
        onConfirm={() => remove(confirmDel)}
        onCancel={() => setConfirmDel(null)}
      />
    </div>
  );
}
