/**
 * grading.js
 * Shared academic grading and human-readable ID generation helpers.
 */

const supabase = require('../config/supabase');

function computeGrade(marksObtained, maxMarks) {
    const max = Number(maxMarks);
    const got = Number(marksObtained);
    if (!max || max <= 0 || Number.isNaN(got)) return 'N/A';
    const pct = (got / max) * 100;
    if (pct >= 90) return 'A+';
    if (pct >= 80) return 'A';
    if (pct >= 70) return 'B+';
    if (pct >= 60) return 'B';
    if (pct >= 50) return 'C';
    if (pct >= 40) return 'D';
    return 'F';
}

function computeFeeNetPayable(fee) {
    const total = Number(fee?.total_amount || 0);
    const scholarship = Number(fee?.scholarship_amount || 0);
    const lateFee = Number(fee?.late_fee_amount || 0);
    return Math.max(0, total - scholarship + lateFee);
}

function computeFeeStatus(paidAmount, netPayable) {
    const paid = Number(paidAmount || 0);
    if (paid >= netPayable && netPayable >= 0) return 'Paid';
    if (paid > 0) return 'Partial';
    return 'Pending';
}

async function generateStudentCode() {
    const year = new Date().getFullYear();
    let prefix = 'SRR';
    try {
        const { data: settings } = await supabase
            .from('academy_settings')
            .select('student_id_prefix')
            .eq('id', 1)
            .maybeSingle();
        if (settings?.student_id_prefix) prefix = settings.student_id_prefix;
    } catch {
        // Fallback to SRR prefix
    }

    const { count } = await supabase
        .from('students')
        .select('id', { count: 'exact', head: true });

    const seq = String((count || 0) + 1).padStart(4, '0');
    let candidate = `${prefix}-${year}-${seq}`;

    const { data: existing } = await supabase
        .from('students')
        .select('id')
        .eq('student_code', candidate)
        .maybeSingle();

    if (existing) {
        const suffix = Math.floor(1000 + Math.random() * 9000);
        candidate = `${prefix}-${year}-${suffix}`;
    }
    return candidate;
}

module.exports = {
    computeGrade,
    computeFeeNetPayable,
    computeFeeStatus,
    generateStudentCode,
};
