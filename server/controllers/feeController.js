/**
 * feeController.js
 * Fee structures, scholarships, late fees, installments, receipts, reports & Razorpay.
 */

const crypto = require('crypto');
const Razorpay = require('razorpay');
const { z } = require('zod');
const supabase = require('../config/supabase');
const { computeFeeNetPayable, computeFeeStatus } = require('../utils/grading');
const { logActivity } = require('../utils/activityLogger');

exports._razorpayInstance = null;
const getRazorpayInstance = () => {
    if (exports._razorpayInstance) return exports._razorpayInstance;
    if (!process.env.RAZORPAY_KEY_ID || !process.env.RAZORPAY_KEY_SECRET) return null;
    return new Razorpay({
        key_id: process.env.RAZORPAY_KEY_ID,
        key_secret: process.env.RAZORPAY_KEY_SECRET,
    });
};

exports.createFeeSchema = z.object({
    body: z.object({
        studentId: z.string().uuid('Valid student ID is required'),
        totalAmount: z.coerce.number().positive('Total amount must be greater than 0'),
        scholarshipAmount: z.coerce.number().min(0).optional(),
        scholarshipReason: z.string().optional().nullable(),
        lateFeeAmount: z.coerce.number().min(0).optional(),
        dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Due date must be formatted as YYYY-MM-DD'),
        courseId: z.string().uuid().optional().nullable().or(z.literal('')),
        batchId: z.string().uuid().optional().nullable().or(z.literal('')),
        notes: z.string().optional().nullable(),
        installments: z
            .array(
                z.object({
                    title: z.string().min(1),
                    amount: z.coerce.number().positive(),
                    dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
                })
            )
            .optional(),
    }),
});

exports.updateFeeSchema = z.object({
    body: z.object({
        totalAmount: z.coerce.number().min(0).optional(),
        scholarshipAmount: z.coerce.number().min(0).optional(),
        scholarshipReason: z.string().optional().nullable(),
        lateFeeAmount: z.coerce.number().min(0).optional(),
        dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
        notes: z.string().optional().nullable(),
    }),
});

exports.manualPaymentSchema = z.object({
    body: z.object({
        amount: z.coerce.number().positive('Payment amount must be greater than 0'),
        method: z.enum(['CASH', 'MANUAL', 'CHEQUE', 'UPI']).default('CASH'),
        remarks: z.string().optional().nullable(),
        installmentId: z.string().uuid().optional().nullable(),
    }),
});

exports.installmentSchema = z.object({
    body: z.object({
        title: z.string().min(1, 'Installment title is required').trim(),
        amount: z.coerce.number().positive('Amount must be greater than 0'),
        lateFee: z.coerce.number().min(0).optional(),
        dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Due date must be YYYY-MM-DD'),
    }),
});

exports.createOrderSchema = z.object({
    body: z.object({
        amountToPay: z.coerce.number().positive('Amount to pay must be greater than 0'),
    }),
});

exports.verifyPaymentSchema = z.object({
    body: z.object({
        razorpay_order_id: z.string().min(1),
        razorpay_payment_id: z.string().min(1),
        razorpay_signature: z.string().min(1),
    }),
});

/**
 * @desc    Get fee records with installments & payment history
 * @route   GET /api/fees
 * @access  Private
 */
