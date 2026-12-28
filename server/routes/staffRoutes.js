/**
 * staffRoutes.js
 * Staff leaves and monthly payroll routing.
 */

const express = require('express');
const router = express.Router();
const {
    getLeaves,
    createLeave,
    reviewLeave,
    getPayroll,
    generateMonthPayroll,
    upsertPayroll,
    createLeaveSchema,
    reviewLeaveSchema,
    upsertPayrollSchema,
} = require('../controllers/staffController');
const { protect, authorize } = require('../middleware/authMiddleware');
const validate = require('../middleware/validate');

router.use(protect);

router.route('/leaves')
    .get(authorize('admin', 'teacher', 'reception'), getLeaves)
    .post(authorize('teacher', 'reception'), validate(createLeaveSchema), createLeave);

router.patch('/leaves/:id', authorize('admin'), validate(reviewLeaveSchema), reviewLeave);

router.route('/payroll')
    .get(authorize('admin', 'teacher', 'reception'), getPayroll)
    .post(authorize('admin'), validate(upsertPayrollSchema), upsertPayroll);

router.post('/payroll/generate', authorize('admin'), generateMonthPayroll);

module.exports = router;
