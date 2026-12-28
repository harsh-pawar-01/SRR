import React, { useState } from 'react';
import { User, Lock, Camera, Save, Loader2 } from 'lucide-react';
import { api } from '../../api/client';

export default function StudentProfileTab({ user, studentRecord, onProfileUpdated, notify }) {
  const [form, setForm] = useState({
    phone: studentRecord?.mobile_no || user?.phone || '',
    email: studentRecord?.users?.email || user?.email || '',
    address: studentRecord?.address || user?.address || '',
  });
  const [pw, setPw] = useState({ currentPassword: '', newPassword: '', confirmPassword: '' });
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);

  const saveProfile = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await api.patch('/api/auth/profile', form);
      if (res.success) {
        onProfileUpdated?.(res.data);
        notify?.('success', 'Contact details updated.');
      }
    } catch (err) {
      notify?.('error', err.message);
    } finally {
      setSaving(false);
    }
  };

  const uploadPhoto = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const res = await api.upload('/api/auth/photo', fd);
      if (res.success) {
        onProfileUpdated?.({ photo_url: res.data.photo_url, photo_path: res.data.photo_path });
        notify?.('success', 'Profile photo updated.');
      }
    } catch (err) {
      notify?.('error', err.message);
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const changePassword = async (e) => {
    e.preventDefault();
    if (pw.newPassword !== pw.confirmPassword) {
      notify?.('error', 'New passwords do not match.');
      return;
    }
    setSaving(true);
    try {
      const res = await api.post('/api/auth/change-password', {
        currentPassword: pw.currentPassword,
        newPassword: pw.newPassword,
      });
      if (res.success) {
        setPw({ currentPassword: '', newPassword: '', confirmPassword: '' });
        notify?.('success', 'Password changed successfully.');
      }
    } catch (err) {
      notify?.('error', err.message);
    } finally {
      setSaving(false);
    }
  };

  const photoUrl = user?.photo_url || studentRecord?.photo_url;

  return (
    <div className="grid lg:grid-cols-2 gap-6">
      <div className="bg-white dark:bg-slate-900 border border-emerald-100 dark:border-slate-800 rounded-3xl p-6 sm:p-8 shadow-sm space-y-5">
        <div className="flex items-center gap-4">
          <div className="relative">
            {photoUrl ? (
              <img src={photoUrl} alt={user?.name} className="w-20 h-20 rounded-2xl object-cover border-2 border-emerald-500" />
            ) : (
              <div className="w-20 h-20 rounded-2xl bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 font-black text-3xl flex items-center justify-center">
                {(user?.name || 'S').charAt(0)}
              </div>
            )}
            <label className="absolute -bottom-1 -right-1 p-1.5 bg-emerald-600 text-white rounded-full cursor-pointer hover:bg-emerald-700">
              <Camera className="w-3.5 h-3.5" />
              <input type="file" accept="image/*" className="hidden" onChange={uploadPhoto} disabled={uploading} />
            </label>
          </div>
          <div>
            <h3 className="text-lg font-bold text-slate-900 dark:text-white flex items-center gap-1.5"><User className="w-4 h-4 text-emerald-600" /> {studentRecord?.users?.name || user?.name}</h3>
            <p className="text-xs font-mono text-emerald-600 font-bold">{studentRecord?.student_code || user?.username}</p>
            <p className="text-[11px] text-slate-500">Locked fields can only be edited by Reception / Admin.</p>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3 p-4 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 text-xs">
          <div><span className="text-slate-400 block">Class Grade</span><strong>{studentRecord?.class_grade || '-'}</strong></div>
          <div><span className="text-slate-400 block">Parent Name</span><strong>{studentRecord?.parent_name || '-'}</strong></div>
          <div><span className="text-slate-400 block">Course</span><strong>{studentRecord?.courses?.name || 'Unassigned'}</strong></div>
          <div><span className="text-slate-400 block">Batch</span><strong>{studentRecord?.batches?.name || 'Unassigned'}</strong></div>
          <div className="col-span-2"><span className="text-slate-400 block">College</span><strong>{studentRecord?.college_name || '-'}</strong></div>
        </div>

        <form onSubmit={saveProfile} className="space-y-3 text-xs">
          <label className="block space-y-1"><span className="font-bold">Mobile Number</span><input required value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} className="w-full px-3 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl" /></label>
          <label className="block space-y-1"><span className="font-bold">Email Address</span><input type="email" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className="w-full px-3 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl" /></label>
          <label className="block space-y-1"><span className="font-bold">Address</span><input required value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} className="w-full px-3 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl" /></label>
          <button type="submit" disabled={saving} className="px-5 py-2.5 bg-emerald-600 text-white rounded-xl font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50">
            {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />} Update Contact Info
          </button>
        </form>
      </div>

      <div className="bg-white dark:bg-slate-900 border border-emerald-100 dark:border-slate-800 rounded-3xl p-6 sm:p-8 shadow-sm space-y-4">
        <h3 className="text-lg font-bold text-slate-900 dark:text-white flex items-center gap-2"><Lock className="w-4 h-4 text-emerald-600" /> Change Password</h3>
        <form onSubmit={changePassword} className="space-y-3 text-xs">
          <label className="block space-y-1"><span className="font-bold">Current Password</span><input type="password" required value={pw.currentPassword} onChange={(e) => setPw({ ...pw, currentPassword: e.target.value })} className="w-full px-3 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl" /></label>
          <label className="block space-y-1"><span className="font-bold">New Password (min 6 chars)</span><input type="password" required minLength={6} value={pw.newPassword} onChange={(e) => setPw({ ...pw, newPassword: e.target.value })} className="w-full px-3 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl" /></label>
          <label className="block space-y-1"><span className="font-bold">Confirm New Password</span><input type="password" required minLength={6} value={pw.confirmPassword} onChange={(e) => setPw({ ...pw, confirmPassword: e.target.value })} className="w-full px-3 py-2.5 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl" /></label>
          <button type="submit" disabled={saving} className="px-5 py-2.5 bg-emerald-600 text-white rounded-xl font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50">
            {saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Lock className="w-3.5 h-3.5" />} Update Password
          </button>
        </form>
      </div>
    </div>
  );
}
