/**
 * adminRoutes.js
 * Analytics, activity logs, academy settings, website CMS, and database backup routing.
 */

const express = require('express');
const router = express.Router();
const {
    getAnalytics,
    getActivityLogs,
    getSettings,
    updateSettings,
    getWebsiteContent,
    createWebsiteContent,
    updateWebsiteContent,
    deleteWebsiteContent,
    downloadBackup,
    getPublicFaculty,
    submitContactMessage,
    getContactMessages,
    settingsSchema,
    contentSchema,
    contactMessageSchema,
} = require('../controllers/adminController');
const { protect, authorize } = require('../middleware/authMiddleware');
const validate = require('../middleware/validate');

// Public read/contact endpoints for website pages
router.get('/public/settings', getSettings);
router.get('/public/faculty', getPublicFaculty);
router.post('/public/contact', validate(contactMessageSchema), submitContactMessage);
router.get('/public/content', (req, res, next) => {
    req.query.published_only = 'true';
    return getWebsiteContent(req, res, next);
});

router.use(protect, authorize('admin'));

router.get('/analytics', getAnalytics);
router.get('/activity-logs', getActivityLogs);
router.get('/contact-messages', getContactMessages);

router.route('/settings')
    .get(getSettings)
    .patch(validate(settingsSchema), updateSettings);

router.route('/content')
    .get(getWebsiteContent)
    .post(validate(contentSchema), createWebsiteContent);

router.route('/content/:id')
    .patch(updateWebsiteContent)
    .delete(deleteWebsiteContent);

router.get('/backup', downloadBackup);

module.exports = router;
