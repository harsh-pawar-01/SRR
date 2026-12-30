/**
 * exportUtils.js
 * Client-side PDF (jsPDF + autotable) and Excel (.xlsx) report generators.
 */

import * as XLSX from 'xlsx';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';

export function exportToExcel(filename, sheetName, rows) {
    const safeRows = Array.isArray(rows) && rows.length > 0 ? rows : [{ Note: 'No records available' }];
    const worksheet = XLSX.utils.json_to_sheet(safeRows);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, (sheetName || 'Report').slice(0, 31));
    XLSX.writeFile(workbook, filename.endsWith('.xlsx') ? filename : `${filename}.xlsx`);
}

export function exportTableToPDF(filename, title, subtitle, columns, rows) {
    const doc = new jsPDF({ orientation: columns.length > 6 ? 'landscape' : 'portrait', unit: 'pt', format: 'a4' });
    doc.setFontSize(16);
    doc.setTextColor(6, 95, 70);
    doc.text(title || 'Academy Report', 40, 44);

    doc.setFontSize(9);
    doc.setTextColor(100, 116, 139);
    const generated = `Generated: ${new Date().toLocaleString()}`;
    doc.text(subtitle ? `${subtitle}  |  ${generated}` : generated, 40, 62);

    autoTable(doc, {
        startY: 78,
        head: [columns],
        body: rows.length > 0 ? rows : [[...columns.map((_, i) => (i === 0 ? 'No records found' : ''))]],
        styles: { fontSize: 8, cellPadding: 5, textColor: [30, 41, 59] },
        headStyles: { fillColor: [5, 150, 105], textColor: 255, fontStyle: 'bold' },
        alternateRowStyles: { fillColor: [241, 245, 249] },
        margin: { left: 40, right: 40 },
    });

    doc.save(filename.endsWith('.pdf') ? filename : `${filename}.pdf`);
}

