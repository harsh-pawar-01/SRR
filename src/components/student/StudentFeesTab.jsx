import React, { useState, useEffect, useCallback } from 'react';
import { CreditCard, Receipt, Loader2, CheckCircle2 } from 'lucide-react';
import { api } from '../../api/client';
import { StatusBadge } from '../ConfirmModal';
import { exportReceiptPDF } from '../../utils/exportUtils';

const loadRazorpaySDK = () =>
  new Promise((resolve) => {
    if (window.Razorpay) return resolve(true);
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.onload = () => resolve(true);
    script.onerror = () => resolve(false);
    document.body.appendChild(script);
  });

export default function StudentFeesTab({ user, notify }) {
  const [fees, setFees] = useState([]);
  const [loading, setLoading] = useState(true);
  const [payAmount, setPayAmount] = useState('');
  const [paying, setPaying] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get('/api/fees');
      if (res.success) setFees(res.data || []);
    } catch (err) {
      notify?.('error', err.message);
    } finally {
      setLoading(false);
    }
  }, [notify]);

  useEffect(() => { load(); }, [load]);

  const downloadReceipt = async (paymentId) => {
    try {
      const res = await api.get(`/api/fees/receipts/${paymentId}`);
      if (res.success) exportReceiptPDF(res.data.payment, res.data.settings);
    } catch (err) {
      notify?.('error', err.message || 'Could not load receipt');
    }
  };

  const handlePayOnline = async (fee) => {
    const balance = Number(fee.balance_due ?? (Number(fee.total_amount) - Number(fee.paid_amount)));
    const amountToPay = Number(payAmount) || balance;
    if (amountToPay <= 0 || amountToPay > balance) {
      notify?.('error', `Enter an amount between ₹1 and ₹${balance.toLocaleString()}.`);
      return;
    }

    setPaying(true);
    try {
      const sdkLoaded = await loadRazorpaySDK();
      if (!sdkLoaded) throw new Error('Razorpay SDK failed to load. Check your internet connection.');

      const orderRes = await api.post(`/api/fees/${fee.id}/create-order`, { amountToPay });
      if (!orderRes.success || !orderRes.data) throw new Error(orderRes.message || 'Could not create order');

      const { orderId, amount, currency, keyId } = orderRes.data;
      const rzp = new window.Razorpay({
        key: keyId,
        amount,
        currency,
        name: 'SRR Academy of Science',
        description: `Fee payment for ${user?.name || 'Student'}`,
        order_id: orderId,
        prefill: { name: user?.name, contact: user?.phone, email: user?.email },
        theme: { color: '#059669' },
        handler: async (response) => {
          try {
            const verifyRes = await api.post(`/api/fees/${fee.id}/verify-payment`, {
              razorpay_order_id: response.razorpay_order_id,
              razorpay_payment_id: response.razorpay_payment_id,
              razorpay_signature: response.razorpay_signature,
            });
            if (verifyRes.success) {
              notify?.('success', `Payment of ₹${amountToPay.toLocaleString()} verified & receipt issued!`);
              setPayAmount('');
              load();
            } else {
              notify?.('error', verifyRes.message || 'Payment verification failed');
            }
          } catch (vErr) {
            notify?.('error', vErr.message || 'Payment verification failed');
          }
        },
      });
      rzp.open();
    } catch (err) {
      notify?.('error', err.message || 'Failed to initialize payment');
    } finally {
      setPaying(false);
    }
  };

  if (loading) return <div className="p-10 bg-white dark:bg-slate-900 rounded-3xl flex justify-center"><Loader2 className="w-6 h-6 animate-spin text-emerald-600" /></div>;

  return (
    <div className="space-y-6">
      {fees.length === 0 ? (
        <div className="bg-white dark:bg-slate-900 border border-emerald-100 dark:border-slate-800 rounded-3xl p-10 text-center text-sm text-slate-400">
          No fee ledger assigned to your account yet.
        </div>
      ) : fees.map((fee) => {
        const net = Number(fee.net_payable ?? (Number(fee.total_amount) - Number(fee.scholarship_amount || 0) + Number(fee.late_fee_amount || 0)));
        const balance = Number(fee.balance_due ?? Math.max(0, net - Number(fee.paid_amount)));
        return (
          <div key={fee.id} className="bg-white dark:bg-slate-900 border border-emerald-100 dark:border-slate-800 rounded-3xl p-6 sm:p-8 shadow-sm space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-xl font-bold text-slate-900 dark:text-white flex items-center gap-2"><CreditCard className="w-5 h-5 text-emerald-600" /> Fee Ledger</h3>
                <p className="text-xs text-slate-500">Due Date: {fee.due_date} • Net Payable: <strong className="text-slate-700 dark:text-slate-200">₹{net.toLocaleString()}</strong></p>
              </div>
              <StatusBadge status={fee.status} />
            </div>

            <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 text-center">
              <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800"><span className="text-[10px] text-slate-400 block uppercase font-bold">Gross Fee</span><strong>₹{Number(fee.total_amount).toLocaleString()}</strong></div>
              <div className="p-3 rounded-2xl bg-blue-50 dark:bg-blue-950/40"><span className="text-[10px] text-blue-600 block uppercase font-bold">Scholarship</span><strong className="text-blue-700 dark:text-blue-300">-₹{Number(fee.scholarship_amount || 0).toLocaleString()}</strong></div>
              <div className="p-3 rounded-2xl bg-rose-50 dark:bg-rose-950/40"><span className="text-[10px] text-rose-600 block uppercase font-bold">Late Fee</span><strong className="text-rose-700 dark:text-rose-300">+₹{Number(fee.late_fee_amount || 0).toLocaleString()}</strong></div>
              <div className="p-3 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40"><span className="text-[10px] text-emerald-600 block uppercase font-bold">Paid</span><strong className="text-emerald-700 dark:text-emerald-300">₹{Number(fee.paid_amount).toLocaleString()}</strong></div>
              <div className="p-3 rounded-2xl bg-amber-50 dark:bg-amber-950/40"><span className="text-[10px] text-amber-600 block uppercase font-bold">Balance Due</span><strong className="text-amber-700 dark:text-amber-300">₹{balance.toLocaleString()}</strong></div>
            </div>

            {balance > 0 ? (
              <div className="p-5 rounded-2xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="text-xs">
                  <p className="font-bold text-sm text-slate-900 dark:text-white">Pay Online with Razorpay</p>
                  <p className="text-slate-500">Server-verified HMAC signature checkout (UPI, Cards, Net Banking).</p>
                </div>
                <div className="flex items-center gap-2">
                  <input type="number" min="1" max={balance} placeholder={`Amount (max ₹${balance})`} value={payAmount} onChange={(e) => setPayAmount(e.target.value)} className="w-40 px-3 py-2 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 rounded-xl text-xs font-bold" />
                  <button onClick={() => handlePayOnline(fee)} disabled={paying} className="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50">
                    {paying ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <CreditCard className="w-3.5 h-3.5" />} Pay Now
                  </button>
                </div>
              </div>
            ) : (
              <div className="p-4 rounded-2xl bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 text-xs font-bold flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4" /> All dues cleared for this fee ledger!
              </div>
            )}

            {(fee.fee_payments || []).length > 0 && (
              <div className="space-y-2">
                <h4 className="text-xs font-bold uppercase text-slate-400">Payment History & Receipts</h4>
                {fee.fee_payments.map((p) => (
                  <div key={p.id} className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-700 flex items-center justify-between gap-3 text-xs">
                    <div>
                      <p className="font-bold">{p.receipt_number || 'Payment'} • ₹{Number(p.amount).toLocaleString()} ({p.method})</p>
                      <p className="text-slate-400">{new Date(p.paid_at).toLocaleString()}</p>
                    </div>
                    <button onClick={() => downloadReceipt(p.id)} className="px-3 py-1.5 bg-white dark:bg-slate-700 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300 rounded-lg font-bold flex items-center gap-1 cursor-pointer">
                      <Receipt className="w-3.5 h-3.5" /> PDF Receipt
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
