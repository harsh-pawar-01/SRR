/**
 * marksRoutes.js
 * Marks management routing with receptionist permission enforcement.
 */

const express = require('express');
const router = express.Router();
const { addMarks, getMarks, deleteMark, marksEntrySchema } = require('../controllers/marksController');
const { protect } = require('../middleware/authMiddleware');
const validate = require('../middleware/validate');

router.use(protect);

const canModifyMarks = (req, res, next) => {
    if (req.user.role === 'admin' || req.user.role === 'teacher') return next();
    if (req.user.role === 'reception' && req.user.permissions?.can_enter_marks) return next();
    return res.status(403).json({
        success: false,
        message: 'You are not authorized to modify test marks',
    });
};

router.route('/')
    .get(getMarks)
    .post(canModifyMarks, validate(marksEntrySchema), addMarks);

router.route('/:id')
    .delete(canModifyMarks, deleteMark);

module.exports = router;
