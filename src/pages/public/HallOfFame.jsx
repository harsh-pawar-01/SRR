import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { Trophy, Award, Loader2 } from 'lucide-react';
import PublicLayout from '../../components/PublicLayout';
import { api } from '../../api/client';

export default function HallOfFame() {
  const [achievers, setAchievers] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api.get('/api/admin/public/content?section_key=achievement')
      .then((res) => { if (res.success) setAchievers(res.data || []); })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  return (
    <PublicLayout>
      <div className="max-w-7xl mx-auto px-6 py-16 space-y-12">
        <div className="text-center">
          <span className="text-xs font-bold uppercase tracking-wider text-emerald-600 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-950/70 px-3 py-1 rounded-full border border-emerald-200 dark:border-emerald-800/60 inline-flex items-center gap-1.5 mx-auto mb-3">
            <Trophy className="w-3.5 h-3.5" /> Results & Hall of Fame
          </span>
          <h1 className="text-3xl sm:text-5xl font-black tracking-tight">Celebrating Our Star Achievers</h1>
          <p className="text-slate-600 dark:text-slate-400 text-sm mt-3 max-w-xl mx-auto">Published results managed live via our Admin Website Content CMS.</p>
        </div>

        {loading ? (
          <div className="py-12 flex justify-center"><Loader2 className="w-6 h-6 animate-spin text-emerald-600" /></div>
        ) : achievers.length === 0 ? (
          <div className="p-12 text-center bg-slate-50 dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 text-sm text-slate-500">
            Achievers will appear here once published in Settings &amp; CMS &rarr; Website Content CMS (section: <code>achievement</code>).
          </div>
        ) : (
          <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-8">
            {achievers.map((item) => (
              <div key={item.id} className="bg-white dark:bg-slate-900/80 border border-emerald-100 dark:border-slate-800 rounded-3xl p-8 shadow-sm space-y-4">
                <div className="flex items-center gap-4">
                  {item.image_url ? (
                    <img src={item.image_url} alt={item.title} className="w-16 h-16 rounded-2xl object-cover border-2 border-emerald-500" />
                  ) : (
                    <div className="w-16 h-16 rounded-2xl bg-emerald-100 dark:bg-emerald-950 border-2 border-emerald-500 flex items-center justify-center text-emerald-800 dark:text-emerald-300 text-xl font-black">
                      {(item.title || 'A').charAt(0).toUpperCase()}
                    </div>
                  )}
                  <div>
                    <h3 className="text-lg font-bold">{item.title}</h3>
                    {item.subtitle && <span className="text-xs text-emerald-600 font-bold">{item.subtitle}</span>}
                  </div>
                </div>
                {item.body && <p className="text-sm text-slate-600 dark:text-slate-300 flex items-start gap-2"><Award className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" /> {item.body}</p>}
              </div>
            ))}
          </div>
        )}

        <div className="bg-emerald-900 dark:bg-emerald-950/90 border border-emerald-800 text-white rounded-3xl p-10 text-center space-y-5 shadow-xl">
          <h2 className="text-2xl sm:text-3xl font-bold">Want to see your name here next year?</h2>
          <Link to="/admissions" className="px-8 py-4 bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold rounded-2xl inline-block">
            Book Your Academic Consultation &rarr;
          </Link>
        </div>
      </div>
    </PublicLayout>
  );
}