exports.getFees = async (req, res, next) => {
    try {
        const { student_id, status, class_grade, batch_id } = req.query;

        let query = supabase
            .from('fees')
            .select(`
                id,
                student_id,
                course_id,
                batch_id,
                total_amount,
                paid_amount,
                scholarship_amount,
                scholarship_reason,
                late_fee_amount,
                status,
                due_date,
                notes,
                created_at,
                updated_at,
                students (
                    id,
                    student_code,
                    mobile_no,
                    parent_name,
                    parent_mobile_no,
                    class_grade,
                    batch_id,
                    users (name, username, phone, email)
                ),
                fee_installments (
                    id,
                    installment_no,
                    title,
                    amount,
                    late_fee,
                    paid_amount,
                    due_date,
                    status,
                    paid_at
                ),
                fee_payments (
                    id,
                    receipt_number,
                    amount,
                    method,
                    razorpay_payment_id,
                    razorpay_order_id,
                    remarks,
                    installment_id,
                    paid_at
                )
            `)
            .order('created_at', { ascending: false });

        if (req.user.role === 'student') {
            if (!req.user.studentId) {
                return res.status(404).json({ success: false, message: 'Student profile not linked to user account' });
            }
            query = query.eq('student_id', req.user.studentId);
        } else {
            if (student_id) query = query.eq('student_id', student_id);
            if (status && status !== 'All') query = query.eq('status', status);
            if (batch_id && batch_id !== 'All') query = query.eq('batch_id', batch_id);
        }

        const { data: fees, error } = await query;

        if (error) {
            return res.status(500).json({ success: false, message: error.message });
        }

        let result = (fees || []).map((f) => {
            const netPayable = computeFeeNetPayable(f);
            const balance = Math.max(0, netPayable - Number(f.paid_amount || 0));
            return {
                ...f,
                net_payable: netPayable,
                balance_due: balance,
                fee_installments: (f.fee_installments || []).sort((a, b) => a.installment_no - b.installment_no),
                fee_payments: (f.fee_payments || []).sort((a, b) => new Date(b.paid_at) - new Date(a.paid_at)),
            };
        });

        if (class_grade && class_grade !== 'All') {
            result = result.filter((f) => f.students?.class_grade === class_grade);
        }

        return res.status(200).json({
            success: true,
            count: result.length,
            data: result,
        });
    } catch (err) {
        next(err);
    }
};

/**
 * @desc    Create fee ledger with optional scholarship, late fee, and installments
 * @route   POST /api/fees
 * @access  Private (Admin, Reception with can_create_fees)
 */
exports.createFee = async (req, res, next) => {
    try {
        const {
            studentId,
            totalAmount,
            scholarshipAmount = 0,
            scholarshipReason,
            lateFeeAmount = 0,
            dueDate,
            courseId,
            batchId,
            notes,
            installments,
        } = req.body;

        const { data: student } = await supabase
            .from('students')
            .select('id, course_id, batch_id')
            .eq('id', studentId)
            .maybeSingle();

        if (!student) {
            return res.status(404).json({ success: false, message: 'Student not found' });
        }

        const { data: fee, error } = await supabase
            .from('fees')
            .insert({
                student_id: studentId,
                course_id: courseId || student.course_id || null,
                batch_id: batchId || student.batch_id || null,
                total_amount: totalAmount,
                scholarship_amount: scholarshipAmount,
                scholarship_reason: scholarshipReason || null,
                late_fee_amount: lateFeeAmount,
                paid_amount: 0.0,
                status: 'Pending',
                due_date: dueDate,
                notes: notes || null,
            })
            .select('*')
            .single();

        if (error) {
            return res.status(400).json({ success: false, message: error.message });
        }

        if (Array.isArray(installments) && installments.length > 0) {
            const instRows = installments.map((inst, i) => ({
                fee_id: fee.id,
                installment_no: i + 1,
                title: inst.title.trim(),
                amount: inst.amount,
                due_date: inst.dueDate,
                status: 'Pending',
            }));
            await supabase.from('fee_installments').insert(instRows);
        }

        await logActivity(req, 'FEE_CREATED', 'fee', fee.id, {
            student_id: studentId,
            total_amount: totalAmount,
            scholarship_amount: scholarshipAmount,
        });

        return res.status(201).json({
            success: true,
            message: 'Fee ledger initialized successfully',
            data: fee,
        });
    } catch (err) {
        next(err);
    }
};

/**
 * @desc    Update fee structure (total, scholarship/concession, late fee, due date, notes)
 * @route   PATCH /api/fees/:id
 * @access  Private (Admin)
 */
