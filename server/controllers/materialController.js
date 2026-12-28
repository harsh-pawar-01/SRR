/**
 * materialController.js
 * Study materials (PDF/DOC/Image uploads to Supabase Storage) & video links by subject/batch.
 */

const { z } = require('zod');
const supabase = require('../config/supabase');
const { uploadBuffer, createSignedUrl, removeFile } = require('../utils/storage');
const { logActivity } = require('../utils/activityLogger');
const { notifyBatchStudents } = require('../utils/notificationHelper');

function isValidHttpUrl(val) {
    try {
        const u = new URL(val);
        return u.protocol === 'https:' || u.protocol === 'http:';
    } catch {
        return false;
    }
}

exports.getMaterials = async (req, res, next) => {
    try {
        const { batch_id, subject_name, class_grade, material_type } = req.query;

        let query = supabase
            .from('study_materials')
            .select('*, batches(id, name, code)')
            .eq('is_active', true)
            .order('created_at', { ascending: false });

        if (batch_id && batch_id !== 'All') query = query.eq('batch_id', batch_id);
        if (subject_name && subject_name !== 'All') query = query.eq('subject_name', subject_name);
        if (class_grade && class_grade !== 'All') query = query.eq('class_grade', class_grade);
        if (material_type && material_type !== 'All') query = query.eq('material_type', material_type);

        if (req.user.role === 'teacher') {
            const assigned = req.user.assignedBatchIds || [];
            if (assigned.length > 0) {
                query = query.or(`uploaded_by.eq.${req.user.id},batch_id.in.(${assigned.join(',')})`);
            } else {
                query = query.eq('uploaded_by', req.user.id);
            }
        } else if (req.user.role === 'student') {
            if (req.user.batchId) {
                query = query.or(`batch_id.eq.${req.user.batchId},batch_id.is.null`);
            } else {
                query = query.is('batch_id', null);
            }
        }

        const { data, error } = await query;
        if (error) return res.status(500).json({ success: false, message: error.message });

        let list = data || [];
        if (req.user.role === 'student' && req.user.classGrade) {
            list = list.filter((m) => !m.class_grade || m.class_grade === req.user.classGrade);
        }

        const enriched = await Promise.all(
            list.map(async (m) => ({
                ...m,
                download_url: m.file_path ? await createSignedUrl(m.file_path, 3600) : m.external_url || null,
            }))
        );

        return res.status(200).json({ success: true, count: enriched.length, data: enriched });
    } catch (err) {
        next(err);
    }
};

exports.createMaterial = async (req, res, next) => {
    try {
        const { title, description, material_type, subject_name, class_grade, batch_id, external_url } = req.body;

        if (!title || title.trim().length < 2) {
            return res.status(400).json({ success: false, message: 'Material title is required' });
        }

        const finalSubject =
            req.user.role === 'teacher' && req.user.subject
                ? req.user.subject
                : (subject_name || '').trim();

        if (!finalSubject) {
            return res.status(400).json({ success: false, message: 'Subject is required' });
        }

        if (req.user.role === 'teacher' && batch_id) {
            const assigned = req.user.assignedBatchIds || [];
            if (!assigned.includes(batch_id)) {
                return res.status(403).json({
                    success: false,
                    message: 'You can only upload study materials to your assigned batches',
                });
            }
        }

        const finalType = ['file', 'video_link', 'link'].includes(material_type)
            ? material_type
            : req.file
            ? 'file'
            : 'video_link';

        let uploaded = null;
        if (finalType === 'file') {
            if (!req.file) {
                return res.status(400).json({ success: false, message: 'Please attach a file (PDF, DOC, or image)' });
            }
            uploaded = await uploadBuffer(
                `materials/${batch_id || 'general'}`,
                req.file.originalname,
                req.file.buffer,
                req.file.mimetype
            );
        } else {
            if (!external_url || !isValidHttpUrl(external_url.trim())) {
                return res.status(400).json({
                    success: false,
                    message: 'Please provide a valid http(s) URL for the video or resource link',
                });
            }
        }

        const { data: created, error } = await supabase
            .from('study_materials')
            .insert({
                title: title.trim(),
                description: description ? description.trim() : null,
                material_type: finalType,
                subject_name: finalSubject,
                class_grade: class_grade || null,
                batch_id: batch_id || null,
                file_name: uploaded?.fileName || null,
                file_path: uploaded?.filePath || null,
                mime_type: uploaded?.mimeType || null,
                file_size: uploaded?.fileSize || null,
                external_url: finalType === 'file' ? null : external_url.trim(),
                uploaded_by: req.user.id,
                uploaded_by_name: req.user.name || req.user.username,
                is_active: true,
            })
            .select('*, batches(id, name, code)')
            .single();

        if (error) {
            if (uploaded?.filePath) await removeFile(uploaded.filePath).catch(() => {});
            return res.status(400).json({ success: false, message: error.message });
        }

        if (created.batch_id) {
            await notifyBatchStudents([created.batch_id], {
                title: `New ${finalSubject} Material`,
                message: `${req.user.name || 'Faculty'} posted "${created.title}".`,
                type: 'info',
                link_tab: 'materials',
            });
        }

        await logActivity(req, 'STUDY_MATERIAL_CREATED', 'study_material', created.id, {
            title: created.title,
            type: created.material_type,
            subject: finalSubject,
        });

        const downloadUrl = created.file_path ? await createSignedUrl(created.file_path, 3600) : created.external_url;
        return res.status(201).json({
            success: true,
            message: 'Study material published successfully',
            data: { ...created, download_url: downloadUrl },
        });
    } catch (err) {
        next(err);
    }
};

exports.downloadMaterial = async (req, res, next) => {
    try {
        const { id } = req.params;
        const { data: mat } = await supabase
            .from('study_materials')
            .select('*')
            .eq('id', id)
            .eq('is_active', true)
            .maybeSingle();

        if (!mat) return res.status(404).json({ success: false, message: 'Material not found' });

        if (req.user.role === 'student' && mat.batch_id && mat.batch_id !== req.user.batchId) {
            return res.status(403).json({ success: false, message: 'Access denied' });
        }
        if (req.user.role === 'teacher' && mat.uploaded_by !== req.user.id) {
            const assigned = req.user.assignedBatchIds || [];
            if (!mat.batch_id || !assigned.includes(mat.batch_id)) {
                return res.status(403).json({ success: false, message: 'Access denied' });
            }
        }

        const url = mat.file_path ? await createSignedUrl(mat.file_path, 600) : mat.external_url;
        if (!url) return res.status(404).json({ success: false, message: 'Download URL unavailable' });

        return res.status(200).json({
            success: true,
            data: { url, file_name: mat.file_name || mat.title, material_type: mat.material_type },
        });
    } catch (err) {
        next(err);
    }
};

exports.deleteMaterial = async (req, res, next) => {
    try {
        const { id } = req.params;
        const { data: mat } = await supabase.from('study_materials').select('*').eq('id', id).maybeSingle();
        if (!mat) return res.status(404).json({ success: false, message: 'Material not found' });

        if (req.user.role !== 'admin' && mat.uploaded_by !== req.user.id) {
            return res.status(403).json({ success: false, message: 'You can only delete materials you uploaded' });
        }

        await supabase.from('study_materials').update({ is_active: false }).eq('id', id);
        if (mat.file_path) await removeFile(mat.file_path).catch(() => {});

        await logActivity(req, 'STUDY_MATERIAL_DELETED', 'study_material', id, { title: mat.title });
        return res.status(200).json({ success: true, message: 'Study material removed' });
    } catch (err) {
        next(err);
    }
};
