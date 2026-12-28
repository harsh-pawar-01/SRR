import React, { useState, useEffect, useCallback } from 'react';
import { CalendarCheck, MessageSquare, Star, Send, Megaphone, Loader2 } from 'lucide-react';
import { api } from '../../api/client';
import { StatusBadge } from '../ConfirmModal';

export default function StudentConnectTab({ notify }) {
  const [subTab, setSubTab] = useState('notices');
  const [notices, setNotices] = useState([]);
  const [leaves, setLeaves] = useState([]);
  const [messages, setMessages] = useState([]);
  const [feedback, setFeedback] = useState([]);
  const [teachers, setTeachers] = useState([]);
  const [loading, setLoading] = useState(true);

  const [leaveForm, setLeaveForm] = useState({ from_date: '', to_date: '', reason: '' });
  const [msgForm, setMsgForm] = useState({ recipient_type: 'reception', recipient_user_id: '', subject: '', message: '' });
  const [fbForm, setFbForm] = useState({ category: 'General', subject_name: '', rating: 5, comment: '', is_anonymous: false });

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [nRes, lRes, mRes, fRes, aRes] = await Promise.allSettled([
        api.get('/api/notices'),
        api.get('/api/student-portal/leaves'),
        api.get('/api/student-portal/messages'),
        api.get('/api/student-portal/feedback'),
        api.get('/api/student-portal/academics'),
      ]);
      if (nRes.status === 'fulfilled' && nRes.value?.success) setNotices(nRes.value.data || []);
      if (lRes.status === 'fulfilled' && lRes.value?.success) setLeaves(lRes.value.data || []);
      if (mRes.status === 'fulfilled' && mRes.value?.success) setMessages(mRes.value.data || []);
      if (fRes.status === 'fulfilled' && fRes.value?.success) setFeedback(fRes.value.data || []);
      if (aRes.status === 'fulfilled' && aRes.value?.success) setTeachers(aRes.value.data?.teachers || []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { loadAll(); }, [loadAll]);

  const submitLeave = async (e) => {
    e.preventDefault();
    try {
      const res = await api.post('/api/student-portal/leaves', leaveForm);
      if (res.success) {
        notify?.('success', 'Leave request submitted!');
        setLeaveForm({ from_date: '', to_date: '', reason: '' });
        loadAll();
      }
    } catch (err) {
      notify?.('error', err.message);
    }
  };

  const sendMessage = async (e) => {
    e.preventDefault();
    try {
      const res = await api.post('/api/student-portal/messages', msgForm);
      if (res.success) {
        notify?.('success', 'Message sent!');
        setMsgForm({ recipient_type: 'reception', recipient_user_id: '', subject: '', message: '' });
        loadAll();
      }
    } catch (err) {
      notify?.('error', err.message);
    }
  };

  const submitFeedback = async (e) => {
    e.preventDefault();
    try {
      const res = await api.post('/api/student-portal/feedback', fbForm);
      if (res.success) {
        notify?.('success', res.message);
        setFbForm({ category: 'General', subject_name: '', rating: 5, comment: '', is_anonymous: false });
        loadAll();
      }
    } catch (err) {
      notify?.('error', err.message);
    }
  };

  return (
    <div className="bg-white dark:bg-slate-900 border border-emerald-100 dark:border-slate-800 rounded-3xl p-6 sm:p-8 shadow-sm space-y-6">
      <div className="flex flex-wrap gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
        {[
          { id: 'notices', label: `Notices (${notices.length})`, icon: Megaphone },
          { id: 'leaves', label: 'Leave Requests', icon: CalendarCheck },
          { id: 'messages', label: 'Contact Teacher / Desk', icon: MessageSquare },
          { id: 'feedback', label: 'Feedback', icon: Star },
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
        subTab === 'notices' ? (
          <div className="space-y-3">
            {notices.length === 0 ? <p className="text-sm text-slate-400 text-center py-8">No notices right now.</p> : notices.map((n) => (
              <div key={n.id} className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 text-xs space-y-1">
                <div className="flex items-center gap-2"><strong className="text-sm text-slate-900 dark:text-white">{n.title}</strong><span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded bg-emerald-100 dark:bg-emerald-950 text-emerald-700">{n.priority}</span></div>
                <p className="text-slate-600 dark:text-slate-300">{n.body}</p>
                <span className="text-[10px] text-slate-400">From {n.created_by_name} • {new Date(n.created_at).toLocaleDateString()}</span>
              </div>
            ))}
          </div>
        ) : subTab === 'leaves' ? (
          <div className="space-y-5">
            <form onSubmit={submitLeave} className="grid sm:grid-cols-2 gap-3 p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-xs">
              <label className="space-y-1"><span className="font-bold">From Date</span><input required type="date" value={leaveForm.from_date} onChange={(e) => setLeaveForm({ ...leaveForm, from_date: e.target.value })} className="w-full px-3 py-2 bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded-xl" /></label>
              <label className="space-y-1"><span className="font-bold">To Date</span><input required type="date" value={leaveForm.to_date} onChange={(e) => setLeaveForm({ ...leaveForm, to_date: e.target.value })} className="w-full px-3 py-2 bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded-xl" /></label>
              <textarea required rows={2} placeholder="Reason for leave *" value={leaveForm.reason} onChange={(e) => setLeaveForm({ ...leaveForm, reason: e.target.value })} className="sm:col-span-2 px-3 py-2 bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded-xl" />
              <div className="sm:col-span-2 flex justify-end"><button type="submit" className="px-5 py-2 bg-emerald-600 text-white rounded-xl font-bold flex items-center gap-1.5 cursor-pointer"><Send className="w-3.5 h-3.5" /> Submit Request</button></div>
            </form>
            <div className="space-y-2.5">
              {leaves.length === 0 ? <p className="text-sm text-slate-400 text-center py-6">No leave requests submitted.</p> : leaves.map((l) => (
                <div key={l.id} className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 flex justify-between items-center text-xs">
                  <div>
                    <p className="font-bold">{l.from_date} to {l.to_date} ({l.days} day(s))</p>
                    <p className="text-slate-500">"{l.reason}"</p>
                    {l.review_remark && <p className="text-emerald-600 mt-0.5">Response: {l.review_remark}</p>}
                  </div>
                  <StatusBadge status={l.status} />
                </div>
              ))}
            </div>
          </div>
        ) : subTab === 'messages' ? (
          <div className="space-y-5">
            <form onSubmit={sendMessage} className="space-y-3 p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-xs">
              <div className="grid sm:grid-cols-2 gap-3">
                <select value={msgForm.recipient_type} onChange={(e) => setMsgForm({ ...msgForm, recipient_type: e.target.value, recipient_user_id: '' })} className="px-3 py-2 bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded-xl font-semibold">
                  <option value="reception">Reception Desk</option>
                  <option value="teacher">Subject Teacher</option>
                  <option value="admin">Admin Directorate</option>
                </select>
                {msgForm.recipient_type === 'teacher' && (
                  <select required value={msgForm.recipient_user_id} onChange={(e) => setMsgForm({ ...msgForm, recipient_user_id: e.target.value })} className="px-3 py-2 bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded-xl">
                    <option value="">Select Teacher *</option>
                    {teachers.map((t) => <option key={t.teacher_id} value={t.teacher_id}>{t.name} ({t.subject_name})</option>)}
                  </select>
                )}
              </div>
              <input required placeholder="Subject *" value={msgForm.subject} onChange={(e) => setMsgForm({ ...msgForm, subject: e.target.value })} className="w-full px-3 py-2 bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded-xl" />
              <textarea required rows={3} placeholder="Write your message *" value={msgForm.message} onChange={(e) => setMsgForm({ ...msgForm, message: e.target.value })} className="w-full px-3 py-2 bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded-xl" />
              <div className="flex justify-end"><button type="submit" className="px-5 py-2 bg-emerald-600 text-white rounded-xl font-bold flex items-center gap-1.5 cursor-pointer"><Send className="w-3.5 h-3.5" /> Send Message</button></div>
            </form>
            <div className="space-y-2.5">
              {messages.length === 0 ? <p className="text-sm text-slate-400 text-center py-6">No messages sent yet.</p> : messages.map((m) => (
                <div key={m.id} className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 text-xs space-y-1.5">
                  <div className="flex justify-between items-center"><strong className="text-sm">{m.subject}</strong><StatusBadge status={m.status} /></div>
                  <p className="text-slate-600 dark:text-slate-300">{m.message}</p>
                  {m.reply_text && <div className="p-2.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200"><strong>Reply ({m.replied_by_name}):</strong> {m.reply_text}</div>}
                </div>
              ))}
            </div>
          </div>
        ) : (
          <div className="space-y-5">
            <form onSubmit={submitFeedback} className="space-y-3 p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-xs">
              <div className="grid sm:grid-cols-3 gap-3">
                <select value={fbForm.category} onChange={(e) => setFbForm({ ...fbForm, category: e.target.value })} className="px-3 py-2 bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded-xl">
                  {['General', 'Teaching', 'Course Content', 'Facilities', 'Support', 'Other'].map((c) => <option key={c}>{c}</option>)}
                </select>
                <input placeholder="Subject (optional)" value={fbForm.subject_name} onChange={(e) => setFbForm({ ...fbForm, subject_name: e.target.value })} className="px-3 py-2 bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded-xl" />
                <select value={fbForm.rating} onChange={(e) => setFbForm({ ...fbForm, rating: Number(e.target.value) })} className="px-3 py-2 bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded-xl font-bold">
                  {[5, 4, 3, 2, 1].map((r) => <option key={r} value={r}>{'★'.repeat(r)} ({r}/5)</option>)}
                </select>
              </div>
              <textarea required rows={3} placeholder="Share your honest feedback *" value={fbForm.comment} onChange={(e) => setFbForm({ ...fbForm, comment: e.target.value })} className="w-full px-3 py-2 bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded-xl" />
              <div className="flex items-center justify-between">
                <label className="flex items-center gap-2 cursor-pointer"><input type="checkbox" checked={fbForm.is_anonymous} onChange={(e) => setFbForm({ ...fbForm, is_anonymous: e.target.checked })} /> Submit anonymously</label>
                <button type="submit" className="px-5 py-2 bg-emerald-600 text-white rounded-xl font-bold cursor-pointer">Submit Feedback</button>
              </div>
            </form>
            <div className="space-y-2">
              {feedback.map((f) => (
                <div key={f.id} className="p-3.5 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 text-xs">
                  <div className="flex justify-between"><strong>{f.category}</strong><span className="text-amber-500 font-bold">{'★'.repeat(f.rating)}</span></div>
                  <p className="text-slate-600 dark:text-slate-300 mt-1">{f.comment}</p>
                </div>
              ))}
            </div>
          </div>
        )}
    </div>
  );
}