exports.updateFee = async (req, res, next) => {
    try {
        const { id } = req.params;
        const { data: fee, error: fetchErr } = await supabase
            .from('fees')
            .select('*')
            .eq('id', id)
            .maybeSingle();

        if (fetchErr || !fee) {
            return res.status(404).json({ success: false, message: 'Fee record not found' });
        }

        const total = req.body.totalAmount !== undefined ? Number(req.body.totalAmount) : Number(fee.total_amount);
        const scholarship =
            req.body.scholarshipAmount !== undefined ? Number(req.body.scholarshipAmount) : Number(fee.scholarship_amount || 0);
        const lateFee =
            req.body.lateFeeAmount !== undefined ? Number(req.body.lateFeeAmount) : Number(fee.late_fee_amount || 0);

        const netPayable = Math.max(0, total - scholarship + lateFee);
        if (Number(fee.paid_amount) > netPayable) {
            return res.status(400).json({
                success: false,
                message: `Net payable (₹${netPayable}) cannot be less than already paid amount (₹${fee.paid_amount})`,
            });
        }

        const newStatus = computeFeeStatus(fee.paid_amount, netPayable);

        const updates = {
            total_amount: total,
            scholarship_amount: scholarship,
            late_fee_amount: lateFee,
            status: newStatus,
            updated_at: new Date().toISOString(),
        };
        if (req.body.scholarshipReason !== undefined) updates.scholarship_reason = req.body.scholarshipReason || null;
        if (req.body.dueDate !== undefined) updates.due_date = req.body.dueDate;
        if (req.body.notes !== undefined) updates.notes = req.body.notes || null;

        const { data: updated, error } = await supabase
            .from('fees')
            .update(updates)
            .eq('id', id)
            .select('*')
            .single();

        if (error) {
            return res.status(400).json({ success: false, message: error.message });
        }

        await logActivity(req, 'FEE_UPDATED', 'fee', id, updates);

        return res.status(200).json({
            success: true,
            message: 'Fee structure updated successfully',
            data: { ...updated, net_payable: netPayable, balance_due: netPayable - Number(updated.paid_amount) },
        });
    } catch (err) {
        next(err);
    }
};

/**
 * @desc    Add an installment to a fee ledger
 * @route   POST /api/fees/:id/installments
 * @access  Private (Admin, Reception with can_create_fees)
 */
exports.addInstallment = async (req, res, next) => {
    try {
        const { id } = req.params;
        const { title, amount, lateFee = 0, dueDate } = req.body;

        const { data: existing } = await supabase
            .from('fee_installments')
            .select('installment_no')
            .eq('fee_id', id)
            .order('installment_no', { ascending: false })
            .limit(1);

        const nextNo = (existing?.[0]?.installment_no || 0) + 1;

        const { data: created, error } = await supabase
            .from('fee_installments')
            .insert({
                fee_id: id,
                installment_no: nextNo,
                title,
                amount,
                late_fee: lateFee,
                due_date: dueDate,
                status: 'Pending',
            })
            .select('*')
            .single();

        if (error) return res.status(400).json({ success: false, message: error.message });

        await logActivity(req, 'FEE_INSTALLMENT_ADDED', 'fee_installment', created.id, { fee_id: id, amount });

        return res.status(201).json({ success: true, message: 'Installment added', data: created });
    } catch (err) {
        next(err);
    }
};

/**
 * @desc    Delete an unpaid installment
 * @route   DELETE /api/fees/:id/installments/:installmentId
 * @access  Private (Admin)
 */
exports.deleteInstallment = async (req, res, next) => {
    try {
        const { id, installmentId } = req.params;
        const { data: inst } = await supabase
            .from('fee_installments')
            .select('id, paid_amount')
            .eq('id', installmentId)
            .eq('fee_id', id)
            .maybeSingle();

        if (!inst) return res.status(404).json({ success: false, message: 'Installment not found' });
        if (Number(inst.paid_amount) > 0) {
            return res.status(400).json({ success: false, message: 'Cannot delete an installment that has recorded payments' });
        }

        await supabase.from('fee_installments').delete().eq('id', installmentId);
        return res.status(200).json({ success: true, message: 'Installment removed' });
    } catch (err) {
        next(err);
    }
};

/**
 * @desc    Record manual/cash/UPI/cheque payment atomically with receipt number
 * @route   POST /api/fees/:id/pay
 * @access  Private (Admin, Reception with can_collect_fees)
 */