export function exportReceiptPDF(payment, settings = null) {
    const doc = new jsPDF({ unit: 'pt', format: 'a5', orientation: 'landscape' });
    const academyName = settings?.academy_name || 'Shri Rajlaxmi Royal Academy of Science';
    const address = settings?.address || 'Vita, Dist. Sangli, Maharashtra';
    const phone = settings?.phone || '';
    const rawCurrency = settings?.currency_symbol || 'INR ';
    // Built-in jsPDF Helvetica cannot render Unicode '₹' (outputs garbled '¹' and breaks spacing)
    const currency = /[^\x20-\x7E]/.test(rawCurrency) ? 'Rs. ' : rawCurrency;
    const fee = payment?.fees || {};
    const student = fee?.students || {};
    const user = student?.users || {};

    // Header band
    doc.setFillColor(5, 150, 105);
    doc.rect(0, 0, doc.internal.pageSize.getWidth(), 72, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFontSize(15);
    doc.text(academyName, 28, 32);
    doc.setFontSize(9);
    doc.text(`${address}${phone ? '  |  Ph: ' + phone : ''}`, 28, 50);

    doc.setTextColor(15, 23, 42);
    doc.setFontSize(13);
    doc.text('OFFICIAL FEE RECEIPT', 28, 100);

    doc.setFontSize(9);
    doc.setTextColor(71, 85, 105);
    doc.text(`Receipt No: ${payment.receipt_number || payment.id?.slice(0, 8)}`, 400, 96);
    doc.text(`Date: ${new Date(payment.paid_at).toLocaleDateString()}`, 400, 112);

    autoTable(doc, {
        startY: 128,
        theme: 'grid',
        styles: { fontSize: 9, cellPadding: 6 },
        headStyles: { fillColor: [236, 253, 245], textColor: [6, 95, 70] },
        head: [['Student Details', 'Payment Details']],
        body: [
            [
                `Name: ${user.name || 'Student'}\nID: ${student.student_code || user.username || '-'}\nClass: ${student.class_grade || '-'}\nParent: ${student.parent_name || '-'}`,
                `Method: ${payment.method}\nAmount Paid: ${currency}${Number(payment.amount).toLocaleString()}\nTxn/Order: ${payment.razorpay_payment_id || 'Desk Receipt'}\nRemarks: ${payment.remarks || '-'}`,
            ],
        ],
    });

    const net = Math.max(
        0,
        Number(fee.total_amount || 0) - Number(fee.scholarship_amount || 0) + Number(fee.late_fee_amount || 0)
    );
    const balance = Math.max(0, net - Number(fee.paid_amount || 0));

    autoTable(doc, {
        startY: doc.lastAutoTable.finalY + 14,
        theme: 'striped',
        styles: { fontSize: 9, cellPadding: 6 },
        headStyles: { fillColor: [5, 150, 105], textColor: 255 },
        head: [['Gross Fee', 'Scholarship', 'Late Fee', 'Net Payable', 'Total Paid', 'Balance Due']],
        body: [
            [
                `${currency}${Number(fee.total_amount || 0).toLocaleString()}`,
                `${currency}${Number(fee.scholarship_amount || 0).toLocaleString()}`,
                `${currency}${Number(fee.late_fee_amount || 0).toLocaleString()}`,
                `${currency}${net.toLocaleString()}`,
                `${currency}${Number(fee.paid_amount || 0).toLocaleString()}`,
                `${currency}${balance.toLocaleString()}`,
            ],
        ],
    });

    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text('This is a computer-generated receipt issued by the Academy Office.', 28, doc.internal.pageSize.getHeight() - 28);
    doc.text('Authorized Signature', 430, doc.internal.pageSize.getHeight() - 28);

    doc.save(`receipt-${payment.receipt_number || 'payment'}.pdf`);
}

export function exportReportCardPDF(reportData) {
    const { student, results = [], summary = {}, settings = null } = reportData || {};
    const doc = new jsPDF({ unit: 'pt', format: 'a4' });
    const academyName = settings?.academy_name || 'Shri Rajlaxmi Royal Academy of Science';

    doc.setFillColor(5, 150, 105);
    doc.rect(0, 0, doc.internal.pageSize.getWidth(), 82, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFontSize(17);
    doc.text(academyName, 40, 38);
    doc.setFontSize(10);
    doc.text(`Student Academic Report Card  |  Academic Year: ${settings?.academic_year || '2026-27'}`, 40, 58);

    doc.setTextColor(15, 23, 42);
    doc.setFontSize(10);
    const infoY = 108;
    doc.text(`Student Name: ${student?.users?.name || '-'}`, 40, infoY);
    doc.text(`Student ID: ${student?.student_code || student?.users?.username || '-'}`, 320, infoY);
    doc.text(`Class / Grade: ${student?.class_grade || '-'}`, 40, infoY + 18);
    doc.text(`Batch: ${student?.batches?.name || 'Unassigned'}`, 320, infoY + 18);
    doc.text(`Parent / Guardian: ${student?.parent_name || '-'}`, 40, infoY + 36);
    doc.text(`College: ${student?.college_name || '-'}`, 320, infoY + 36);

    autoTable(doc, {
        startY: infoY + 56,
        head: [['Date', 'Exam / Test', 'Subject', 'Obtained', 'Max', 'Percent', 'Grade', 'Remarks']],
        body:
            results.length > 0
                ? results.map((r) => [
                      r.date,
                      r.test_name,
                      r.subject,
                      String(r.marks_obtained),
                      String(r.total_marks),
                      `${r.percentage}%`,
                      r.grade,
                      r.remarks || '-',
                  ])
                : [['-', 'No examination records available', '', '', '', '', '', '']],
        styles: { fontSize: 8.5, cellPadding: 5 },
        headStyles: { fillColor: [5, 150, 105], textColor: 255 },
        alternateRowStyles: { fillColor: [241, 245, 249] },
        margin: { left: 40, right: 40 },
    });

    const fy = doc.lastAutoTable.finalY + 24;
    doc.setFillColor(236, 253, 245);
    doc.roundedRect(40, fy, 515, 56, 8, 8, 'F');
    doc.setTextColor(6, 95, 70);
    doc.setFontSize(11);
    doc.text(`Total Exams: ${summary.totalExams || 0}`, 60, fy + 24);
    doc.text(`Total Score: ${summary.totalObtained || 0} / ${summary.totalMax || 0}`, 185, fy + 24);
    doc.text(`Overall %: ${summary.overallPercentage || 0}%`, 355, fy + 24);
    doc.text(`Grade: ${summary.overallGrade || 'N/A'}`, 465, fy + 24);
    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text('Generated by SRR Academy Portal', 60, fy + 44);

    doc.save(`report-card-${student?.student_code || 'student'}.pdf`);
}

export function exportSalarySlipPDF(payrollRecord, userProfile) {
    const doc = new jsPDF({ unit: 'pt', format: 'a5', orientation: 'landscape' });
    doc.setFillColor(5, 150, 105);
    doc.rect(0, 0, doc.internal.pageSize.getWidth(), 68, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFontSize(15);
    doc.text('Shri Rajlaxmi Royal Academy of Science', 28, 30);
    doc.setFontSize(9);
    doc.text(`OFFICIAL SALARY SLIP  |  ${payrollRecord.month_year}`, 28, 48);

    doc.setTextColor(15, 23, 42);
    doc.setFontSize(10);
    doc.text(`Employee: ${userProfile?.name || payrollRecord.users?.name || '-'}`, 28, 96);
    doc.text(`Role / Subject: ${userProfile?.role || payrollRecord.users?.role || 'Teacher'} ${userProfile?.subject ? `(${userProfile.subject})` : ''}`, 28, 114);
    doc.text(`Status: ${payrollRecord.status}`, 390, 96);
    doc.text(`Paid Date: ${payrollRecord.paid_date || 'Pending'}`, 390, 114);
    if (payrollRecord.payment_method) {
        doc.text(`Method: ${payrollRecord.payment_method}`, 390, 128);
    }

    autoTable(doc, {
        startY: 140,
        theme: 'grid',
        styles: { fontSize: 10, cellPadding: 8 },
        headStyles: { fillColor: [5, 150, 105], textColor: 255 },
        head: [['Component', 'Amount (INR)']],
        body: [
            ['Basic Salary', String(Number(payrollRecord.basic_salary || 0).toLocaleString())],
            ['Allowances', String(Number(payrollRecord.allowances || 0).toLocaleString())],
            ['Deductions', `- ${Number(payrollRecord.deductions || 0).toLocaleString()}`],
            ['Net Payable Salary', String(Number(payrollRecord.net_salary || 0).toLocaleString())],
        ],
    });

    doc.setFontSize(8);
    doc.setTextColor(100, 116, 139);
    doc.text(`Ref: ${payrollRecord.reference_id || '-'}  |  External payment record (processed outside app)`, 28, doc.internal.pageSize.getHeight() - 28);
    doc.text('Authorized Directorate Signature', 400, doc.internal.pageSize.getHeight() - 28);
    doc.save(`salary-slip-${(payrollRecord.month_year || 'month').replace(/\s+/g, '-')}.pdf`);
}

export function exportStudentIdCardPDF(student, settings = null) {
    const doc = new jsPDF({ unit: 'pt', format: [242, 153], orientation: 'landscape' }); // Standard CR80-ish ratio
    doc.setFillColor(5, 150, 105);
    doc.rect(0, 0, 242, 38, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFontSize(9);
    doc.text((settings?.academy_name || 'SRR Academy of Science').slice(0, 38), 12, 18);
    doc.setFontSize(7);
    doc.text(`STUDENT IDENTITY CARD  |  ${settings?.academic_year || '2026-27'}`, 12, 30);

    doc.setFillColor(236, 253, 245);
    doc.roundedRect(12, 48, 48, 56, 4, 4, 'F');
    doc.setTextColor(6, 95, 70);
    doc.setFontSize(18);
    doc.text((student?.users?.name || 'S').charAt(0).toUpperCase(), 29, 82);

    doc.setTextColor(15, 23, 42);
    doc.setFontSize(10);
    doc.text((student?.users?.name || 'Student').slice(0, 26), 70, 60);
    doc.setFontSize(7.5);
    doc.setTextColor(71, 85, 105);
    doc.text(`ID: ${student?.student_code || student?.users?.username || '-'}`, 70, 74);
    doc.text(`Class: ${student?.class_grade || '-'}`, 70, 86);
    doc.text(`Batch: ${(student?.batches?.name || 'General').slice(0, 26)}`, 70, 98);
    doc.text(`Mobile: ${student?.mobile_no || '-'}`, 70, 110);

    doc.setDrawColor(203, 213, 225);
    doc.line(12, 122, 230, 122);
    doc.setFontSize(6.5);
    doc.text(`Parent: ${student?.parent_name || '-'} (${student?.parent_mobile_no || '-'})`, 12, 134);
    doc.text(settings?.phone ? `Office: ${settings.phone}` : 'Authorized Academy Card', 12, 144);
    doc.save(`id-card-${student?.student_code || 'student'}.pdf`);
}

export function exportAdmissionFormPDF(student, settings = null) {
    const doc = new jsPDF({ unit: 'pt', format: 'a4' });
    doc.setFillColor(5, 150, 105);
    doc.rect(0, 0, doc.internal.pageSize.getWidth(), 82, 'F');
    doc.setTextColor(255, 255, 255);
    doc.setFontSize(17);
    doc.text(settings?.academy_name || 'Shri Rajlaxmi Royal Academy of Science', 40, 38);
    doc.setFontSize(10);
    doc.text(`OFFICIAL ADMISSION FORM  |  Academic Year: ${settings?.academic_year || '2026-27'}`, 40, 58);

    autoTable(doc, {
        startY: 106,
        theme: 'grid',
        styles: { fontSize: 9.5, cellPadding: 7 },
        headStyles: { fillColor: [236, 253, 245], textColor: [6, 95, 70] },
        head: [['Field', 'Details']],
        body: [
            ['Unique Student ID', student?.student_code || '-'],
            ['Admission Date', student?.admission_date ? new Date(student.admission_date).toLocaleDateString() : '-'],
            ['Full Name', student?.users?.name || '-'],
            ['Portal Username', student?.users?.username || '-'],
            ['Standard / Class', student?.class_grade || '-'],
            ['Course', student?.courses?.name || '-'],
            ['Assigned Batch', student?.batches?.name || '-'],
            ['Student Mobile', student?.mobile_no || '-'],
            ['Email', student?.users?.email || '-'],
            ['Date of Birth / Gender', `${student?.dob || '-'} / ${student?.gender || '-'}`],
            ['Blood Group', student?.blood_group || '-'],
            ['Parent / Guardian Name', student?.parent_name || '-'],
            ['Parent Mobile', student?.parent_mobile_no || '-'],
            ['Emergency Contact', student?.emergency_contact || '-'],
            ['College / School', student?.college_name || '-'],
            ['Residential Address', student?.address || '-'],
        ],
    });

    const fy = doc.lastAutoTable.finalY + 56;
    doc.setFontSize(9);
    doc.setTextColor(71, 85, 105);
    doc.text('Student Signature: ______________________', 40, fy);
    doc.text('Parent Signature: ______________________', 220, fy);
    doc.text('Office Seal & Sign: ___________________', 400, fy);
    doc.save(`admission-form-${student?.student_code || 'student'}.pdf`);
}
