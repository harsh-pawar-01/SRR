/**
 * academicRoutes.js
 * Courses, Subjects, and Batches routing.
 */

const express = require('express');
const router = express.Router();
const {
    getCourses,
    createCourse,
    updateCourse,
    courseSchema,
    updateCourseSchema,
    getSubjects,
    createSubject,
    updateSubject,
    subjectSchema,
    updateSubjectSchema,
    getBatches,
    createBatch,
    updateBatch,
    batchSchema,
    updateBatchSchema,
    assignTeacherToBatch,
    removeTeacherFromBatch,
    assignTeacherSchema,
    assignStudentsToBatch,
    removeStudentFromBatch,
    assignStudentsSchema,
} = require('../controllers/academicController');
const { protect, authorize } = require('../middleware/authMiddleware');
const validate = require('../middleware/validate');

// Public read for courses (used on website as well)
router.get('/courses', getCourses);
router.get('/subjects', getSubjects);

router.use(protect);

router.post('/courses', authorize('admin'), validate(courseSchema), createCourse);
router.patch('/courses/:id', authorize('admin'), validate(updateCourseSchema), updateCourse);

router.post('/subjects', authorize('admin'), validate(subjectSchema), createSubject);
router.patch('/subjects/:id', authorize('admin'), validate(updateSubjectSchema), updateSubject);

router.get('/batches', authorize('admin', 'reception', 'teacher', 'student'), getBatches);
router.post('/batches', authorize('admin'), validate(batchSchema), createBatch);
router.patch('/batches/:id', authorize('admin'), validate(updateBatchSchema), updateBatch);

router.post('/batches/:id/teachers', authorize('admin'), validate(assignTeacherSchema), assignTeacherToBatch);
router.delete('/batches/:id/teachers/:assignmentId', authorize('admin'), removeTeacherFromBatch);

router.post('/batches/:id/students', authorize('admin'), validate(assignStudentsSchema), assignStudentsToBatch);
router.delete('/batches/:id/students/:studentId', authorize('admin'), removeStudentFromBatch);

module.exports = router;
