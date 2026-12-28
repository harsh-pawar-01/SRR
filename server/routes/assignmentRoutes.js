/**
 * assignmentRoutes.js
 * Homework, assignments, submissions, and grading routing.
 */

const express = require('express');
const router = express.Router();
const {
    getAssignments,
    createAssignment,
    getSubmissions,
    submitAssignment,
    gradeSubmission,
    deleteAssignment,
    gradeSubmissionSchema,
} = require('../controllers/assignmentController');
const { protect, authorize } = require('../middleware/authMiddleware');
const validate = require('../middleware/validate');
const upload = require('../middleware/upload');

router.use(protect);

router.route('/')
    .get(getAssignments)
    .post(authorize('admin', 'teacher'), upload.single('file'), createAssignment);

router.delete('/:id', authorize('admin', 'teacher'), deleteAssignment);
router.get('/:id/submissions', authorize('admin', 'teacher', 'student'), getSubmissions);
router.post('/:id/submit', authorize('student'), upload.single('file'), submitAssignment);
router.patch('/submissions/:submissionId', authorize('admin', 'teacher'), validate(gradeSubmissionSchema), gradeSubmission);

module.exports = router;
