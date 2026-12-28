import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { BookOpen, Clock, ArrowRight, Loader2 } from 'lucide-react';
import PublicLayout from '../../components/PublicLayout';
import { api } from '../../api/client';

export default function Courses() {
  const [courses, setCourses] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api.get('/api/academics/courses')
      .then((res) => { if (res.success) setCourses(res.data || []); })
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  return (
    <PublicLayout>
      <div className="max-w-7xl mx-auto px-6 py-16 space-y-12">
        <div className="text-center max-w-2xl mx-auto space-y-3">
          <span className="text-xs font-bold uppercase tracking-wider text-emerald-600 bg-emerald-50 dark:bg-emerald-950 px-3 py-1 rounded-full border border-emerald-200 dark:border-emerald-800">Curriculum & Batches</span>
          <h1 className="text-3xl sm:text-5xl font-black tracking-tight">Our Academic Programs</h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">Live course catalog directly from our academy management system.</p>
        </div>

        {loading ? (
          <div className="py-12 flex justify-center"><Loader2 className="w-6 h-6 animate-spin text-emerald-600" /></div>
        ) : courses.length === 0 ? (
          <div className="p-12 text-center bg-slate-50 dark:bg-slate-900 rounded-3xl border border-slate-200 dark:border-slate-800 text-sm text-slate-500">
            Course catalog is being updated. Please contact the academy office for batch details.
          </div>
        ) : (
          <div className="grid md:grid-cols-3 gap-8">
            {courses.map((c) => (
              <div key={c.id} className="bg-white dark:bg-slate-900 border border-emerald-100 dark:border-slate-800 hover:border-emerald-400 p-8 rounded-3xl shadow-sm flex flex-col justify-between transition">
                <div className="space-y-3">
                  <span className="text-xs font-mono font-bold text-emerald-700 dark:text-emerald-300 bg-emerald-50 dark:bg-emerald-950 px-3 py-1 rounded-md inline-block">{c.code}</span>
                  <h2 className="text-xl font-bold">{c.name}</h2>
                  <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">{c.description || 'Comprehensive coaching program with regular testing and mentoring.'}</p>
                </div>
                <div className="pt-6 mt-6 border-t border-slate-100 dark:border-slate-800 space-y-3">
                  <div className="flex justify-between items-center text-xs text-slate-500">
                    <span className="flex items-center gap-1"><Clock className="w-3.5 h-3.5 text-emerald-600" /> {c.duration_months} Months</span>
                    <span className="flex items-center gap-1 font-bold text-emerald-700 dark:text-emerald-400"><BookOpen className="w-3.5 h-3.5" /> ₹{Number(c.base_fee).toLocaleString()}</span>
                  </div>
                  <Link to="/admissions" className="w-full py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold rounded-xl flex items-center justify-center gap-1.5">
                    Enquire Now <ArrowRight className="w-3.5 h-3.5" />
                  </Link>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </PublicLayout>
  );
}
