import fs from 'node:fs';
import path from 'node:path';
import dns from 'node:dns';
import { createRequire } from 'node:module';

dns.setDefaultResultOrder('ipv4first');

const require = createRequire(import.meta.url);
const bcrypt = require(path.resolve('server/node_modules/bcryptjs'));
const jwt = require(path.resolve('server/node_modules/jsonwebtoken'));

function parseEnvFile(filePath, label) {
  if (!fs.existsSync(filePath)) {
    throw new Error(`${label} not found at ${filePath}`);
  }
  const env = {};
  for (const line of fs.readFileSync(filePath, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m) env[m[1]] = m[2].replace(/^['"]|['"]$/g, '');
  }
  return env;
}

export default async function globalSetup() {
  const env = parseEnvFile(path.resolve('server/.env'), 'server/.env');
  const e2eEnv = parseEnvFile(path.resolve('e2e/.env.local'), 'e2e/.env.local (copy e2e/.env.local.example)');

  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY || !env.JWT_SECRET) {
    throw new Error('SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, and JWT_SECRET are required in server/.env');
  }
  if ((env.RAZORPAY_KEY_ID || '').startsWith('rzp_live_')) {
    throw new Error('SAFETY ABORT: Live Razorpay key detected in server/.env!');
  }

  const requiredKeys = [
    'E2E_ADMIN_PASSWORD',
    'E2E_TEACHER_PASSWORD',
    'E2E_RECEPTION_PASSWORD',
    'E2E_STUDENT_PASSWORD',
    'E2E_ADMITTED_PASSWORD',
    'E2E_TOGGLE_PASSWORD',
    'E2E_RESET_PASSWORD',
    'E2E_RESET_NEW_PASSWORD',
  ];
  for (const k of requiredKeys) {
    if (!e2eEnv[k]) throw new Error(`Missing required secret ${k} in e2e/.env.local`);
  }

  const base = env.SUPABASE_URL.replace(/\/$/, '');
  const hdr = {
    apikey: env.SUPABASE_SERVICE_ROLE_KEY,
    Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
    'Content-Type': 'application/json',
    Prefer: 'return=representation',
  };

  async function rest(endpoint, opts = {}) {
    let lastErr;
    for (let attempt = 1; attempt <= 3; attempt++) {
      try {
        const r = await fetch(`${base}/rest/v1/${endpoint}`, {
          ...opts,
          headers: { ...hdr, ...(opts.headers || {}) },
        });
        const text = await r.text();
        if (!r.ok) throw new Error(`Supabase ${endpoint} -> ${r.status}: ${text}`);
        return text ? JSON.parse(text) : null;
      } catch (err) {
        lastErr = err;
        if (attempt < 3 && /fetch failed|timeout|ECONNRESET/i.test(String(err.message || err))) {
          await new Promise((res) => setTimeout(res, 1500 * attempt));
          continue;
        }
        throw err;
      }
    }
    throw lastErr;
  }

  const testDefs = [
    {
      key: 'admin',
      username: e2eEnv.E2E_ADMIN_USERNAME || 'test_e2e_admin',
      password: e2eEnv.E2E_ADMIN_PASSWORD,
      name: 'TEST E2E Admin',
      role: 'admin',
      subject: null,
      phone: '9000010001',
      email: 'test_e2e_admin@srr-qa.local',
      permissions: {},
    },
    {
      key: 'teacher',
      username: e2eEnv.E2E_TEACHER_USERNAME || 'test_e2e_teacher',
      password: e2eEnv.E2E_TEACHER_PASSWORD,
      name: 'TEST E2E Teacher',
      role: 'teacher',
      subject: 'Physics',
      phone: '9000010002',
      email: 'test_e2e_teacher@srr-qa.local',
      permissions: {},
    },
    {
      key: 'reception',
      username: e2eEnv.E2E_RECEPTION_USERNAME || 'test_e2e_reception',
      password: e2eEnv.E2E_RECEPTION_PASSWORD,
      name: 'TEST E2E Reception',
      role: 'reception',
      subject: null,
      phone: '9000010003',
      email: 'test_e2e_reception@srr-qa.local',
      permissions: {
        can_admit_students: true,
        can_edit_students: true,
        can_archive_students: true,
        can_promote_students: false,
        can_create_fees: true,
        can_collect_fees: true,
        can_mark_attendance: true,
        can_enter_marks: false,
        can_manage_enquiries: true,
        can_manage_visitors: true,
        can_manage_complaints: true,
        can_view_reports: true,
      },
    },
    {
      key: 'student',
      username: e2eEnv.E2E_STUDENT_USERNAME || 'test_e2e_student',
      password: e2eEnv.E2E_STUDENT_PASSWORD,
      name: 'TEST E2E Student',
      role: 'student',
      subject: null,
      phone: '9000010004',
      email: 'test_e2e_student@srr-qa.local',
      permissions: {},
    },
  ];

  const extraDefs = [
    {
      key: 'toggle',
      username: e2eEnv.E2E_TOGGLE_USERNAME || 'test_e2e_toggle',
      password: e2eEnv.E2E_TOGGLE_PASSWORD,
      name: 'TEST E2E Toggle Account',
      role: 'reception',
      subject: null,
      phone: '9000010005',
      email: 'test_e2e_toggle@srr-qa.local',
      permissions: { can_view_reports: true },
    },
    {
      key: 'reset',
      username: e2eEnv.E2E_RESET_USERNAME || 'test_e2e_reset',
      password: e2eEnv.E2E_RESET_PASSWORD,
      name: 'TEST E2E Reset Account',
      role: 'reception',
      subject: null,
      phone: '9000010006',
      email: 'test_e2e_reset@srr-qa.local',
      permissions: { can_view_reports: true },
    },
  ];

  const users = {};
  const tokens = {};
  for (const acc of [...testDefs, ...extraDefs]) {
    if (!acc.name.startsWith('TEST')) throw new Error(`Refusing non-TEST name: ${acc.name}`);
    const existing = await rest(`users?select=id,username,name,role,subject,phone,email,is_active&username=eq.${acc.username}`);
    const password_hash = await bcrypt.hash(acc.password, 8);
    let u;
    if (existing.length > 0) {
      if (!existing[0].name.startsWith('TEST')) {
        throw new Error(`Refusing to touch non-TEST user: ${existing[0].username}`);
      }
      const [upd] = await rest(`users?id=eq.${existing[0].id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          password_hash,
          is_active: true,
          is_archived: false,
          subject: acc.subject,
          permissions: acc.permissions,
        }),
      });
      u = upd;
    } else {
      const [created] = await rest('users', {
        method: 'POST',
        body: JSON.stringify({
          username: acc.username,
          password_hash,
          name: acc.name,
          role: acc.role,
          subject: acc.subject,
          phone: acc.phone,
          email: acc.email,
          is_active: true,
          permissions: acc.permissions,
        }),
      });
      u = created;
    }
    users[acc.key] = {
      id: u.id,
      username: u.username,
      name: u.name,
      role: u.role,
      subject: u.subject,
      phone: u.phone,
      email: u.email,
    };
    tokens[acc.key] = jwt.sign({ id: u.id, role: u.role }, env.JWT_SECRET, { expiresIn: '2h' });
  }

  let stRows = await rest(`students?select=id,user_id,student_code,class_grade,course_id,batch_id&user_id=eq.${users.student.id}`);
  let studentProfile;
  if (stRows.length > 0) {
    studentProfile = stRows[0];
  } else {
    const [createdSt] = await rest('students', {
      method: 'POST',
      body: JSON.stringify({
        user_id: users.student.id,
        student_code: 'TEST-E2E-0001',
        mobile_no: '9000010004',
        parent_name: 'TEST E2E Parent',
        parent_mobile_no: '9000010099',
        address: 'TEST E2E Address, Vita',
        college_name: 'TEST E2E Junior College',
        class_grade: '11th',
        gender: 'Other',
      }),
    });
    studentProfile = createdSt;
  }
  users.student.studentId = studentProfile.id;
  users.student.classGrade = studentProfile.class_grade;

  // Reset only our own TEST E2E accounts' repeatable fixtures (never touch non-TEST rows)
  await rest(`fees?student_id=eq.${studentProfile.id}&notes=like.TEST%20E2E*`, { method: 'DELETE' }).catch(() => {});
  await rest(`timetables?teacher_id=eq.${users.teacher.id}`, { method: 'DELETE' }).catch(() => {});
  await rest(`password_reset_tokens?user_id=eq.${users.reset.id}`, { method: 'DELETE' }).catch(() => {});

  const authDir = path.resolve('e2e/.auth');
  fs.mkdirSync(authDir, { recursive: true });
  const runTag = String(Date.now()).slice(-6);

  // Strip password fields from logs; store only in git-ignored e2e/.auth/state.json for spec consumption
  fs.writeFileSync(
    path.join(authDir, 'state.json'),
    JSON.stringify(
      {
        accounts: testDefs.map(({ key, ...restDef }) => restDef),
        extraAccounts: extraDefs,
        admittedPassword: e2eEnv.E2E_ADMITTED_PASSWORD,
        resetNewPassword: e2eEnv.E2E_RESET_NEW_PASSWORD,
        users,
        tokens,
        studentProfile,
        runTag,
        apiBase: 'http://localhost:5000',
        supabaseUrl: env.SUPABASE_URL,
      },
      null,
      2
    ),
    'utf8'
  );
}
