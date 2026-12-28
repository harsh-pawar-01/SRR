import React, { useState, useEffect } from 'react';
import { Award, Loader2 } from 'lucide-react';
import PublicLayout from '../../components/PublicLayout';
import { api } from '../../api/client';

export default function Faculty() {
  const [faculty, setFaculty] = useState([]);
  const [highlights, setHighlights] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    Promise.allSettled([
      api.get('/api/admin/public/faculty'),
      api.get('/api/admin/public/content?section_key=faculty'),
    ]).then(([fRes, hRes]) => {
      if (fRes.status === 'fulfilled' && fRes.value?.success) setFaculty(fRes.value.data || []);
      if (hRes.status === 'fulfilled' && hRes.value?.success) setHighlights(hRes.value.data || []);
    }).finally(() => setLoading(false));
  }, []);

  return (
    <PublicLayout>
      <div className="max-w-7xl mx-auto px-6 py-16 space-y-12">
        <div className="text-center max-w-2xl mx-auto space-y-3">
          <span className="text-xs font-bold uppercase tracking-wider text-emerald-600 bg-emerald-50 dark:bg-emerald-950 px-3 py-1 rounded-full border border-emerald-200 dark:border-emerald-800">Expert Mentors</span>
          <h1 className="text-3xl sm:text-5xl font-black tracking-tight">Our Faculty Team</h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">Dedicated educators guiding students across Physics, Chemistry, Mathematics, and Biology.</p>
        </div>

        {loading ? (
          <div className="py-12 flex justify-center"><Loader2 className="w-6 h-6 animate-spin text-emerald-600" /></div>
        ) : (
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {highlights.map((h) => (
              <div key={h.id} className="p-6 rounded-3xl bg-white dark:bg-slate-900 border border-emerald-100 dark:border-slate-800 shadow-sm space-y-3">
                {h.image_url && <img src={h.image_url} alt={h.title} className="w-full h-48 object-cover rounded-2xl" />}
                <span className="text-[10px] font-bold uppercase px-2.5 py-0.5 rounded bg-emerald-100 dark:bg-emerald-950 text-emerald-800 dark:text-emerald-300">{h.subtitle || 'Faculty'}</span>
                <h3 className="text-lg font-bold">{h.title}</h3>
                <p className="text-xs text-slate-600 dark:text-slate-400">{h.body}</p>
              </div>
            ))}
            {faculty.map((t) => (
              <div key={t.id} className="p-6 rounded-3xl bg-white dark:bg-slate-900 border border-emerald-100 dark:border-slate-800 shadow-sm flex items-start gap-4">
                <div className="w-14 h-14 rounded-2xl bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 font-black text-xl flex items-center justify-center shrink-0">
                  {(t.name || 'F').charAt(0).toUpperCase()}
                </div>
                <div className="space-y-1">
                  <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded bg-emerald-50 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300">{t.subject || 'Science'}</span>
                  <h3 className="text-base font-bold">{t.name}</h3>
                  <p className="text-xs text-slate-500 flex items-center gap-1"><Award className="w-3.5 h-3.5 text-emerald-600 shrink-0" /> {t.qualification || `Department of ${t.subject || 'Science'}`}</p>
                </div>
              </div>
            ))}
            {highlights.length === 0 && faculty.length === 0 && (
              <div className="sm:col-span-2 lg:col-span-3 p-12 text-center bg-slate-50 dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 text-sm text-slate-500">
                Faculty profiles will appear here once added in the Admin portal.
              </div>
            )}
          </div>
        )}
      </div>
    </PublicLayout>
  );
}
