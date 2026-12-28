import React, { useState, useEffect } from 'react';
import { Quote, Loader2 } from 'lucide-react';
import PublicLayout from '../../components/PublicLayout';
import { api } from '../../api/client';

export default function Testimonials() {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api.get('/api/admin/public/content?section_key=testimonial')
      .then((res) => { if (res.success) setItems(res.data || []); })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  return (
    <PublicLayout>
      <div className="max-w-6xl mx-auto px-6 py-16 space-y-12">
        <div className="text-center max-w-2xl mx-auto space-y-3">
          <span className="text-xs font-bold uppercase tracking-wider text-emerald-600 bg-emerald-50 dark:bg-emerald-950 px-3 py-1 rounded-full border border-emerald-200 dark:border-emerald-800">Voices of Success</span>
          <h1 className="text-3xl sm:text-5xl font-black tracking-tight">Student & Parent Testimonials</h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">Real stories shared by our achievers and their families.</p>
        </div>

        {loading ? (
          <div className="py-12 flex justify-center"><Loader2 className="w-6 h-6 animate-spin text-emerald-600" /></div>
        ) : items.length === 0 ? (
          <div className="p-12 text-center bg-slate-50 dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 text-sm text-slate-500">
            No testimonials published yet. Admins can add them in Settings &amp; CMS &rarr; Website Content CMS (section: <code>testimonial</code>).
          </div>
        ) : (
          <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-6">
            {items.map((item) => (
              <div key={item.id} className="p-7 rounded-3xl bg-white dark:bg-slate-900 border border-emerald-100 dark:border-slate-800 shadow-sm flex flex-col justify-between space-y-4">
                <Quote className="w-8 h-8 text-emerald-400 opacity-60" />
                <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed italic">"{item.body}"</p>
                <div className="pt-4 border-t border-slate-100 dark:border-slate-800">
                  <p className="font-bold text-sm">{item.title}</p>
                  {item.subtitle && <p className="text-xs text-emerald-600">{item.subtitle}</p>}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </PublicLayout>
  );
}
