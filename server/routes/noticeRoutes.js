/**
 * noticeRoutes.js
 * Announcements & targeted notices routing.
 */

const express = require('express');
const router = express.Router();
const {
    getNotices,
    createNotice,
    updateNotice,
    deleteNotice,
    createNoticeSchema,
} = require('../controllers/noticeController');
const { protect, authorize } = require('../middleware/authMiddleware');
const validate = require('../middleware/validate');

router.use(protect);

router.route('/')
    .get(getNotices)
    .post(authorize('admin', 'teacher'), validate(createNoticeSchema), createNotice);

router.route('/:id')
    .patch(authorize('admin'), updateNotice)
    .delete(authorize('admin', 'teacher'), deleteNotice);

module.exports = router;
