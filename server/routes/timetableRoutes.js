/**
 * timetableRoutes.js
 * Class schedules (with clash blocking) and Holidays routing.
 */

const express = require('express');
const router = express.Router();
const {
    getTimetable,
    createTimetableSlot,
    updateTimetableSlot,
    deleteTimetableSlot,
    getHolidays,
    createHoliday,
    deleteHoliday,
    timetableSchema,
    holidaySchema,
} = require('../controllers/timetableController');
const { protect, authorize } = require('../middleware/authMiddleware');
const validate = require('../middleware/validate');

router.use(protect);

router.get('/holidays', getHolidays);
router.post('/holidays', authorize('admin'), validate(holidaySchema), createHoliday);
router.delete('/holidays/:id', authorize('admin'), deleteHoliday);

router.route('/')
    .get(getTimetable)
    .post(authorize('admin'), validate(timetableSchema), createTimetableSlot);

router.route('/:id')
    .patch(authorize('admin'), updateTimetableSlot)
    .delete(authorize('admin'), deleteTimetableSlot);

module.exports = router;
