/**
 * materialRoutes.js
 * Study materials and video links routing.
 */

const express = require('express');
const router = express.Router();
const {
    getMaterials,
    createMaterial,
    downloadMaterial,
    deleteMaterial,
} = require('../controllers/materialController');
const { protect, authorize } = require('../middleware/authMiddleware');
const upload = require('../middleware/upload');

router.use(protect);

router.route('/')
    .get(getMaterials)
    .post(authorize('admin', 'teacher'), upload.single('file'), createMaterial);

router.get('/:id/download', downloadMaterial);
router.delete('/:id', authorize('admin', 'teacher'), deleteMaterial);

module.exports = router;
