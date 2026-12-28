/**
 * upload.js
 * Multer memory storage middleware for safe file uploads to Supabase Storage.
 */

const multer = require('multer');
const { ALLOWED_MIME_TYPES } = require('../utils/storage');

const storage = multer.memoryStorage();

const upload = multer({
    storage,
    limits: {
        fileSize: 10 * 1024 * 1024, // 10 MB max
    },
    fileFilter: (req, file, cb) => {
        if (ALLOWED_MIME_TYPES.has(file.mimetype)) {
            cb(null, true);
        } else {
            const err = new Error('Invalid file type. Allowed: JPEG, PNG, WEBP, PDF, DOC, DOCX.');
            err.statusCode = 400;
            cb(err, false);
        }
    },
});

module.exports = upload;