exports.updatePayment = async (req, res, next) => {
    try {
        const { id } = req.params;
        const { amount, method, remarks, installmentId } = req.body;

        const { data: fee, error: feeErr } = await supabase
            .from('fees')
            .select('id, total_amount, paid_amount, scholarship_amount, late_fee_amount')
            .eq('id', id)
            .maybeSingle();

        if (feeErr || !fee) {
            return res.status(404).json({ success: false, message: 'Fee record not found' });
        }

        const netPayable = computeFeeNetPayable(fee);
        const remainingBalance = netPayable - Number(fee.paid_amount);
        if (Number(amount) > remainingBalance) {
            return res.status(400).json({
                success: false,
                message: `Payment amount ₹${amount} exceeds remaining balance of ₹${remainingBalance}`,
            });
        }

        const { data, error } = await supabase.rpc('record_fee_payment', {
            p_fee_id: id,
            p_amount: Number(amount),
            p_method: method || 'CASH',
            p_razorpay_payment_id: null,
            p_razorpay_order_id: null,
            p_collected_by: req.user.id,
            p_remarks: remarks || null,
            p_installment_id: installmentId || null,
        });

        if (error) {
            return res.status(400).json({ success: false, message: error.message || 'Payment update failed' });
        }

        await logActivity(req, 'FEE_PAYMENT_RECORDED', 'fee_payment', data.payment?.id, {
            fee_id: id,
            amount: Number(amount),
            method: method || 'CASH',
            receipt_number: data.payment?.receipt_number,
        });

        return res.status(200).json({
            success: true,
            message: `Payment recorded (Receipt: ${data.payment?.receipt_number || 'generated'})`,
            data: data.fee,
            payment: data.payment,
        });
    } catch (err) {
        next(err);
    }
};

/**
 * @desc    Get single fee receipt details
 * @route   GET /api/fees/receipts/:paymentId
 * @access  Private (Admin, Reception, Student own)
 */
exports.getReceipt = async (req, res, next) => {
    try {
        const { paymentId } = req.params;
        const { data: payment, error } = await supabase
            .from('fee_payments')
            .select(`
                *,
                fees (
                    id,
                    student_id,
                    total_amount,
                    scholarship_amount,
                    late_fee_amount,
                    paid_amount,
                    status,
                    due_date,
                    students (
                        id,
                        user_id,
                        student_code,
                        class_grade,
                        parent_name,
                        mobile_no,
                        address,
                        users (name, username, email)
                    )
                )
            `)
            .eq('id', paymentId)
            .maybeSingle();

        if (error || !payment) {
            return res.status(404).json({ success: false, message: 'Receipt not found' });
        }

        if (req.user.role === 'student' && payment.fees?.students?.user_id !== req.user.id) {
            return res.status(403).json({ success: false, message: 'Access denied' });
        }

        const { data: settings } = await supabase
            .from('academy_settings')
            .select('*')
            .eq('id', 1)
            .maybeSingle();

        return res.status(200).json({
            success: true,
            data: { payment, settings: settings || null },
        });
    } catch (err) {
        next(err);
    }
};

/**
 * @desc    Financial reports summary (collections, methods, monthly breakdown, pending)
 * @route   GET /api/fees/reports/summary
 * @access  Private (Admin, Reception with can_view_reports)
 */
