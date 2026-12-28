/**
 * receptionRoutes.js
 * Front-office overview, fee reminders, visitors, and complaints routing.
 */

const express = require('express');
const router = express.Router();
const {
    getOverview,
    sendFeeReminder,
    getVisitors,
    createVisitor,
    checkOutVisitor,
    getComplaints,
    createComplaint,
    updateComplaint,
    visitorSchema,
    complaintSchema,
    updateComplaintSchema,
} = require('../controllers/receptionController');
const { protect, authorize, requirePermission } = require('../middleware/authMiddleware');
const validate = require('../middleware/validate');

router.use(protect, authorize('admin', 'reception'));

router.get('/overview', getOverview);
router.post('/remind-fee/:feeId', requirePermission('can_collect_fees'), sendFeeReminder);

router.route('/visitors')
    .get(requirePermission('can_manage_visitors'), getVisitors)
    .post(requirePermission('can_manage_visitors'), validate(visitorSchema), createVisitor);
router.patch('/visitors/:id/checkout', requirePermission('can_manage_visitors'), checkOutVisitor);

router.route('/complaints')
    .get(requirePermission('can_manage_complaints'), getComplaints)
    .post(requirePermission('can_manage_complaints'), validate(complaintSchema), createComplaint);
router.patch('/complaints/:id', requirePermission('can_manage_complaints'), validate(updateComplaintSchema), updateComplaint);

module.exports = router;
