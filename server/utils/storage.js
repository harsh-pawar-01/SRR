/**
 * storage.js
 * Supabase Storage wrapper using service_role key for private academy files.
 */

const path = require('path');
const crypto = require('crypto');
const supabase = require('../config/supabase');

const BUCKET_NAME = process.env.SUPABASE_STORAGE_BUCKET || 'academy-files';
let bucketVerified = false;

const ALLOWED_MIME_TYPES = new Set([
    'image/jpeg',
    'image/png',
    'image/webp',
    'application/pdf',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
]);

async function ensureBucket() {
    if (bucketVerified) return;
    try {
        const { data: buckets, error } = await supabase.storage.listBuckets();
        if (error) throw error;
        const exists = (buckets || []).some((b) => b.name === BUCKET_NAME);
        if (!exists) {
            const { error: createErr } = await supabase.storage.createBucket(BUCKET_NAME, {
                public: false,
                fileSizeLimit: 10 * 1024 * 1024,
            });
            if (createErr && !createErr.message?.includes('already exists')) {
                throw createErr;
            }
        }
        bucketVerified = true;
    } catch (err) {
        console.warn('Storage bucket check warning:', err.message);
    }
}

function sanitizeFileName(originalName) {
    const ext = path.extname(originalName || '').toLowerCase().replace(/[^a-z0-9.]/g, '');
    const base = path
        .basename(originalName || 'file', path.extname(originalName || ''))
        .toLowerCase()
        .replace(/[^a-z0-9_-]/g, '_')
        .slice(0, 50);
    const rand = crypto.randomBytes(6).toString('hex');
    return `${base || 'file'}_${rand}${ext || ''}`;
}

async function uploadBuffer(folder, originalName, buffer, mimeType) {
    if (!ALLOWED_MIME_TYPES.has(mimeType)) {
        const err = new Error(`Unsupported file type: ${mimeType}`);
        err.statusCode = 400;
        throw err;
    }
    await ensureBucket();
    const safeName = sanitizeFileName(originalName);
    const filePath = `${folder}/${safeName}`;

    const { error } = await supabase.storage
        .from(BUCKET_NAME)
        .upload(filePath, buffer, {
            contentType: mimeType,
            upsert: false,
        });

    if (error) {
        const err = new Error(`File upload failed: ${error.message}`);
        err.statusCode = 500;
        throw err;
    }

    return {
        filePath,
        fileName: originalName || safeName,
        mimeType,
        fileSize: buffer.length,
    };
}

async function createSignedUrl(filePath, expiresInSeconds = 3600) {
    if (!filePath) return null;
    await ensureBucket();
    const { data, error } = await supabase.storage
        .from(BUCKET_NAME)
        .createSignedUrl(filePath, expiresInSeconds);

    if (error) {
        return null;
    }
    return data?.signedUrl || null;
}

async function removeFile(filePath) {
    if (!filePath) return;
    await ensureBucket();
    await supabase.storage.from(BUCKET_NAME).remove([filePath]);
}

module.exports = {
    BUCKET_NAME,
    ALLOWED_MIME_TYPES,
    ensureBucket,
    uploadBuffer,
    createSignedUrl,
    removeFile,
};
