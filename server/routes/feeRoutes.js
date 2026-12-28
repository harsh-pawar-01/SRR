/**
 * feeRoutes.js
 * Fee management, scholarships, installments, receipts, reports & Razorpay routing.
 */

const express = require('express');
const router = express.Router();
const {
    getFees,
    createFee,
    updateFee,
    addInstallment,
    deleteInstallment,
    updatePayment,
    getReceipt,
    getFinancialReport,
    createRazorpayOrder,
    verifyRazorpayPayment,
    createFeeSchema,
    updateFeeSchema,
    installmentSchema,
    manualPaymentSchema,
    createOrderSchema,
    verifyPaymentSchema,
} = require('../controllers/feeController');
const { protect, authorize, requirePermission } = require('../middleware/authMiddleware');
const validate = require('../middleware/validate');

router.use(protect);

router.get('/reports/summary', requirePermission('can_view_reports'), getFinancialReport);
router.get('/receipts/:paymentId', authorize('admin', 'reception', 'student'), getReceipt);

router.route('/')
    .get(authorize('admin', 'reception', 'student'), getFees)
    .post(requirePermission('can_create_fees'), validate(createFeeSchema), createFee);

router.patch('/:id', authorize('admin'), validate(updateFeeSchema), updateFee);
router.post('/:id/installments', requirePermission('can_create_fees'), validate(installmentSchema), addInstallment);
router.delete('/:id/installments/:installmentId', authorize('admin'), deleteInstallment);

router.post('/:id/pay', requirePermission('can_collect_fees'), validate(manualPaymentSchema), updatePayment);

router.post('/:id/create-order', authorize('student', 'admin', 'reception'), validate(createOrderSchema), createRazorpayOrder);
router.post('/:id/verify-payment', authorize('student', 'admin', 'reception'), validate(verifyPaymentSchema), verifyRazorpayPayment);

module.exports = router;
