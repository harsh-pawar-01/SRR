/**
 * authRoutes.js
 * Authentication, password reset, profile editing, photo upload, and password change routing.
 */

const express = require('express');
const router = express.Router();
const {
    loginUser,
    getMe,
    updateMyProfile,
    uploadMyPhoto,
    changePassword,
    forgotPassword,
    resetPassword,
    loginSchema,
    updateProfileSchema,
    changePasswordSchema,
    forgotPasswordSchema,
    resetPasswordSchema,
} = require('../controllers/authController');
const { protect } = require('../middleware/authMiddleware');
const validate = require('../middleware/validate');
const upload = require('../middleware/upload');

// Public auth routes (rate-limited via server.js)
router.post('/login', validate(loginSchema), loginUser);
router.post('/forgot-password', validate(forgotPasswordSchema), forgotPassword);
router.post('/reset-password', validate(resetPasswordSchema), resetPassword);

router.use(protect);

router.get('/me', getMe);
router.patch('/profile', validate(updateProfileSchema), updateMyProfile);
router.post('/photo', upload.single('file'), uploadMyPhoto);
router.post('/change-password', validate(changePasswordSchema), changePassword);

module.exports = router;
