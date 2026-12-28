/**
 * examRoutes.js
 * Exams, scheduling, marks entry, teacher submission, admin approval/publish & report cards.
 */

const express = require('express');
const router = express.Router();
const {
    getExams,
    createExam,
    updateExam,
    saveExamMarks,
    submitExamForApproval,
    changeExamStatus,
    getReportCard,
    createExamSchema,
    updateExamSchema,
    examMarksSchema,
} = require('../controllers/examController');
const { protect, authorize } = require('../middleware/authMiddleware');
const validate = require('../middleware/validate');

router.use(protect);

router.get('/report-card/:studentId', getReportCard);

router.route('/')
    .get(getExams)
    .post(authorize('admin', 'teacher'), validate(createExamSchema), createExam);

router.patch('/:id', authorize('admin'), validate(updateExamSchema), updateExam);
router.post('/:id/marks', authorize('admin', 'teacher'), validate(examMarksSchema), saveExamMarks);
router.patch('/:id/submit', authorize('admin', 'teacher'), submitExamForApproval);
router.patch('/:id/status', authorize('admin'), changeExamStatus);

module.exports = router;