exports.getFinancialReport = async (req, res, next) => {
    try {
        const { from_date, to_date } = req.query;

        const { data: fees, error: feeErr } = await supabase
            .from('fees')
            .select('id, total_amount, paid_amount, scholarship_amount, late_fee_amount, status, due_date, students(class_grade)');
        if (feeErr) return res.status(500).json({ success: false, message: feeErr.message });

        let payQuery = supabase
            .from('fee_payments')
            .select('id, amount, method, paid_at, receipt_number')
            .order('paid_at', { ascending: true });
        if (from_date) payQuery = payQuery.gte('paid_at', `${from_date}T00:00:00Z`);
        if (to_date) payQuery = payQuery.lte('paid_at', `${to_date}T23:59:59Z`);

        const { data: payments, error: payErr } = await payQuery;
        if (payErr) return res.status(500).json({ success: false, message: payErr.message });

        let grossTotal = 0;
        let scholarships = 0;
        let lateFees = 0;
        let collected = 0;
        let overdueCount = 0;
        const today = new Date().toISOString().split('T')[0];

        const statusBreakdown = { Paid: 0, Partial: 0, Pending: 0 };

        for (const f of fees || []) {
            grossTotal += Number(f.total_amount || 0);
            scholarships += Number(f.scholarship_amount || 0);
            lateFees += Number(f.late_fee_amount || 0);
            collected += Number(f.paid_amount || 0);
            statusBreakdown[f.status] = (statusBreakdown[f.status] || 0) + 1;
            const net = computeFeeNetPayable(f);
            if (Number(f.paid_amount) < net && f.due_date && f.due_date < today) {
                overdueCount++;
            }
        }

        const netExpected = Math.max(0, grossTotal - scholarships + lateFees);
        const pending = Math.max(0, netExpected - collected);

        const byMethod = {};
        const byMonth = {};
        for (const p of payments || []) {
            byMethod[p.method] = (byMethod[p.method] || 0) + Number(p.amount || 0);
            const monthKey = new Date(p.paid_at).toISOString().slice(0, 7); // YYYY-MM
            byMonth[monthKey] = (byMonth[monthKey] || 0) + Number(p.amount || 0);
        }

        return res.status(200).json({
            success: true,
            data: {
                totals: {
                    grossTotal,
                    scholarships,
                    lateFees,
                    netExpected,
                    collected,
                    pending,
                    overdueCount,
                    totalLedgers: (fees || []).length,
                    totalTransactions: (payments || []).length,
                },
                statusBreakdown,
                byMethod: Object.entries(byMethod).map(([method, amount]) => ({ method, amount })),
                byMonth: Object.entries(byMonth)
                    .sort(([a], [b]) => a.localeCompare(b))
                    .map(([month, amount]) => ({ month, amount })),
            },
        });
    } catch (err) {
        next(err);
    }
};

/**
 * @desc    Create Razorpay Order for online fee payment
 * @route   POST /api/fees/:id/create-order
 * @access  Private (Student for own fee, Admin, Reception)
 */
exports.createRazorpayOrder = async (req, res, next) => {
    try {
        const { id } = req.params;
        const { amountToPay } = req.body;

        const { data: fee, error: feeErr } = await supabase
            .from('fees')
            .select('id, student_id, total_amount, paid_amount, scholarship_amount, late_fee_amount')
            .eq('id', id)
            .maybeSingle();

        if (feeErr || !fee) {
            return res.status(404).json({ success: false, message: 'Fee record not found' });
        }

        if (req.user.role === 'student' && fee.student_id !== req.user.studentId) {
            return res.status(403).json({ success: false, message: 'Unauthorized fee payment attempt' });
        }

        const remainingBalance = computeFeeNetPayable(fee) - Number(fee.paid_amount);
        if (Number(amountToPay) > remainingBalance) {
            return res.status(400).json({
                success: false,
                message: `Payment amount ₹${amountToPay} exceeds remaining balance of ₹${remainingBalance}`,
            });
        }

        const razorpay = getRazorpayInstance();
        if (!razorpay) {
            return res.status(500).json({
                success: false,
                message: 'Razorpay payment gateway is not configured on the server',
            });
        }

        let order;
        try {
            order = await razorpay.orders.create({
                amount: Math.round(Number(amountToPay) * 100),
                currency: 'INR',
                receipt: `fee_${fee.id.substring(0, 8)}_${Date.now()}`,
            });
        } catch (rzErr) {
            return res.status(502).json({
                success: false,
                message: `Payment gateway error: ${rzErr?.error?.description || rzErr?.message || 'Unable to create Razorpay order'}`,
            });
        }

        return res.status(200).json({
            success: true,
            data: {
                orderId: order.id,
                amount: order.amount,
                currency: order.currency,
                keyId: process.env.RAZORPAY_KEY_ID,
                feeId: fee.id,
            },
        });
    } catch (err) {
        next(err);
    }
};

/**
 * @desc    Verify Razorpay payment signature & update fee atomically
 * @route   POST /api/fees/:id/verify-payment
 * @access  Private (Student, Admin, Reception)
 */
