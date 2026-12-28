/**
 * attendanceRoutes.js
 * Student & teacher attendance, edit history, and reports routing.
 */

const express = require('express');
const router = express.Router();
const {
    saveAttendance,
    getAttendance,
    getTeacherAttendance,
    saveTeacherAttendance,
    getAttendanceHistory,
    getAttendanceReports,
    saveAttendanceSchema,
    saveTeacherAttendanceSchema,
} = require('../controllers/attendanceController');
const { protect, authorize, requirePermission } = require('../middleware/authMiddleware');
const validate = require('../middleware/validate');

router.use(protect);

const canMarkStudentAttendance = (req, res, next) => {
    if (req.user.role === 'admin' || req.user.role === 'teacher') return next();
    if (req.user.role === 'reception' && req.user.permissions?.can_mark_attendance) return next();
    return res.status(403).json({
        success: false,
        message: 'You are not authorized to mark student attendance',
    });
};

router.get('/history', requirePermission('can_view_reports'), getAttendanceHistory);
router.get('/reports', requirePermission('can_view_reports'), getAttendanceReports);

router.route('/teachers')
    .get(authorize('admin', 'teacher'), getTeacherAttendance)
    .post(authorize('admin'), validate(saveTeacherAttendanceSchema), saveTeacherAttendance);

router.route('/')
    .get(getAttendance)
    .post(canMarkStudentAttendance, validate(saveAttendanceSchema), saveAttendance);

module.exports = router;
