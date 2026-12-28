/**
 * remarkRoutes.js
 * Teacher student performance remarks routing.
 */

const express = require('express');
const router = express.Router();
const { getRemarks, createRemark, deleteRemark, createRemarkSchema } = require('../controllers/remarkController');
const { protect, authorize } = require('../middleware/authMiddleware');
const validate = require('../middleware/validate');

router.use(protect);

router.route('/')
    .get(getRemarks)
    .post(authorize('admin', 'teacher'), validate(createRemarkSchema), createRemark);

router.delete('/:id', authorize('admin', 'teacher'), deleteRemark);

module.exports = router;
