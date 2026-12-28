import React, { useState, useEffect, useCallback } from 'react';
import { Settings, Globe, Database, Save, Plus, Trash2, Download, Loader2 } from 'lucide-react';
import { api } from '../../api/client';

const SECTIONS = ['hero', 'about', 'course_card', 'achievement', 'faculty', 'gallery', 'testimonial', 'faq', 'contact'];

export default function AdminSettingsTab({ notify }) {
  const [subTab, setSubTab] = useState('settings');
  const [settings, setSettings] = useState({});
  const [content, setContent] = useState([]);
  const [sectionFilter, setSectionFilter] = useState('all');
  const [loading, setLoading] = useState(true);
  const [backingUp, setBackingUp] = useState('');

  const [contentForm, setContentForm] = useState({
    section_key: 'achievement', title: '', subtitle: '', body: '', image_url: '', sort_order: 0, is_published: true,
  });

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [sRes, cRes] = await Promise.allSettled([
        api.get('/api/admin/settings'),
        api.get(`/api/admin/content${sectionFilter !== 'all' ? `?section_key=${sectionFilter}` : ''}`),
      ]);
      if (sRes.status === 'fulfilled' && sRes.value?.success) setSettings(sRes.value.data || {});
      if (cRes.status === 'fulfilled' && cRes.value?.success) setContent(cRes.value.data || []);
    } catch (err) {
      notify?.('error', err.message);
    } finally {
      setLoading(false);
    }
  }, [sectionFilter, notify]);

  useEffect(() => { loadAll(); }, [loadAll]);

  const saveSettings = async (e) => {
    e.preventDefault();
    try {
      const res = await api.patch('/api/admin/settings', {
        academy_name: settings.academy_name,
        short_name: settings.short_name,
        tagline: settings.tagline,
        phone: settings.phone,
        alt_phone: settings.alt_phone,
        email: settings.email,
        address: settings.address,
        city: settings.city,
        website: settings.website,
        academic_year: settings.academic_year,
        receipt_prefix: settings.receipt_prefix,
        student_id_prefix: settings.student_id_prefix,
        default_late_fee: Number(settings.default_late_fee || 0),
        announcement_text: settings.announcement_text,
      });
      if (res.success) notify?.('success', 'Academy settings saved.');
    } catch (err) {
      notify?.('error', err.message);
    }
  };

  const addContent = async (e) => {
    e.preventDefault();
    try {
      const res = await api.post('/api/admin/content', contentForm);
      if (res.success) {
        notify?.('success', 'Website content saved.');
        setContentForm({ section_key: 'achievement', title: '', subtitle: '', body: '', image_url: '', sort_order: 0, is_published: true });
        loadAll();
      }
    } catch (err) {
      notify?.('error', err.message);
    }
  };

  const togglePublish = async (item) => {
    try {
      await api.patch(`/api/admin/content/${item.id}`, { is_published: !item.is_published });
      loadAll();
    } catch (err) {
      notify?.('error', err.message);
    }
  };

  const deleteContent = async (id) => {
    try {
      await api.delete(`/api/admin/content/${id}`);
      notify?.('success', 'Content removed.');
      loadAll();
    } catch (err) {
      notify?.('error', err.message);
    }
  };

  const runBackup = async (format) => {
    setBackingUp(format);
    try {
      await api.download(`/api/admin/backup?format=${format}`, `srr-backup.${format}`);
      notify?.('success', `Database backup downloaded (${format.toUpperCase()}).`);
    } catch (err) {
      notify?.('error', err.message || 'Backup failed');
    } finally {
      setBackingUp('');
    }
  };

  return (
    <div className="bg-white dark:bg-slate-900 border border-emerald-100 dark:border-slate-800 rounded-3xl p-6 sm:p-8 shadow-sm space-y-6">
      <div>
        <span className="text-xs font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/70 px-3 py-1 rounded-full border border-emerald-200 dark:border-emerald-800/60">
          System Configuration
        </span>
        <h2 className="text-2xl font-bold text-slate-900 dark:text-white mt-2">Settings, Website CMS & Backup</h2>
      </div>

      <div className="flex flex-wrap gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
        {[
          { id: 'settings', label: 'Academy Settings', icon: Settings },
          { id: 'content', label: 'Website Content CMS', icon: Globe },
          { id: 'backup', label: 'Database Backup', icon: Database },
        ].map((t) => {
          const Icon = t.icon;
          return (
            <button key={t.id} onClick={() => setSubTab(t.id)} className={`px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer ${subTab === t.id ? 'bg-emerald-600 text-white' : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300'}`}>
              <Icon className="w-3.5 h-3.5" /> {t.label}
            </button>
          );
        })}
      </div>

      {loading ? <div className="py-10 flex justify-center"><Loader2 className="w-5 h-5 animate-spin text-emerald-600" /></div> :
        subTab === 'settings' ? (
          <form onSubmit={saveSettings} className="grid sm:grid-cols-2 gap-4">
            {[
              ['academy_name', 'Academy Full Name'],
              ['short_name', 'Short Name / Brand'],
              ['tagline', 'Tagline'],
              ['academic_year', 'Academic Year'],
              ['phone', 'Primary Phone'],
              ['alt_phone', 'Alternate Phone'],
              ['email', 'Official Email'],
              ['city', 'City / District'],
              ['address', 'Full Campus Address'],
              ['website', 'Website URL'],
              ['receipt_prefix', 'Receipt Prefix (e.g. RCP)'],
              ['student_id_prefix', 'Student ID Prefix (e.g. SRR)'],
              ['default_late_fee', 'Default Late Fee (₹)'],
              ['announcement_text', 'Top Bar Announcement'],
            ].map(([key, label]) => (
              <label key={key} className="space-y-1 text-xs">
                <span className="font-bold text-slate-600 dark:text-slate-300">{label}</span>
                <input
                  type={key === 'default_late_fee' ? 'number' : 'text'}
                  value={settings[key] ?? ''}
                  onChange={(e) => setSettings({ ...settings, [key]: e.target.value })}
                  className="w-full px-3 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl"
                />
              </label>
            ))}
            <div className="sm:col-span-2 flex justify-end pt-2">
              <button type="submit" className="px-6 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer">
                <Save className="w-4 h-4" /> Save Academy Settings
              </button>
            </div>
          </form>
        ) : subTab === 'content' ? (
          <div className="space-y-5">
            <form onSubmit={addContent} className="grid sm:grid-cols-3 gap-3 p-4 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-2xl">
              <select value={contentForm.section_key} onChange={(e) => setContentForm({ ...contentForm, section_key: e.target.value })} className="px-3 py-2 bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded-xl text-xs font-semibold">
                {SECTIONS.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
              <input required placeholder="Title *" value={contentForm.title} onChange={(e) => setContentForm({ ...contentForm, title: e.target.value })} className="px-3 py-2 bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded-xl text-xs" />
              <input placeholder="Subtitle / Badge" value={contentForm.subtitle} onChange={(e) => setContentForm({ ...contentForm, subtitle: e.target.value })} className="px-3 py-2 bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded-xl text-xs" />
              <input placeholder="Image URL (optional)" value={contentForm.image_url} onChange={(e) => setContentForm({ ...contentForm, image_url: e.target.value })} className="sm:col-span-2 px-3 py-2 bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded-xl text-xs" />
              <input type="number" placeholder="Sort Order" value={contentForm.sort_order} onChange={(e) => setContentForm({ ...contentForm, sort_order: Number(e.target.value) })} className="px-3 py-2 bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded-xl text-xs" />
              <textarea rows={2} placeholder="Body / Description" value={contentForm.body} onChange={(e) => setContentForm({ ...contentForm, body: e.target.value })} className="sm:col-span-3 px-3 py-2 bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded-xl text-xs" />
              <div className="sm:col-span-3 flex justify-end">
                <button type="submit" className="px-5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold flex items-center gap-1 cursor-pointer"><Plus className="w-3.5 h-3.5" /> Add Content Item</button>
              </div>
            </form>

            <div className="flex items-center gap-2">
              <span className="text-xs font-bold text-slate-400">Section:</span>
              <select value={sectionFilter} onChange={(e) => setSectionFilter(e.target.value)} className="px-3 py-1.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-xs">
                <option value="all">All Sections</option>
                {SECTIONS.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            </div>

            <div className="space-y-2.5">
              {content.length === 0 ? <p className="text-sm text-slate-400 text-center py-6">No content entries added yet.</p> : content.map((item) => (
                <div key={item.id} className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 flex justify-between gap-3 text-xs">
                  <div>
                    <span className="font-mono text-[10px] font-bold uppercase px-2 py-0.5 rounded bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300">{item.section_key}</span>
                    <h4 className="font-bold text-sm text-slate-900 dark:text-white mt-1">{item.title}</h4>
                    <p className="text-slate-500">{item.subtitle || item.body}</p>
                  </div>
                  <div className="flex items-center gap-2 self-start">
                    <button onClick={() => togglePublish(item)} className={`px-2.5 py-1 rounded-lg font-bold cursor-pointer ${item.is_published ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-600'}`}>{item.is_published ? 'Published' : 'Draft'}</button>
                    <button onClick={() => deleteContent(item.id)} className="text-rose-500 hover:text-rose-700 cursor-pointer"><Trash2 className="w-4 h-4" /></button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <div className="p-6 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 space-y-4">
            <h3 className="text-base font-bold text-slate-900 dark:text-white">Download Live Database Snapshot</h3>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              Exports all academy tables from Supabase PostgreSQL into a downloadable backup file. User password hashes are automatically redacted for security, and each export is logged in the Activity Audit Logs.
            </p>
            <div className="flex flex-wrap gap-3">
              <button disabled={Boolean(backingUp)} onClick={() => runBackup('json')} className="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold flex items-center gap-2 cursor-pointer disabled:opacity-50">
                <Download className="w-4 h-4" /> {backingUp === 'json' ? 'Generating...' : 'Download JSON Backup'}
              </button>
              <button disabled={Boolean(backingUp)} onClick={() => runBackup('sql')} className="px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-xs font-bold flex items-center gap-2 cursor-pointer disabled:opacity-50">
                <Download className="w-4 h-4" /> {backingUp === 'sql' ? 'Generating...' : 'Download SQL Backup'}
              </button>
            </div>
          </div>
        )}
    </div>
  );
}
