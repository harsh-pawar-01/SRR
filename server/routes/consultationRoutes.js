/**
 * consultationRoutes.js
 * Consultation inquiry routing with follow-up updates & delete support.
 */

const express = require('express');
const router = express.Router();
const {
    createConsultation,
    getConsultations,
    updateConsultationStatus,
    deleteConsultation,
    createConsultationSchema,
    updateStatusSchema,
} = require('../controllers/consultationController');
const { protect, requirePermission } = require('../middleware/authMiddleware');
const validate = require('../middleware/validate');

router.post('/', validate(createConsultationSchema), createConsultation);

router.get('/', protect, requirePermission('can_manage_enquiries'), getConsultations);
router.patch('/:id', protect, requirePermission('can_manage_enquiries'), validate(updateStatusSchema), updateConsultationStatus);
router.delete('/:id', protect, requirePermission('can_manage_enquiries'), deleteConsultation);

module.exports = router;
