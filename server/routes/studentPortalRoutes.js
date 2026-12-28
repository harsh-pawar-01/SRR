/**
 * studentPortalRoutes.js
 * Routes for student courses/teachers/progress, leave requests, support messages, and feedback.
 */

const express = require('express');
const router = express.Router();
const {
    getMyAcademics,
    getStudentLeaves,
    createStudentLeave,
    reviewStudentLeave,
    getMessages,
    createMessage,
    replyMessage,
    getFeedback,
    createFeedback,
    studentLeaveSchema,
    messageSchema,
    replySchema,
    feedbackSchema,
} = require('../controllers/studentPortalController');
const { protect, authorize } = require('../middleware/authMiddleware');
const validate = require('../middleware/validate');

router.use(protect);

router.get('/academics', authorize('student'), getMyAcademics);

router.route('/leaves')
    .get(getStudentLeaves)
    .post(authorize('student'), validate(studentLeaveSchema), createStudentLeave);
router.patch('/leaves/:id', authorize('admin', 'teacher', 'reception'), reviewStudentLeave);

router.route('/messages')
    .get(getMessages)
    .post(authorize('student'), validate(messageSchema), createMessage);
router.patch('/messages/:id/reply', authorize('admin', 'teacher', 'reception'), validate(replySchema), replyMessage);

router.route('/feedback')
    .get(authorize('student', 'admin'), getFeedback)
    .post(authorize('student'), validate(feedbackSchema), createFeedback);

module.exports = router;