exports.verifyRazorpayPayment = async (req, res, next) => {
    try {
        const { id } = req.params;
        const { razorpay_order_id, razorpay_payment_id, razorpay_signature } = req.body;

        const { data: fee, error: feeErr } = await supabase
            .from('fees')
            .select('id, student_id, total_amount, paid_amount, scholarship_amount, late_fee_amount')
            .eq('id', id)
            .maybeSingle();

        if (feeErr || !fee) {
            return res.status(404).json({ success: false, message: 'Fee record not found' });
        }

        if (req.user.role === 'student' && fee.student_id !== req.user.studentId) {
            return res.status(403).json({ success: false, message: 'Unauthorized fee verification attempt' });
        }

        const secret = process.env.RAZORPAY_KEY_SECRET;
        if (!secret) {
            return res.status(500).json({ success: false, message: 'Razorpay secret is not configured' });
        }

        const body = `${razorpay_order_id}|${razorpay_payment_id}`;
        const expectedSignature = crypto.createHmac('sha256', secret).update(body).digest('hex');

        const expectedBuffer = Buffer.from(expectedSignature, 'utf8');
        const receivedBuffer = Buffer.from(razorpay_signature, 'utf8');

        if (
            expectedBuffer.length !== receivedBuffer.length ||
            !crypto.timingSafeEqual(expectedBuffer, receivedBuffer)
        ) {
            return res.status(400).json({
                success: false,
                message: 'Payment verification failed: Invalid cryptographic signature',
            });
        }

        const razorpay = getRazorpayInstance();
        if (!razorpay) {
            return res.status(500).json({ success: false, message: 'Razorpay client is not configured' });
        }

        let verifiedAmountInRupees;
        try {
            const payment = await razorpay.payments.fetch(razorpay_payment_id);
            if (payment.status !== 'captured' && payment.status !== 'authorized') {
                return res.status(400).json({
                    success: false,
                    message: `Payment is not completed (status: ${payment.status})`,
                });
            }
            verifiedAmountInRupees = Number(payment.amount) / 100;
        } catch (fetchErr) {
            return res.status(400).json({
                success: false,
                message: `Failed to fetch payment details from Razorpay: ${fetchErr.message}`,
            });
        }

        const { data: existingPayment } = await supabase
            .from('fee_payments')
            .select('id, fee_id, amount, receipt_number')
            .eq('razorpay_payment_id', razorpay_payment_id)
            .maybeSingle();

        if (existingPayment) {
            const { data: latestFee } = await supabase.from('fees').select('*').eq('id', id).single();
            return res.status(200).json({
                success: true,
                message: 'Payment already verified',
                data: latestFee || fee,
                payment: existingPayment,
            });
        }

        const remainingBalance = computeFeeNetPayable(fee) - Number(fee.paid_amount);
        if (verifiedAmountInRupees > remainingBalance) {
            return res.status(400).json({
                success: false,
                message: `Payment amount ₹${verifiedAmountInRupees} exceeds remaining balance of ₹${remainingBalance}`,
            });
        }

        const { data, error } = await supabase.rpc('record_fee_payment', {
            p_fee_id: id,
            p_amount: verifiedAmountInRupees,
            p_method: 'RAZORPAY',
            p_razorpay_payment_id: razorpay_payment_id,
            p_razorpay_order_id: razorpay_order_id,
            p_collected_by: req.user.id,
            p_remarks: 'Online Razorpay payment',
            p_installment_id: null,
        });

        if (error) {
            if (error.code === '23505' || error.message.includes('unique') || error.message.includes('already')) {
                const { data: latestFee } = await supabase
                    .from('fees')
                    .select('*, fee_payments(*)')
                    .eq('id', id)
                    .single();
                return res.status(200).json({
                    success: true,
                    message: 'Payment already verified',
                    data: latestFee,
                });
            }
            return res.status(400).json({ success: false, message: error.message || 'Payment recording failed' });
        }

        return res.status(200).json({
            success: true,
            message: data.already_processed ? 'Payment already verified' : 'Payment verified and fee updated successfully',
            data: data.fee,
            payment: data.payment,
        });
    } catch (err) {
        next(err);
    }
};
