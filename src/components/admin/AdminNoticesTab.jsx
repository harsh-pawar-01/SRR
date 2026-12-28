import React, { useState, useEffect, useCallback } from 'react';
import { Megaphone, Plus, Trash2, Pin, Loader2 } from 'lucide-react';
import { api } from '../../api/client';

export default function AdminNoticesTab({ notify }) {
  const [notices, setNotices] = useState([]);
  const [batches, setBatches] = useState([]);
  const [includeExpired, setIncludeExpired] = useState(false);
  const [loading, setLoading] = useState(true);
  const [form, setForm] = useState({
    title: '', body: '', target_type: 'all', target_batch_ids: [],
    priority: 'normal', is_pinned: false, expires_at: '',
  });

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [nRes, bRes] = await Promise.allSettled([
        api.get(`/api/notices${includeExpired ? '?include_expired=true' : ''}`),
        api.get('/api/academics/batches'),
      ]);
      if (nRes.status === 'fulfilled' && nRes.value?.success) setNotices(nRes.value.data || []);
      if (bRes.status === 'fulfilled' && bRes.value?.success) setBatches(bRes.value.data || []);
    } catch (err) {
      notify?.('error', err.message);
    } finally {
      setLoading(false);
    }
  }, [includeExpired, notify]);

  useEffect(() => { loadAll(); }, [loadAll]);

  const publish = async (e) => {
    e.preventDefault();
    try {
      const res = await api.post('/api/notices', form);
      if (res.success) {
        notify?.('success', 'Notice published.');
        setForm({ title: '', body: '', target_type: 'all', target_batch_ids: [], priority: 'normal', is_pinned: false, expires_at: '' });
        loadAll();
      }
    } catch (err) {
      notify?.('error', err.message);
    }
  };

  const toggleBatch = (id) => {
    setForm((p) => ({
      ...p,
      target_batch_ids: p.target_batch_ids.includes(id)
        ? p.target_batch_ids.filter((x) => x !== id)
        : [...p.target_batch_ids, id],
    }));
  };

  const remove = async (id) => {
    try {
      await api.delete(`/api/notices/${id}`);
      notify?.('success', 'Notice removed.');
      loadAll();
    } catch (err) {
      notify?.('error', err.message);
    }
  };

  return (
    <div className="bg-white dark:bg-slate-900 border border-emerald-100 dark:border-slate-800 rounded-3xl p-6 sm:p-8 shadow-sm space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <span className="text-xs font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/70 px-3 py-1 rounded-full border border-emerald-200 dark:border-emerald-800/60">
            Broadcast & Circulars
          </span>
          <h2 className="text-2xl font-bold text-slate-900 dark:text-white mt-2">Notices & Announcements</h2>
        </div>
        <label className="text-xs font-semibold flex items-center gap-2 cursor-pointer">
          <input type="checkbox" checked={includeExpired} onChange={(e) => setIncludeExpired(e.target.checked)} />
          Show Expired
        </label>
      </div>

      <form onSubmit={publish} className="space-y-3 p-5 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-2xl">
        <div className="grid sm:grid-cols-4 gap-3">
          <input required placeholder="Notice Title *" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} className="sm:col-span-2 px-3 py-2.5 bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded-xl text-xs font-semibold" />
          <select value={form.target_type} onChange={(e) => setForm({ ...form, target_type: e.target.value })} className="px-3 py-2.5 bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded-xl text-xs">
            <option value="all">Everyone (All)</option>
            <option value="batches">Selected Batches</option>
            <option value="teachers">All Teachers</option>
            <option value="students">All Students</option>
          </select>
          <select value={form.priority} onChange={(e) => setForm({ ...form, priority: e.target.value })} className="px-3 py-2.5 bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded-xl text-xs">
            <option value="normal">Normal Priority</option>
            <option value="important">Important</option>
            <option value="urgent">Urgent</option>
          </select>
        </div>

        {form.target_type === 'batches' && (
          <div className="flex flex-wrap gap-2 p-3 bg-white dark:bg-slate-800 rounded-xl border border-slate-200 dark:border-slate-700 text-xs">
            <span className="font-bold text-slate-400">Select Batches:</span>
            {batches.map((b) => (
              <label key={b.id} className="inline-flex items-center gap-1.5 cursor-pointer px-2 py-1 rounded-lg bg-slate-50 dark:bg-slate-700">
                <input type="checkbox" checked={form.target_batch_ids.includes(b.id)} onChange={() => toggleBatch(b.id)} />
                {b.name}
              </label>
            ))}
          </div>
        )}

        <textarea required rows={3} placeholder="Notice message body *" value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })} className="w-full px-3 py-2.5 bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded-xl text-xs" />

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-4 text-xs">
            <label className="flex items-center gap-1.5">
              <span className="text-slate-500">Expires:</span>
              <input type="date" value={form.expires_at} onChange={(e) => setForm({ ...form, expires_at: e.target.value })} className="px-2 py-1 bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded-lg" />
            </label>
            <label className="flex items-center gap-1.5 cursor-pointer">
              <input type="checkbox" checked={form.is_pinned} onChange={(e) => setForm({ ...form, is_pinned: e.target.checked })} />
              Pin to top
            </label>
          </div>
          <button type="submit" className="px-5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer">
            <Plus className="w-3.5 h-3.5" /> Publish Notice
          </button>
        </div>
      </form>

      {loading ? (
        <div className="py-10 flex justify-center"><Loader2 className="w-5 h-5 animate-spin text-emerald-600" /></div>
      ) : notices.length === 0 ? (
        <p className="text-sm text-slate-400 text-center py-8">No active notices published.</p>
      ) : (
        <div className="space-y-3">
          {notices.map((n) => (
            <div key={n.id} className="p-5 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 flex justify-between gap-4">
              <div className="space-y-1">
                <div className="flex items-center gap-2 flex-wrap">
                  {n.is_pinned && <Pin className="w-3.5 h-3.5 text-emerald-600" />}
                  <Megaphone className="w-3.5 h-3.5 text-emerald-600" />
                  <h4 className="font-bold text-sm text-slate-900 dark:text-white">{n.title}</h4>
                  <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300">{n.target_type}</span>
                  <span className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded ${n.priority === 'urgent' ? 'bg-rose-100 text-rose-700' : n.priority === 'important' ? 'bg-amber-100 text-amber-700' : 'bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300'}`}>{n.priority}</span>
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-300">{n.body}</p>
                <p className="text-[11px] text-slate-400">
                  By {n.created_by_name} • {new Date(n.created_at).toLocaleDateString()} {n.expires_at ? `• Expires ${new Date(n.expires_at).toLocaleDateString()}` : '• No expiry'}
                </p>
              </div>
              <button onClick={() => remove(n.id)} className="text-rose-500 hover:text-rose-700 cursor-pointer self-start"><Trash2 className="w-4 h-4" /></button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
