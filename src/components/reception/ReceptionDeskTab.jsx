import React, { useState, useEffect, useCallback } from 'react';
import { ClipboardList, ShieldAlert, CalendarCheck, MessageSquare, LogOut, Plus, Loader2 } from 'lucide-react';
import { api } from '../../api/client';
import { StatusBadge } from '../ConfirmModal';

export default function ReceptionDeskTab({ notify }) {
  const [subTab, setSubTab] = useState('visitors');
  const [visitors, setVisitors] = useState([]);
  const [complaints, setComplaints] = useState([]);
  const [leaves, setLeaves] = useState([]);
  const [messages, setMessages] = useState([]);
  const [loading, setLoading] = useState(true);

  const [vForm, setVForm] = useState({ visitor_name: '', phone: '', purpose: '', person_to_meet: '', id_proof: '', notes: '' });
  const [cForm, setCForm] = useState({ complainant_name: '', complainant_role: 'Parent', phone: '', category: 'General', subject: '', description: '', priority: 'Medium' });
  const [resNote, setResNote] = useState({});
  const [replyDraft, setReplyDraft] = useState({});

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [vRes, cRes, lRes, mRes] = await Promise.allSettled([
        api.get('/api/reception/visitors'),
        api.get('/api/reception/complaints'),
        api.get('/api/student-portal/leaves'),
        api.get('/api/student-portal/messages'),
      ]);
      if (vRes.status === 'fulfilled' && vRes.value?.success) setVisitors(vRes.value.data || []);
      if (cRes.status === 'fulfilled' && cRes.value?.success) setComplaints(cRes.value.data || []);
      if (lRes.status === 'fulfilled' && lRes.value?.success) setLeaves(lRes.value.data || []);
      if (mRes.status === 'fulfilled' && mRes.value?.success) setMessages(mRes.value.data || []);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { loadAll(); }, [loadAll]);

  const checkInVisitor = async (e) => {
    e.preventDefault();
    try {
      const res = await api.post('/api/reception/visitors', vForm);
      if (res.success) {
        notify?.('success', 'Visitor checked in.');
        setVForm({ visitor_name: '', phone: '', purpose: '', person_to_meet: '', id_proof: '', notes: '' });
        loadAll();
      }
    } catch (err) { notify?.('error', err.message); }
  };

  const checkOut = async (id) => {
    try {
      await api.patch(`/api/reception/visitors/${id}/checkout`, {});
      notify?.('success', 'Visitor checked out.');
      loadAll();
    } catch (err) { notify?.('error', err.message); }
  };

  const addComplaint = async (e) => {
    e.preventDefault();
    try {
      const res = await api.post('/api/reception/complaints', cForm);
      if (res.success) {
        notify?.('success', 'Complaint logged.');
        setCForm({ complainant_name: '', complainant_role: 'Parent', phone: '', category: 'General', subject: '', description: '', priority: 'Medium' });
        loadAll();
      }
    } catch (err) { notify?.('error', err.message); }
  };

  const updateComplaint = async (id, status) => {
    try {
      await api.patch(`/api/reception/complaints/${id}`, { status, resolution_notes: resNote[id] || '' });
      notify?.('success', `Complaint marked ${status}.`);
      loadAll();
    } catch (err) { notify?.('error', err.message); }
  };

  const reviewLeave = async (id, status) => {
    try {
      await api.patch(`/api/student-portal/leaves/${id}`, { status });
      notify?.('success', `Student leave ${status}.`);
      loadAll();
    } catch (err) { notify?.('error', err.message); }
  };

  const sendReply = async (id) => {
    const txt = replyDraft[id];
    if (!txt?.trim()) return;
    try {
      await api.patch(`/api/student-portal/messages/${id}/reply`, { reply_text: txt.trim(), status: 'Replied' });
      notify?.('success', 'Reply sent.');
      setReplyDraft((p) => ({ ...p, [id]: '' }));
      loadAll();
    } catch (err) { notify?.('error', err.message); }
  };

  return (
    <div className="bg-white dark:bg-slate-900 border border-emerald-100 dark:border-slate-800 rounded-3xl p-6 sm:p-8 shadow-sm space-y-6">
      <div className="flex flex-wrap gap-2 border-b border-slate-200 dark:border-slate-800 pb-3">
        {[
          { id: 'visitors', label: `Visitors (${visitors.filter((v) => !v.check_out_at).length} active)`, icon: ClipboardList },
          { id: 'complaints', label: `Complaints (${complaints.filter((c) => c.status === 'Open').length} open)`, icon: ShieldAlert },
          { id: 'leaves', label: `Student Leaves (${leaves.filter((l) => l.status === 'Pending').length})`, icon: CalendarCheck },
          { id: 'messages', label: `Student Messages (${messages.filter((m) => m.status === 'Open').length})`, icon: MessageSquare },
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
        subTab === 'visitors' ? (
          <div className="space-y-5">
            <form onSubmit={checkInVisitor} className="grid sm:grid-cols-3 gap-3 p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-xs">
              <input required placeholder="Visitor Name *" value={vForm.visitor_name} onChange={(e) => setVForm({ ...vForm, visitor_name: e.target.value })} className="px-3 py-2 bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded-xl" />
              <input placeholder="Phone" value={vForm.phone} onChange={(e) => setVForm({ ...vForm, phone: e.target.value })} className="px-3 py-2 bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded-xl" />
              <input required placeholder="Purpose of Visit *" value={vForm.purpose} onChange={(e) => setVForm({ ...vForm, purpose: e.target.value })} className="px-3 py-2 bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded-xl" />
              <input placeholder="Person to Meet" value={vForm.person_to_meet} onChange={(e) => setVForm({ ...vForm, person_to_meet: e.target.value })} className="px-3 py-2 bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded-xl" />
              <input placeholder="ID Proof (optional)" value={vForm.id_proof} onChange={(e) => setVForm({ ...vForm, id_proof: e.target.value })} className="px-3 py-2 bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded-xl" />
              <button type="submit" className="px-4 py-2 bg-emerald-600 text-white rounded-xl font-bold flex items-center justify-center gap-1 cursor-pointer"><Plus className="w-3.5 h-3.5" /> Check In Visitor</button>
            </form>
            <div className="space-y-2">
              {visitors.map((v) => (
                <div key={v.id} className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 flex justify-between items-center text-xs">
                  <div>
                    <p className="font-bold text-sm">{v.visitor_name} <span className="text-slate-400 font-normal">({v.phone || '-'})</span></p>
                    <p className="text-slate-500">{v.purpose} {v.person_to_meet ? `• Meeting: ${v.person_to_meet}` : ''}</p>
                    <p className="text-[11px] text-slate-400">In: {new Date(v.check_in_at).toLocaleString()} {v.check_out_at ? `• Out: ${new Date(v.check_out_at).toLocaleString()}` : ''}</p>
                  </div>
                  {!v.check_out_at ? (
                    <button onClick={() => checkOut(v.id)} className="px-3 py-1.5 bg-amber-600 text-white rounded-xl font-bold flex items-center gap-1 cursor-pointer"><LogOut className="w-3.5 h-3.5" /> Check Out</button>
                  ) : <StatusBadge status="Closed" />}
                </div>
              ))}
            </div>
          </div>
        ) : subTab === 'complaints' ? (
          <div className="space-y-5">
            <form onSubmit={addComplaint} className="grid sm:grid-cols-3 gap-3 p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-xs">
              <input required placeholder="Complainant Name *" value={cForm.complainant_name} onChange={(e) => setCForm({ ...cForm, complainant_name: e.target.value })} className="px-3 py-2 bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded-xl" />
              <select value={cForm.complainant_role} onChange={(e) => setCForm({ ...cForm, complainant_role: e.target.value })} className="px-3 py-2 bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded-xl">{['Parent', 'Student', 'Staff', 'Visitor', 'Other'].map((r) => <option key={r}>{r}</option>)}</select>
              <select value={cForm.category} onChange={(e) => setCForm({ ...cForm, category: e.target.value })} className="px-3 py-2 bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded-xl">{['General', 'Academic', 'Fee', 'Facility', 'Behavior', 'Other'].map((c) => <option key={c}>{c}</option>)}</select>
              <input required placeholder="Subject *" value={cForm.subject} onChange={(e) => setCForm({ ...cForm, subject: e.target.value })} className="sm:col-span-2 px-3 py-2 bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded-xl" />
              <select value={cForm.priority} onChange={(e) => setCForm({ ...cForm, priority: e.target.value })} className="px-3 py-2 bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded-xl"><option value="Low">Low Priority</option><option value="Medium">Medium</option><option value="High">High</option></select>
              <textarea required rows={2} placeholder="Complaint details *" value={cForm.description} onChange={(e) => setCForm({ ...cForm, description: e.target.value })} className="sm:col-span-3 px-3 py-2 bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded-xl" />
              <div className="sm:col-span-3 flex justify-end"><button type="submit" className="px-5 py-2 bg-emerald-600 text-white rounded-xl font-bold cursor-pointer">Log Complaint</button></div>
            </form>
            <div className="space-y-3">
              {complaints.map((c) => (
                <div key={c.id} className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 space-y-2 text-xs">
                  <div className="flex justify-between items-center flex-wrap gap-2">
                    <div><strong className="text-sm">{c.subject}</strong> <span className="text-slate-400">({c.complainant_name} • {c.category} • {c.priority})</span></div>
                    <StatusBadge status={c.status} />
                  </div>
                  <p className="text-slate-600 dark:text-slate-300">{c.description}</p>
                  {c.status !== 'Resolved' && c.status !== 'Closed' && (
                    <div className="flex flex-wrap gap-2">
                      <input placeholder="Resolution note" value={resNote[c.id] || ''} onChange={(e) => setResNote((p) => ({ ...p, [c.id]: e.target.value }))} className="flex-1 min-w-[160px] px-2.5 py-1.5 bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded-lg" />
                      <button onClick={() => updateComplaint(c.id, 'In Progress')} className="px-3 py-1.5 bg-blue-600 text-white rounded-lg font-bold cursor-pointer">In Progress</button>
                      <button onClick={() => updateComplaint(c.id, 'Resolved')} className="px-3 py-1.5 bg-emerald-600 text-white rounded-lg font-bold cursor-pointer">Resolve</button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        ) : subTab === 'leaves' ? (
          <div className="space-y-2.5">
            {leaves.length === 0 ? <p className="text-sm text-slate-400 text-center py-8">No student leave requests.</p> : leaves.map((l) => (
              <div key={l.id} className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 flex flex-wrap justify-between items-center gap-3 text-xs">
                <div>
                  <p className="font-bold text-sm">{l.students?.users?.name} ({l.students?.class_grade})</p>
                  <p className="text-slate-500">{l.from_date} to {l.to_date} ({l.days} day(s)) • "{l.reason}"</p>
                </div>
                {l.status === 'Pending' ? (
                  <div className="flex gap-2">
                    <button onClick={() => reviewLeave(l.id, 'Approved')} className="px-3 py-1.5 bg-emerald-600 text-white rounded-lg font-bold cursor-pointer">Approve</button>
                    <button onClick={() => reviewLeave(l.id, 'Rejected')} className="px-3 py-1.5 bg-rose-600 text-white rounded-lg font-bold cursor-pointer">Reject</button>
                  </div>
                ) : <StatusBadge status={l.status} />}
              </div>
            ))}
          </div>
        ) : (
          <div className="space-y-3">
            {messages.length === 0 ? <p className="text-sm text-slate-400 text-center py-8">No student messages.</p> : messages.map((m) => (
              <div key={m.id} className="p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 space-y-2 text-xs">
                <div className="flex justify-between"><strong>{m.subject} — {m.sender_name}</strong><StatusBadge status={m.status} /></div>
                <p className="text-slate-600 dark:text-slate-300">{m.message}</p>
                {m.reply_text ? (
                  <p className="p-2.5 rounded-lg bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-200"><strong>Replied:</strong> {m.reply_text}</p>
                ) : (
                  <div className="flex gap-2">
                    <input placeholder="Type reply..." value={replyDraft[m.id] || ''} onChange={(e) => setReplyDraft((p) => ({ ...p, [m.id]: e.target.value }))} className="flex-1 px-3 py-1.5 bg-white dark:bg-slate-700 border border-slate-200 dark:border-slate-600 rounded-lg" />
                    <button onClick={() => sendReply(m.id)} className="px-4 py-1.5 bg-emerald-600 text-white rounded-lg font-bold cursor-pointer">Reply</button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
    </div>
  );
}
