/**
 * userRoutes.js
 * Admin-only user management, activation, and receptionist permissions routing.
 */

const express = require('express');
const router = express.Router();
const {
    getUsers,
    getPermissionsDefaults,
    createUser,
    updateUser,
    deactivateUser,
    createUserSchema,
    updateUserSchema,
} = require('../controllers/userController');
const { protect, authorize } = require('../middleware/authMiddleware');
const validate = require('../middleware/validate');

router.use(protect, authorize('admin'));

router.get('/permissions-defaults', getPermissionsDefaults);

router.route('/')
    .get(getUsers)
    .post(validate(createUserSchema), createUser);

router.route('/:id')
    .patch(validate(updateUserSchema), updateUser)
    .delete(deactivateUser);

module.exports = router;
