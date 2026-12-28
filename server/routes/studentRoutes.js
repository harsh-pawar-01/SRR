/**
 * studentRoutes.js
 * Student management, documents, photo upload, soft-archive, and permissions routing.
 */

const express = require('express');
const router = express.Router();
const {
    admitStudent,
    getStudents,
    getStudentById,
    updateStudent,
    deleteStudent,
    restoreStudent,
    uploadStudentPhoto,
    getStudentDocuments,
    uploadStudentDocument,
    deleteStudentDocument,
    swap11to12,
    bulkArchive12th,
    admitStudentSchema,
    updateStudentSchema,
} = require('../controllers/studentController');
const { protect, authorize, requirePermission } = require('../middleware/authMiddleware');
const validate = require('../middleware/validate');
const upload = require('../middleware/upload');

router.use(protect);

router.post('/admit', requirePermission('can_admit_students'), validate(admitStudentSchema), admitStudent);
router.post('/swap-11-to-12', requirePermission('can_promote_students'), swap11to12);
router.post('/bulk-archive-12th', requirePermission('can_archive_students'), bulkArchive12th);

router.get('/', authorize('admin', 'reception', 'teacher'), getStudents);
router.get('/:id', getStudentById);
router.patch('/:id', requirePermission('can_edit_students'), validate(updateStudentSchema), updateStudent);
router.delete('/:id', requirePermission('can_archive_students'), deleteStudent);
router.post('/:id/restore', authorize('admin'), restoreStudent);

router.post('/:id/photo', requirePermission('can_edit_students'), upload.single('file'), uploadStudentPhoto);
router.get('/:id/documents', getStudentDocuments);
router.post('/:id/documents', requirePermission('can_edit_students'), upload.single('file'), uploadStudentDocument);
router.delete('/:id/documents/:docId', requirePermission('can_edit_students'), deleteStudentDocument);

module.exports = router;
