/* ==========================================================================
   SEHAT ERP — Core Application Logic
   Cloud Sync via Supabase (Auth + Postgres Tables) & Real EmailJS 6-Digit OTP
   with Role-Based Access Control (RBAC) and automatic localStorage fallback.
   ========================================================================== */

const SUPABASE_URL = 'https://pdylioesdjbrtzxmtikk.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_E9BUcMpSfIByXel3hxEXHw_G7XB-ksi';
const sb = window.supabase
  ? window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY)
  : null;

const DEFAULT_EMAILJS_CFG = {
  publicKey: 'YIkYVPkUwWgfGA734',
  serviceId: 'service_g6loskg',
  templateId: 'template_yiej2r9'
};

const STORAGE_KEYS = {
  USERS: 'sehat_erp_users_v1',
  SESSION: 'sehat_erp_session_v1',
  DATA: 'sehat_erp_data_v1',
  EMAIL_CFG: 'sehat_erp_emailjs_v1',
  THEME: 'sehat_erp_theme_v1',
  INV_DESC: 'sehat_erp_inv_desc_v1'
};

const COLLECTION_TABLES = {
  patients: { table: 'patients', pk: 'patient_id' },
  staff: { table: 'staff_directory', pk: 'staff_id' },
  labOrders: { table: 'lab_orders', pk: 'lab_id' },
  prescriptions: { table: 'prescriptions', pk: 'rx_id' },
  inventory: { table: 'inventory', pk: 'item_id' },
  announcements: { table: 'announcements', pk: 'notice_id' }
};

/* ================= ROLE-BASED ACCESS CONTROL (RBAC) POLICIES ================= */
const LEGACY_ROLE_MAP = {
  'OPD Doctor': 'Doctor / Physician',
  'Receptionist': 'Nurse / Triage',
  'Lab Technician': 'Lab Technologist'
};

const ROLE_POLICIES = {
  'Hospital Admin': {
    views: ['dashboard', 'patients', 'staff', 'clinical', 'inventory', 'announcements', 'reports', 'settings'],
    banner: {
      badge: 'Hospital Admin',
      title: 'Full Administrative Control',
      desc: 'Unrestricted access to all 7 hospital modules, record creation/deletion, staff management, and EmailJS system settings.',
      scope: 'Full System Access'
    },
    permissions: {
      addPatient: true, editPatient: true, deletePatient: true,
      addStaff: true, deleteStaff: true,
      addLab: true, editLab: true, deleteLab: true,
      addRx: true, editRx: true, deleteRx: true,
      addInventory: true, restockInventory: true, dispenseInventory: true, deleteInventory: true,
      postAnnouncement: true, deleteAnnouncement: true,
      manageEmailSettings: true,
      prioritizeClinical: null
    }
  },
  'Doctor / Physician': {
    views: ['dashboard', 'patients', 'staff', 'clinical', 'announcements', 'settings'],
    banner: {
      badge: 'Doctor / Physician',
      title: 'Clinical Doctor Workspace',
      desc: 'Full patient registration & status updates, diagnostic lab ordering, and prescription writing. Staff & circulars are read-only.',
      scope: 'Clinical & EMR Scope'
    },
    permissions: {
      addPatient: true, editPatient: true, deletePatient: false,
      addStaff: false, deleteStaff: false,
      addLab: true, editLab: false, deleteLab: false,
      addRx: true, editRx: false, deleteRx: false,
      addInventory: false, restockInventory: false, dispenseInventory: false, deleteInventory: false,
      postAnnouncement: false, deleteAnnouncement: false,
      manageEmailSettings: false,
      prioritizeClinical: null
    }
  },
  'Nurse / Triage': {
    views: ['dashboard', 'patients', 'staff', 'announcements', 'settings'],
    banner: {
      badge: 'Nurse / Triage',
      title: 'Nursing & OPD Triage Workspace',
      desc: 'Register incoming patients for OPD/IPD triage and update patient status. Staff directory and circulars are read-only.',
      scope: 'Patient Intake & Triage'
    },
    permissions: {
      addPatient: true, editPatient: true, deletePatient: false,
      addStaff: false, deleteStaff: false,
      addLab: false, editLab: false, deleteLab: false,
      addRx: false, editRx: false, deleteRx: false,
      addInventory: false, restockInventory: false, dispenseInventory: false, deleteInventory: false,
      postAnnouncement: false, deleteAnnouncement: false,
      manageEmailSettings: false,
      prioritizeClinical: null
    }
  },
  'Lab Technologist': {
    views: ['dashboard', 'clinical', 'announcements', 'settings'],
    banner: {
      badge: 'Lab Technologist',
      title: 'Laboratory Diagnostic Console',
      desc: 'Prioritized diagnostic queue with full lab test ordering and result status updates. Pharmacy prescriptions remain read-only.',
      scope: 'Diagnostics Scope'
    },
    permissions: {
      addPatient: false, editPatient: false, deletePatient: false,
      addStaff: false, deleteStaff: false,
      addLab: true, editLab: true, deleteLab: false,
      addRx: false, editRx: false, deleteRx: false,
      addInventory: false, restockInventory: false, dispenseInventory: false, deleteInventory: false,
      postAnnouncement: false, deleteAnnouncement: false,
      manageEmailSettings: false,
      prioritizeClinical: 'lab'
    }
  },
  'Pharmacist': {
    views: ['dashboard', 'clinical', 'inventory', 'announcements', 'settings'],
    banner: {
      badge: 'Pharmacist',
      title: 'Pharmacy & Stock Console',
      desc: 'Prioritized prescription dispensing queue and medicine stock dispensing. Diagnostic lab orders remain read-only.',
      scope: 'Dispensing & Stock Scope'
    },
    permissions: {
      addPatient: false, editPatient: false, deletePatient: false,
      addStaff: false, deleteStaff: false,
      addLab: false, editLab: false, deleteLab: false,
      addRx: false, editRx: true, deleteRx: false,
      addInventory: false, restockInventory: false, dispenseInventory: true, deleteInventory: false,
      postAnnouncement: false, deleteAnnouncement: false,
      manageEmailSettings: false,
      prioritizeClinical: 'pharmacy'
    }
  },
  'Inventory / Store Manager': {
    views: ['dashboard', 'inventory', 'reports', 'announcements', 'settings'],
    banner: {
      badge: 'Inventory / Store Manager',
      title: 'Medical Inventory & Store Console',
      desc: 'Full management of medicine stock, clinical descriptions, restocking, deletions, and inventory export reports.',
      scope: 'Supply Chain & Reports'
    },
    permissions: {
      addPatient: false, editPatient: false, deletePatient: false,
      addStaff: false, deleteStaff: false,
      addLab: false, editLab: false, deleteLab: false,
      addRx: false, editRx: false, deleteRx: false,
      addInventory: true, restockInventory: true, dispenseInventory: true, deleteInventory: true,
      postAnnouncement: false, deleteAnnouncement: false,
      manageEmailSettings: false,
      prioritizeClinical: null
    }
  }
};

function normalizeRole(role) {
  const mapped = LEGACY_ROLE_MAP[role] || role;
  return ROLE_POLICIES[mapped] ? mapped : 'Hospital Admin';
}

function getRolePolicy(role) {
  return ROLE_POLICIES[normalizeRole(role)];
}

// Clean initial state with ZERO dummy records so user enters their own data
function getInitialData() {
  return {
    patients: [],
    staff: [],
    labOrders: [],
    prescriptions: [],
    inventory: [],
    announcements: []
  };
}

let appData = JSON.parse(localStorage.getItem(STORAGE_KEYS.DATA)) || getInitialData();
let pendingVerificationUser = null;
let lastDeletedSnapshot = null;
let lastDeletedRecord = null;
let ageChartInstance = null;
let visitChartInstance = null;
let isCloudSynced = false;
let currentRolePolicy = ROLE_POLICIES['Hospital Admin'];

// SHA-256 Password Hashing using Web Crypto API (used for offline localStorage fallback)
async function hashPassword(password) {
  if (window.crypto && window.crypto.subtle) {
    const encoder = new TextEncoder();
    const data = encoder.encode(password);
    const hashBuffer = await crypto.subtle.digest('SHA-256', data);
    return Array.from(new Uint8Array(hashBuffer)).map(b => b.toString(16).padStart(2, '0')).join('');
  }
  return btoa(unescape(encodeURIComponent(password)));
}

function saveData() {
  localStorage.setItem(STORAGE_KEYS.DATA, JSON.stringify(appData));
}

function getEmailConfig() {
  let saved = {};
  try {
    saved = JSON.parse(localStorage.getItem(STORAGE_KEYS.EMAIL_CFG)) || {};
  } catch (_) {
    saved = {};
  }
  return {
    publicKey: (saved.publicKey || '').trim() || DEFAULT_EMAILJS_CFG.publicKey,
    serviceId: (saved.serviceId || '').trim() || DEFAULT_EMAILJS_CFG.serviceId,
    templateId: (saved.templateId || '').trim() || DEFAULT_EMAILJS_CFG.templateId
  };
}

function getCachedInvDescriptions() {
  try {
    return JSON.parse(localStorage.getItem(STORAGE_KEYS.INV_DESC)) || {};
  } catch (_) {
    return {};
  }
}

function setCachedInvDescription(code, desc) {
  if (!code) return;
  const map = getCachedInvDescriptions();
  if (desc) {
    map[code] = desc;
  } else {
    delete map[code];
  }
  localStorage.setItem(STORAGE_KEYS.INV_DESC, JSON.stringify(map));
}

function nextUniqueCode(items, field, prefix, base) {
  const existing = new Set((items || []).map(item => item[field]).filter(Boolean));
  let num = base + (items ? items.length : 0);
  while (existing.has(`${prefix}${num}`)) {
    num++;
  }
  return `${prefix}${num}`;
}

/* ================= PASSWORD VISIBILITY & THEME UI ================= */
const EYE_OPEN_SVG = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>';
const EYE_OFF_SVG = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"/><line x1="1" y1="1" x2="23" y2="23"/></svg>';

function togglePasswordVisibility(inputId, btn) {
  const input = document.getElementById(inputId);
  if (!input) return;
  const showPlain = input.type === 'password';
  input.type = showPlain ? 'text' : 'password';
  if (btn) {
    btn.innerHTML = showPlain ? EYE_OFF_SVG : EYE_OPEN_SVG;
    btn.setAttribute('aria-label', showPlain ? 'Hide password' : 'Show password');
  }
}

function syncThemeToggleUI() {
  const isDark = document.body.classList.contains('dark-mode');
  const lightEl = document.querySelector('#theme-toggle .theme-icon-light');
  const darkEl = document.querySelector('#theme-toggle .theme-icon-dark');
  if (lightEl) lightEl.classList.toggle('hidden', isDark);
  if (darkEl) darkEl.classList.toggle('hidden', !isDark);
}

/* ================= SUPABASE ROW MAPPERS ================= */
function mapPatientFromDb(row) {
  const pkCol = Object.prototype.hasOwnProperty.call(row, 'patient_id') ? 'patient_id' : 'id';
  return {
    id: row.patient_id ?? row.id,
    _pkCol: pkCol,
    mrNumber: row.mr_number ?? row.mrNumber ?? '',
    name: row.full_name ?? row.name ?? '',
    cnic: row.cnic_or_phone ?? row.cnic ?? '',
    age: Number(row.age ?? 0),
    gender: row.gender ?? 'M',
    visitType: row.visit_type ?? row.visitType ?? 'Outpatient',
    stayDays: Number(row.length_of_stay_days ?? row.stayDays ?? 0),
    department: row.department ?? 'General Medicine',
    doctor: row.assigned_doctor ?? row.doctor ?? '',
    hospital: row.hospital_name ?? row.hospital ?? '',
    date: (row.visit_date ?? row.date ?? new Date().toISOString().split('T')[0]).toString().slice(0, 10),
    status: row.status ?? 'Active'
  };
}

function mapPatientToDb(p) {
  return {
    mr_number: p.mrNumber,
    full_name: p.name,
    cnic_or_phone: p.cnic,
    age: p.age,
    gender: p.gender,
    visit_type: p.visitType,
    length_of_stay_days: p.stayDays,
    department: p.department,
    assigned_doctor: p.doctor,
    hospital_name: p.hospital,
    visit_date: p.date,
    status: p.status
  };
}

function mapStaffFromDb(row) {
  const pkCol = Object.prototype.hasOwnProperty.call(row, 'staff_id') ? 'staff_id' : 'id';
  const dutyStatus = row.duty_status ?? row.dutyStatus;
  const onDuty = typeof row.onDuty === 'boolean'
    ? row.onDuty
    : (dutyStatus ? dutyStatus !== 'Off Duty' : true);
  return {
    id: row.staff_id ?? row.id,
    _pkCol: pkCol,
    staffId: row.staff_code ?? row.staffId ?? '',
    name: row.full_name ?? row.name ?? '',
    role: row.designation ?? row.role ?? '',
    specialization: row.specialization ?? '',
    hospital: row.hospital_name ?? row.hospital ?? '',
    phone: row.contact_number ?? row.phone ?? '',
    onDuty
  };
}

function mapStaffToDb(s) {
  return {
    staff_code: s.staffId,
    full_name: s.name,
    designation: s.role,
    specialization: s.specialization,
    hospital_name: s.hospital,
    contact_number: s.phone,
    duty_status: s.onDuty === false ? 'Off Duty' : 'On Duty'
  };
}

function mapLabFromDb(row) {
  const pkCol = Object.prototype.hasOwnProperty.call(row, 'lab_id') ? 'lab_id' : 'id';
  return {
    id: row.lab_id ?? row.id,
    _pkCol: pkCol,
    testId: row.test_code ?? row.testId ?? '',
    patient: row.patient_ref ?? row.patient ?? '',
    testName: row.test_name ?? row.testName ?? '',
    status: row.status ?? 'Pending Sample'
  };
}

function mapLabToDb(l) {
  return {
    test_code: l.testId,
    patient_ref: l.patient,
    test_name: l.testName,
    status: l.status
  };
}

function mapRxFromDb(row) {
  const pkCol = Object.prototype.hasOwnProperty.call(row, 'rx_id') ? 'rx_id' : 'id';
  return {
    id: row.rx_id ?? row.id,
    _pkCol: pkCol,
    rxId: row.rx_code ?? row.rxId ?? '',
    patient: row.patient_ref ?? row.patient ?? '',
    medication: row.medication_dosage ?? row.medication ?? '',
    status: row.status ?? 'Queued'
  };
}

function mapRxToDb(r) {
  return {
    rx_code: r.rxId,
    patient_ref: r.patient,
    medication_dosage: r.medication,
    status: r.status
  };
}

function mapInventoryFromDb(row) {
  const pkCol = Object.prototype.hasOwnProperty.call(row, 'item_id') ? 'item_id' : 'id';
  const code = row.item_code ?? row.code ?? '';
  const cachedDesc = getCachedInvDescriptions()[code] || '';
  return {
    id: row.item_id ?? row.id,
    _pkCol: pkCol,
    code,
    name: row.item_name ?? row.name ?? '',
    category: row.category ?? 'Medicine',
    description: row.description ?? cachedDesc,
    qty: Number(row.quantity_in_stock ?? row.qty ?? 0),
    reorderLevel: Number(row.reorder_threshold ?? row.reorderLevel ?? 20)
  };
}

function mapInventoryToDb(i, includeDescription = true) {
  const payload = {
    item_code: i.code,
    item_name: i.name,
    category: i.category,
    quantity_in_stock: i.qty,
    reorder_threshold: i.reorderLevel
  };
  if (includeDescription) {
    payload.description = i.description || '';
  }
  return payload;
}

function mapAnnouncementFromDb(row) {
  const pkCol = Object.prototype.hasOwnProperty.call(row, 'notice_id') ? 'notice_id' : 'id';
  const rawTs = row.created_at ?? row.timestamp;
  return {
    id: row.notice_id ?? row.id,
    _pkCol: pkCol,
    title: row.title ?? '',
    body: row.body ?? '',
    author: row.posted_by ?? row.author ?? 'Hospital Admin',
    timestamp: rawTs ? new Date(rawTs).toLocaleString() : new Date().toLocaleString()
  };
}

function mapAnnouncementToDb(a) {
  return {
    title: a.title,
    body: a.body,
    posted_by: a.author
  };
}

const COLLECTION_MAPPERS = {
  patients: { fromDb: mapPatientFromDb, toDb: mapPatientToDb },
  staff: { fromDb: mapStaffFromDb, toDb: mapStaffToDb },
  labOrders: { fromDb: mapLabFromDb, toDb: mapLabToDb },
  prescriptions: { fromDb: mapRxFromDb, toDb: mapRxToDb },
  inventory: { fromDb: mapInventoryFromDb, toDb: mapInventoryToDb },
  announcements: { fromDb: mapAnnouncementFromDb, toDb: mapAnnouncementToDb }
};

function buildSessionUser(sbUser, fallback = {}) {
  const meta = (sbUser && sbUser.user_metadata) || {};
  return {
    id: (sbUser && sbUser.id) || fallback.id || ('USR-' + Date.now()),
    name: meta.name || fallback.name || (sbUser && sbUser.email ? sbUser.email.split('@')[0] : 'Staff Member'),
    email: (sbUser && sbUser.email) || fallback.email || '',
    role: normalizeRole(meta.role || fallback.role || 'Hospital Admin'),
    hospital: meta.hospital || fallback.hospital || '',
    verified: true
  };
}

async function syncFromSupabase() {
  if (!sb) {
    isCloudSynced = false;
    return false;
  }

  try {
    const [patRes, staffRes, labRes, rxRes, invRes, annRes] = await Promise.all([
      sb.from('patients').select('*'),
      sb.from('staff_directory').select('*'),
      sb.from('lab_orders').select('*'),
      sb.from('prescriptions').select('*'),
      sb.from('inventory').select('*'),
      sb.from('announcements').select('*')
    ]);

    const firstErr = patRes.error || staffRes.error || labRes.error || rxRes.error || invRes.error || annRes.error;
    if (firstErr) {
      console.warn('Supabase sync error:', firstErr.message);
      isCloudSynced = false;
      return false;
    }

    const sortDesc = (arr) => arr.sort((a, b) => Number(b.id || 0) - Number(a.id || 0));

    appData = {
      patients: sortDesc((patRes.data || []).map(mapPatientFromDb)),
      staff: sortDesc((staffRes.data || []).map(mapStaffFromDb)),
      labOrders: sortDesc((labRes.data || []).map(mapLabFromDb)),
      prescriptions: sortDesc((rxRes.data || []).map(mapRxFromDb)),
      inventory: sortDesc((invRes.data || []).map(mapInventoryFromDb)),
      announcements: sortDesc((annRes.data || []).map(mapAnnouncementFromDb))
    };

    saveData();
    isCloudSynced = true;
    return true;
  } catch (err) {
    console.warn('Supabase unreachable — using localStorage cache:', err);
    isCloudSynced = false;
    return false;
  }
}

/* ================= AUTHENTICATION & EMAILJS 6-DIGIT OTP ================= */
function switchAuthTab(tab) {
  const loginForm = document.getElementById('login-form');
  const regForm = document.getElementById('register-form');
  const verifyForm = document.getElementById('verify-form');
  const tabLogin = document.getElementById('tab-login');
  const tabReg = document.getElementById('tab-register');

  verifyForm.classList.add('hidden');
  document.getElementById('login-error').classList.add('hidden');
  document.getElementById('register-error').classList.add('hidden');

  if (tab === 'login') {
    loginForm.classList.remove('hidden');
    regForm.classList.add('hidden');
    tabLogin.classList.add('active');
    tabReg.classList.remove('active');
  } else {
    loginForm.classList.add('hidden');
    regForm.classList.remove('hidden');
    tabLogin.classList.remove('active');
    tabReg.classList.add('active');
  }
}

async function handleRegister(event) {
  event.preventDefault();
  const name = document.getElementById('reg-name').value.trim();
  const role = normalizeRole(document.getElementById('reg-role').value);
  const hospital = document.getElementById('reg-hospital').value.trim();
  const email = document.getElementById('reg-email').value.trim().toLowerCase();
  const password = document.getElementById('reg-password').value;
  const confirmPassword = document.getElementById('reg-confirm-password').value;
  const errBox = document.getElementById('register-error');
  errBox.classList.add('hidden');

  if (password.length < 6) {
    errBox.textContent = 'Password must be at least 6 characters long.';
    errBox.classList.remove('hidden');
    return;
  }

  if (password !== confirmPassword) {
    errBox.textContent = 'Passwords do not match. Please enter the exact same password in both fields.';
    errBox.classList.remove('hidden');
    return;
  }

  // Generate 6-digit OTP and hold registration data in memory until verified
  const otpCode = Math.floor(100000 + Math.random() * 900000).toString();
  pendingVerificationUser = {
    name,
    role,
    hospital,
    email,
    password,
    otpCode
  };

  const emailCfg = getEmailConfig();
  const demoOtpBox = document.getElementById('demo-otp-box');
  document.getElementById('verify-instruction').textContent = `We sent a 6-digit verification code to ${email}.`;

  if (emailCfg.publicKey && emailCfg.serviceId && emailCfg.templateId && window.emailjs) {
    try {
      emailjs.init(emailCfg.publicKey);
      await emailjs.send(emailCfg.serviceId, emailCfg.templateId, {
        to_name: name,
        to_email: email,
        otp_code: otpCode,
        hospital_name: hospital
      });
      demoOtpBox.textContent = 'Verification email dispatched via EmailJS. Check your inbox.';
    } catch (e) {
      console.warn('EmailJS dispatch failed:', e);
      demoOtpBox.textContent = `EmailJS fallback — Your Verification Code: ${otpCode}`;
    }
  } else {
    demoOtpBox.textContent = `Demo Verification Code: ${otpCode}`;
  }

  document.getElementById('otp-input').value = '';
  document.getElementById('verify-error').classList.add('hidden');
  document.getElementById('register-form').classList.add('hidden');
  document.getElementById('verify-form').classList.remove('hidden');
}

async function handleVerifyOTP(event) {
  event.preventDefault();
  const entered = document.getElementById('otp-input').value.trim();
  const errBox = document.getElementById('verify-error');
  errBox.classList.add('hidden');

  if (!pendingVerificationUser || entered !== pendingVerificationUser.otpCode) {
    errBox.textContent = 'Invalid 6-digit code. Please check the code and try again.';
    errBox.classList.remove('hidden');
    return;
  }

  const { name, role, hospital, email, password } = pendingVerificationUser;

  if (sb) {
    try {
      const { data, error } = await sb.auth.signUp({
        email,
        password,
        options: {
          data: { name, role, hospital }
        }
      });

      if (error) {
        errBox.textContent = error.message || 'Unable to register account in Supabase.';
        errBox.classList.remove('hidden');
        return;
      }

      if (data && data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
        errBox.textContent = 'An account already exists for this email. Please Sign In.';
        errBox.classList.remove('hidden');
        return;
      }

      let activeUser = data && data.user;
      if (data && !data.session) {
        const signInRes = await sb.auth.signInWithPassword({ email, password });
        if (signInRes.error) {
          errBox.textContent = signInRes.error.message.includes('Email not confirmed')
            ? 'Account created, but Supabase Email Confirmation is enabled. Confirm via email link or disable "Confirm email" in Supabase Auth settings, then Sign In.'
            : signInRes.error.message;
          errBox.classList.remove('hidden');
          return;
        }
        activeUser = signInRes.data.user;
      }

      const sessionUser = buildSessionUser(activeUser, { name, role, hospital, email });
      localStorage.setItem(STORAGE_KEYS.SESSION, JSON.stringify(sessionUser));
      pendingVerificationUser = null;
      await initAuthenticatedApp();
      showStatusBanner('Account verified via EmailJS and registered in Supabase!', false);
      return;
    } catch (err) {
      console.warn('Supabase signUp unreachable, falling back to localStorage:', err);
    }
  }

  // Offline localStorage fallback
  const passwordHash = await hashPassword(password);
  const localUser = {
    id: 'USR-' + Date.now(),
    name,
    role,
    hospital,
    email,
    passwordHash,
    verified: true
  };
  let users = JSON.parse(localStorage.getItem(STORAGE_KEYS.USERS)) || [];
  users = users.filter(u => u.email !== email);
  users.push(localUser);
  localStorage.setItem(STORAGE_KEYS.USERS, JSON.stringify(users));
  localStorage.setItem(STORAGE_KEYS.SESSION, JSON.stringify(localUser));

  pendingVerificationUser = null;
  await initAuthenticatedApp();
  showStatusBanner('Account verified and saved locally (offline mode).', false);
}

function cancelVerification() {
  pendingVerificationUser = null;
  switchAuthTab('register');
}

async function handleLogin(event) {
  event.preventDefault();
  const email = document.getElementById('login-email').value.trim().toLowerCase();
  const password = document.getElementById('login-password').value;
  const errBox = document.getElementById('login-error');
  errBox.classList.add('hidden');

  if (sb) {
    try {
      const { data, error } = await sb.auth.signInWithPassword({ email, password });
      if (error) {
        errBox.textContent = error.message || 'Incorrect email or password.';
        errBox.classList.remove('hidden');
        return;
      }

      const sessionUser = buildSessionUser(data.user, { email });
      localStorage.setItem(STORAGE_KEYS.SESSION, JSON.stringify(sessionUser));
      await initAuthenticatedApp();
      showStatusBanner(`Signed in as ${sessionUser.name} (${sessionUser.role})`, false);
      return;
    } catch (err) {
      console.warn('Supabase login unreachable, falling back to localStorage:', err);
    }
  }

  // Offline localStorage fallback
  const users = JSON.parse(localStorage.getItem(STORAGE_KEYS.USERS)) || [];
  const passwordHash = await hashPassword(password);
  const matched = users.find(u => u.email === email && u.passwordHash === passwordHash);

  if (!matched) {
    errBox.textContent = 'Incorrect email or password. If you have not created an account yet, click "Create Account".';
    errBox.classList.remove('hidden');
    return;
  }

  if (!matched.verified) {
    errBox.textContent = 'Your account is pending OTP verification. Please register again to verify.';
    errBox.classList.remove('hidden');
    return;
  }

  matched.role = normalizeRole(matched.role);
  localStorage.setItem(STORAGE_KEYS.SESSION, JSON.stringify(matched));
  await initAuthenticatedApp();
  showStatusBanner(`Signed in as ${matched.name} (${matched.role})`, false);
}

async function handleLogout() {
  if (sb) {
    try {
      await sb.auth.signOut();
    } catch (err) {
      console.warn('Supabase signOut error:', err);
    }
  }
  localStorage.removeItem(STORAGE_KEYS.SESSION);
  document.getElementById('app-shell').classList.add('hidden');
  document.getElementById('status-bar').classList.add('hidden');
  document.getElementById('auth-screen').classList.remove('hidden');
}

/* ================= ROLE-BASED ACCESS CONTROL APPLICATION ================= */
function toggleElementVisibility(el, isVisible) {
  if (!el) return;
  el.classList.toggle('hidden', !isVisible);
}

function applyRoleConstraints(user) {
  const role = normalizeRole(user.role);
  const policy = getRolePolicy(role);
  currentRolePolicy = policy;
  const perms = policy.permissions;

  // Dashboard Role Workspace Banner
  const banner = document.getElementById('role-workspace-banner');
  if (banner) {
    document.getElementById('role-banner-badge').textContent = policy.banner.badge;
    document.getElementById('role-banner-title').textContent = policy.banner.title;
    document.getElementById('role-banner-desc').textContent = policy.banner.desc;
    document.getElementById('role-banner-scope').textContent = policy.banner.scope;
    banner.classList.remove('hidden');
  }

  // Filter Sidebar Navigation Links
  document.querySelectorAll('.nav-item[data-view]').forEach(btn => {
    const view = btn.getAttribute('data-view');
    const allowed = policy.views.includes(view);
    btn.classList.toggle('hidden', !allowed);
  });

  // Ensure user isn't stuck on a restricted view
  const activeSec = document.querySelector('.view-section:not(.hidden)');
  const activeView = activeSec ? activeSec.id.replace('view-', '') : 'dashboard';
  if (!policy.views.includes(activeView)) {
    navigateTo('dashboard');
  }

  // Toggle Action Buttons & Cards
  toggleElementVisibility(document.getElementById('btn-dash-register-patient'), policy.views.includes('patients') && perms.addPatient);
  toggleElementVisibility(document.getElementById('btn-open-patient-modal'), perms.addPatient);
  toggleElementVisibility(document.getElementById('btn-open-staff-modal'), perms.addStaff);
  toggleElementVisibility(document.getElementById('btn-open-lab-modal'), perms.addLab);
  toggleElementVisibility(document.getElementById('btn-open-rx-modal'), perms.addRx);
  toggleElementVisibility(document.getElementById('btn-open-inv-modal'), perms.addInventory);
  toggleElementVisibility(document.getElementById('btn-open-announcement-modal'), perms.postAnnouncement);
  toggleElementVisibility(document.getElementById('emailjs-settings-card'), perms.manageEmailSettings);

  // Prioritize Pharmacy panel for Pharmacist role
  const clinicalGrid = document.getElementById('clinical-grid');
  if (clinicalGrid) {
    clinicalGrid.classList.toggle('prioritize-pharmacy', perms.prioritizeClinical === 'pharmacy');
  }
}

/* ================= APP INITIALIZATION & NAVIGATION ================= */
async function initAuthenticatedApp() {
  const session = JSON.parse(localStorage.getItem(STORAGE_KEYS.SESSION));
  if (!session) return;

  session.role = normalizeRole(session.role);

  document.getElementById('auth-screen').classList.add('hidden');
  document.getElementById('app-shell').classList.remove('hidden');
  document.getElementById('status-bar').classList.remove('hidden');

  // Populate Header & Settings Profile
  document.getElementById('user-display-name').textContent = session.name;
  document.getElementById('user-display-role').textContent = session.role;
  document.getElementById('user-avatar').textContent = session.name.charAt(0).toUpperCase();

  document.getElementById('set-name').textContent = session.name;
  document.getElementById('set-email').textContent = session.email;
  document.getElementById('set-role').textContent = session.role;
  document.getElementById('set-hospital').textContent = session.hospital;

  // Pre-fill hospital inputs with user's assigned hospital
  document.getElementById('p-hospital').value = session.hospital;
  document.getElementById('s-hospital').value = session.hospital;

  const emailCfg = getEmailConfig();
  document.getElementById('ejs-public-key').value = emailCfg.publicKey || '';
  document.getElementById('ejs-service-id').value = emailCfg.serviceId || '';
  document.getElementById('ejs-template-id').value = emailCfg.templateId || '';

  applyRoleConstraints(session);

  const synced = await syncFromSupabase();
  renderAll();
  showStatusBanner(
    synced
      ? 'Synced with Supabase Cloud Database.'
      : 'Offline mode active — showing locally cached records.',
    false
  );
}

function navigateTo(viewId) {
  if (currentRolePolicy && !currentRolePolicy.views.includes(viewId)) {
    viewId = 'dashboard';
  }
  document.querySelectorAll('.view-section').forEach(sec => sec.classList.add('hidden'));
  const target = document.getElementById(`view-${viewId}`);
  if (target) target.classList.remove('hidden');

  document.querySelectorAll('.nav-item').forEach(btn => btn.classList.remove('active'));
  const activeNav = document.querySelector(`.nav-item[data-view="${viewId}"]`);
  if (activeNav) activeNav.classList.add('active');

  const titles = {
    dashboard: 'Hospital Management Dashboard',
    patients: 'Patient Registration & OPD Queue',
    staff: 'Hospital Staff & Doctors Directory',
    clinical: 'Laboratory & Pharmacy Management',
    inventory: 'Central Medical Inventory',
    announcements: 'Hospital Notice Board',
    reports: 'Reports & Data Export',
    settings: 'System & Account Settings'
  };
  document.getElementById('page-title').textContent = titles[viewId] || 'SEHAT ERP';
  document.querySelector('.sidebar').classList.remove('open');
}

function toggleSidebar() {
  document.querySelector('.sidebar').classList.toggle('open');
}

function toggleDarkMode() {
  document.body.classList.toggle('dark-mode');
  const isDark = document.body.classList.contains('dark-mode');
  localStorage.setItem(STORAGE_KEYS.THEME, isDark ? 'dark' : 'light');
  syncThemeToggleUI();
  refreshDashboard();
}

/* ================= MODALS, PRESETS & STATUS FEEDBACK ================= */
function openModal(id) {
  document.getElementById(id).classList.remove('hidden');
}

function closeModal(id) {
  document.getElementById(id).classList.add('hidden');
}

function openHCIModal() {
  openModal('hci-modal');
}

function applyLabPreset(testName) {
  const input = document.getElementById('l-test');
  const select = document.getElementById('l-test-preset');
  if (input && testName) {
    input.value = testName;
  }
  if (select && testName) {
    select.value = testName;
  }
  document.querySelectorAll('#lab-preset-chips .preset-chip').forEach(chip => {
    const matches = testName && chip.getAttribute('onclick')?.includes(testName);
    chip.classList.toggle('active', Boolean(matches));
  });
}

function toggleStayInput() {
  const visitType = document.getElementById('p-visit-type').value;
  const stayInput = document.getElementById('p-stay');
  if (visitType === 'Inpatient') {
    stayInput.disabled = false;
    if (Number(stayInput.value) === 0) stayInput.value = 1;
  } else {
    stayInput.value = 0;
    stayInput.disabled = true;
  }
}

function showStatusBanner(message, allowUndo = false) {
  const bar = document.getElementById('status-bar');
  const msgEl = document.getElementById('status-message');
  const timeEl = document.getElementById('status-timestamp');
  const undoBtn = document.getElementById('undo-btn');

  msgEl.textContent = message;
  const now = new Date();
  const modeLabel = isCloudSynced ? 'Supabase Cloud' : 'Local Cache';
  timeEl.textContent = `${modeLabel} • Refreshed at ${now.toLocaleDateString()} ${now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`;

  if (allowUndo && (lastDeletedSnapshot || lastDeletedRecord)) {
    undoBtn.classList.remove('hidden');
  } else {
    undoBtn.classList.add('hidden');
  }
  bar.classList.remove('hidden');
}

async function undoLastAction() {
  if (!lastDeletedSnapshot && !lastDeletedRecord) return;

  if (sb && lastDeletedRecord) {
    const { collection, table, item } = lastDeletedRecord;
    const mapper = COLLECTION_MAPPERS[collection];
    try {
      let { data, error } = await sb
        .from(table)
        .insert(mapper.toDb(item))
        .select()
        .single();

      if (error && collection === 'inventory' && error.message && error.message.toLowerCase().includes('description')) {
        const retry = await sb
          .from(table)
          .insert(mapInventoryToDb(item, false))
          .select()
          .single();
        data = retry.data;
        error = retry.error;
      }

      if (error) {
        showStatusBanner(`Undo failed: ${error.message}`, false);
        return;
      }
      appData[collection].unshift(mapper.fromDb(data));
      lastDeletedRecord = null;
      lastDeletedSnapshot = null;
      saveData();
      renderAll();
      showStatusBanner('Previous record restored to Supabase via Undo.', false);
      return;
    } catch (err) {
      console.warn('Supabase Undo fallback to local:', err);
    }
  }

  if (lastDeletedSnapshot) {
    appData = JSON.parse(lastDeletedSnapshot);
    lastDeletedSnapshot = null;
    lastDeletedRecord = null;
    saveData();
    renderAll();
    showStatusBanner('Previous record restored via Undo.', false);
  }
}

/* ================= CRUD OPERATIONS (SUPABASE CLOUD + LOCAL FALLBACK) ================= */
async function savePatient(event) {
  event.preventDefault();
  if (!currentRolePolicy.permissions.addPatient) return;
  const form = event.target;
  const mrNumber = nextUniqueCode(appData.patients, 'mrNumber', 'MR-', 1001);
  const draft = {
    mrNumber,
    name: document.getElementById('p-name').value.trim(),
    cnic: document.getElementById('p-cnic').value.trim(),
    age: Number(document.getElementById('p-age').value),
    gender: document.getElementById('p-gender').value,
    visitType: document.getElementById('p-visit-type').value,
    stayDays: Number(document.getElementById('p-stay').value) || 0,
    department: document.getElementById('p-dept').value,
    doctor: document.getElementById('p-doctor').value.trim(),
    hospital: document.getElementById('p-hospital').value.trim(),
    date: new Date().toISOString().split('T')[0],
    status: 'Active'
  };

  let newPatient = null;
  if (sb) {
    try {
      const { data, error } = await sb
        .from('patients')
        .insert(mapPatientToDb(draft))
        .select()
        .single();
      if (error) {
        showStatusBanner(`Supabase error saving patient: ${error.message}`, false);
        return;
      }
      newPatient = mapPatientFromDb(data);
      isCloudSynced = true;
    } catch (err) {
      console.warn('Supabase savePatient offline fallback:', err);
    }
  }

  if (!newPatient) {
    newPatient = { id: Date.now(), ...draft };
  }

  appData.patients.unshift(newPatient);
  saveData();
  form.reset();
  const session = JSON.parse(localStorage.getItem(STORAGE_KEYS.SESSION));
  if (session && session.hospital) document.getElementById('p-hospital').value = session.hospital;
  toggleStayInput();
  closeModal('patient-modal');
  renderAll();
  showStatusBanner(`Registered patient ${newPatient.name} (${newPatient.mrNumber}).`, false);
}

async function togglePatientStatus(id) {
  if (!currentRolePolicy.permissions.editPatient) return;
  const p = appData.patients.find(item => item.id === id);
  if (!p) return;
  const nextStatus = p.status === 'Active' ? 'Discharged' : 'Active';

  if (sb) {
    try {
      const pkCol = p._pkCol || 'patient_id';
      const { data, error } = await sb
        .from('patients')
        .update({ status: nextStatus })
        .eq(pkCol, id)
        .select()
        .single();
      if (error) {
        showStatusBanner(`Supabase error updating patient: ${error.message}`, false);
        return;
      }
      Object.assign(p, mapPatientFromDb(data));
      isCloudSynced = true;
    } catch (err) {
      console.warn('Supabase togglePatientStatus offline fallback:', err);
      p.status = nextStatus;
    }
  } else {
    p.status = nextStatus;
  }

  saveData();
  renderAll();
  showStatusBanner(`Updated ${p.mrNumber} status to ${p.status}.`, false);
}

async function deleteRecord(collection, id, label) {
  const perms = currentRolePolicy.permissions;
  const deletePermMap = {
    patients: perms.deletePatient,
    staff: perms.deleteStaff,
    labOrders: perms.deleteLab,
    prescriptions: perms.deleteRx,
    inventory: perms.deleteInventory,
    announcements: perms.deleteAnnouncement
  };
  if (!deletePermMap[collection]) {
    showStatusBanner('Your assigned role does not have permission to delete this record.', false);
    return;
  }

  const snapshotBefore = JSON.stringify(appData);
  const removedItem = appData[collection].find(item => item.id === id);
  const meta = COLLECTION_TABLES[collection];

  if (sb && meta) {
    try {
      const pkCol = (removedItem && removedItem._pkCol) || meta.pk;
      const { error } = await sb
        .from(meta.table)
        .delete()
        .eq(pkCol, id);
      if (error) {
        showStatusBanner(`Supabase error removing ${label}: ${error.message}`, false);
        return;
      }
      isCloudSynced = true;
    } catch (err) {
      console.warn('Supabase deleteRecord offline fallback:', err);
    }
  }

  lastDeletedSnapshot = snapshotBefore;
  lastDeletedRecord = removedItem && meta ? { collection, table: meta.table, item: removedItem } : null;
  appData[collection] = appData[collection].filter(item => item.id !== id);
  saveData();
  renderAll();
  showStatusBanner(`Removed ${label}. Click Undo to restore.`, true);
}

async function saveStaff(event) {
  event.preventDefault();
  if (!currentRolePolicy.permissions.addStaff) return;
  const form = event.target;
  const staffId = nextUniqueCode(appData.staff, 'staffId', 'STF-', 101);
  const draft = {
    staffId,
    name: document.getElementById('s-name').value.trim(),
    role: document.getElementById('s-role').value,
    specialization: document.getElementById('s-spec').value,
    hospital: document.getElementById('s-hospital').value.trim(),
    phone: document.getElementById('s-phone').value.trim(),
    onDuty: true
  };

  let staffMember = null;
  if (sb) {
    try {
      const { data, error } = await sb
        .from('staff_directory')
        .insert(mapStaffToDb(draft))
        .select()
        .single();
      if (error) {
        showStatusBanner(`Supabase error adding staff: ${error.message}`, false);
        return;
      }
      staffMember = mapStaffFromDb(data);
      isCloudSynced = true;
    } catch (err) {
      console.warn('Supabase saveStaff offline fallback:', err);
    }
  }

  if (!staffMember) {
    staffMember = { id: Date.now(), ...draft };
  }

  appData.staff.unshift(staffMember);
  saveData();
  form.reset();
  const session = JSON.parse(localStorage.getItem(STORAGE_KEYS.SESSION));
  if (session && session.hospital) document.getElementById('s-hospital').value = session.hospital;
  closeModal('staff-modal');
  renderAll();
  showStatusBanner(`Added ${staffMember.name} (${staffMember.role}) to directory.`, false);
}

async function saveLabOrder(event) {
  event.preventDefault();
  if (!currentRolePolicy.permissions.addLab) return;
  const form = event.target;
  const testId = nextUniqueCode(appData.labOrders, 'testId', 'LAB-', 501);
  const draft = {
    testId,
    patient: document.getElementById('l-patient').value.trim(),
    testName: document.getElementById('l-test').value.trim(),
    status: 'Pending Sample'
  };

  let order = null;
  if (sb) {
    try {
      const { data, error } = await sb
        .from('lab_orders')
        .insert(mapLabToDb(draft))
        .select()
        .single();
      if (error) {
        showStatusBanner(`Supabase error creating lab order: ${error.message}`, false);
        return;
      }
      order = mapLabFromDb(data);
      isCloudSynced = true;
    } catch (err) {
      console.warn('Supabase saveLabOrder offline fallback:', err);
    }
  }

  if (!order) {
    order = { id: Date.now(), ...draft };
  }

  appData.labOrders.unshift(order);
  saveData();
  form.reset();
  document.querySelectorAll('#lab-preset-chips .preset-chip').forEach(c => c.classList.remove('active'));
  closeModal('lab-modal');
  renderAll();
  showStatusBanner(`Lab order ${order.testId} created.`, false);
}

async function advanceLabStatus(id) {
  if (!currentRolePolicy.permissions.editLab) return;
  const item = appData.labOrders.find(x => x.id === id);
  if (!item) return;
  const nextStatus = item.status === 'Pending Sample' ? 'Result Ready' : 'Pending Sample';

  if (sb) {
    try {
      const pkCol = item._pkCol || 'lab_id';
      const { data, error } = await sb
        .from('lab_orders')
        .update({ status: nextStatus })
        .eq(pkCol, id)
        .select()
        .single();
      if (error) {
        showStatusBanner(`Supabase error updating lab order: ${error.message}`, false);
        return;
      }
      Object.assign(item, mapLabFromDb(data));
      isCloudSynced = true;
    } catch (err) {
      console.warn('Supabase advanceLabStatus offline fallback:', err);
      item.status = nextStatus;
    }
  } else {
    item.status = nextStatus;
  }

  saveData();
  renderAll();
  showStatusBanner(`Lab test ${item.testId} marked as ${item.status}.`, false);
}

async function savePrescription(event) {
  event.preventDefault();
  if (!currentRolePolicy.permissions.addRx) return;
  const form = event.target;
  const rxId = nextUniqueCode(appData.prescriptions, 'rxId', 'RX-', 301);
  const draft = {
    rxId,
    patient: document.getElementById('rx-patient').value.trim(),
    medication: document.getElementById('rx-med').value.trim(),
    status: 'Queued'
  };

  let rx = null;
  if (sb) {
    try {
      const { data, error } = await sb
        .from('prescriptions')
        .insert(mapRxToDb(draft))
        .select()
        .single();
      if (error) {
        showStatusBanner(`Supabase error issuing prescription: ${error.message}`, false);
        return;
      }
      rx = mapRxFromDb(data);
      isCloudSynced = true;
    } catch (err) {
      console.warn('Supabase savePrescription offline fallback:', err);
    }
  }

  if (!rx) {
    rx = { id: Date.now(), ...draft };
  }

  appData.prescriptions.unshift(rx);
  saveData();
  form.reset();
  closeModal('rx-modal');
  renderAll();
  showStatusBanner(`Prescription ${rx.rxId} queued for pharmacy.`, false);
}

async function dispensePrescription(id) {
  if (!currentRolePolicy.permissions.editRx) return;
  const item = appData.prescriptions.find(x => x.id === id);
  if (!item) return;
  const nextStatus = item.status === 'Queued' ? 'Dispensed' : 'Queued';

  if (sb) {
    try {
      const pkCol = item._pkCol || 'rx_id';
      const { data, error } = await sb
        .from('prescriptions')
        .update({ status: nextStatus })
        .eq(pkCol, id)
        .select()
        .single();
      if (error) {
        showStatusBanner(`Supabase error updating prescription: ${error.message}`, false);
        return;
      }
      Object.assign(item, mapRxFromDb(data));
      isCloudSynced = true;
    } catch (err) {
      console.warn('Supabase dispensePrescription offline fallback:', err);
      item.status = nextStatus;
    }
  } else {
    item.status = nextStatus;
  }

  saveData();
  renderAll();
  showStatusBanner(`Prescription ${item.rxId} updated to ${item.status}.`, false);
}

async function saveInventory(event) {
  event.preventDefault();
  if (!currentRolePolicy.permissions.addInventory) return;
  const form = event.target;
  const code = nextUniqueCode(appData.inventory, 'code', 'INV-', 201);
  const draft = {
    code,
    name: document.getElementById('i-name').value.trim(),
    category: document.getElementById('i-cat').value,
    description: document.getElementById('i-description').value.trim(),
    qty: Number(document.getElementById('i-qty').value),
    reorderLevel: Number(document.getElementById('i-reorder').value)
  };

  setCachedInvDescription(code, draft.description);

  let item = null;
  if (sb) {
    try {
      let { data, error } = await sb
        .from('inventory')
        .insert(mapInventoryToDb(draft, true))
        .select()
        .single();

      if (error && error.message && error.message.toLowerCase().includes('description')) {
        const retry = await sb
          .from('inventory')
          .insert(mapInventoryToDb(draft, false))
          .select()
          .single();
        data = retry.data;
        error = retry.error;
      }

      if (error) {
        showStatusBanner(`Supabase error adding inventory: ${error.message}`, false);
        return;
      }
      item = mapInventoryFromDb(data);
      if (!item.description) item.description = draft.description;
      isCloudSynced = true;
    } catch (err) {
      console.warn('Supabase saveInventory offline fallback:', err);
    }
  }

  if (!item) {
    item = { id: Date.now(), ...draft };
  }

  appData.inventory.unshift(item);
  saveData();
  form.reset();
  closeModal('inv-modal');
  renderAll();
  showStatusBanner(`Added ${item.name} to inventory.`, false);
}

async function adjustStock(id, delta) {
  const perms = currentRolePolicy.permissions;
  if (delta > 0 && !perms.restockInventory) return;
  if (delta < 0 && !perms.dispenseInventory) return;

  const item = appData.inventory.find(x => x.id === id);
  if (!item) return;
  const nextQty = Math.max(0, item.qty + delta);

  if (sb) {
    try {
      const pkCol = item._pkCol || 'item_id';
      const { data, error } = await sb
        .from('inventory')
        .update({ quantity_in_stock: nextQty })
        .eq(pkCol, id)
        .select()
        .single();
      if (error) {
        showStatusBanner(`Supabase error updating stock: ${error.message}`, false);
        return;
      }
      Object.assign(item, mapInventoryFromDb(data));
      isCloudSynced = true;
    } catch (err) {
      console.warn('Supabase adjustStock offline fallback:', err);
      item.qty = nextQty;
    }
  } else {
    item.qty = nextQty;
  }

  saveData();
  renderAll();
  showStatusBanner(`Updated ${item.name} stock to ${item.qty}.`, false);
}

async function saveAnnouncement(event) {
  event.preventDefault();
  if (!currentRolePolicy.permissions.postAnnouncement) return;
  const form = event.target;
  const session = JSON.parse(localStorage.getItem(STORAGE_KEYS.SESSION));
  const draft = {
    title: document.getElementById('a-title').value.trim(),
    body: document.getElementById('a-body').value.trim(),
    author: session ? `${session.name} (${session.role})` : 'Hospital Admin'
  };

  let notice = null;
  if (sb) {
    try {
      const { data, error } = await sb
        .from('announcements')
        .insert(mapAnnouncementToDb(draft))
        .select()
        .single();
      if (error) {
        showStatusBanner(`Supabase error posting announcement: ${error.message}`, false);
        return;
      }
      notice = mapAnnouncementFromDb(data);
      isCloudSynced = true;
    } catch (err) {
      console.warn('Supabase saveAnnouncement offline fallback:', err);
    }
  }

  if (!notice) {
    notice = {
      id: Date.now(),
      ...draft,
      timestamp: new Date().toLocaleString()
    };
  }

  appData.announcements.unshift(notice);
  saveData();
  form.reset();
  closeModal('announcement-modal');
  renderAll();
  showStatusBanner('Announcement published to hospital notice board.', false);
}

/* ================= RENDERING TABLES, FILTERS & CHARTS ================= */
function renderAll() {
  populateDynamicDropdowns();
  renderPatientsTable();
  renderStaffTable();
  renderClinicalTables();
  renderInventoryTable();
  renderAnnouncements();
  updateReportCounters();
  refreshDashboard();
}

function populateDynamicDropdowns() {
  const hospSelect = document.getElementById('filter-hospital');
  const docSelect = document.getElementById('filter-doctor');
  const docDatalist = document.getElementById('doctors-datalist');
  const patDatalist = document.getElementById('patients-datalist');

  const hospitals = [...new Set([
    ...appData.staff.map(s => s.hospital),
    ...appData.patients.map(p => p.hospital)
  ].filter(Boolean))];

  const doctors = appData.staff.filter(s => s.role === 'Doctor').map(d => d.name);

  hospSelect.innerHTML = '<option value="All">All Facilities</option>' +
    hospitals.map(h => `<option value="${h}">${h}</option>`).join('');

  docSelect.innerHTML = '<option value="All">All Doctors</option>' +
    doctors.map(d => `<option value="${d}">${d}</option>`).join('');

  docDatalist.innerHTML = doctors.map(d => `<option value="${d}">`).join('');
  patDatalist.innerHTML = appData.patients.map(p => `<option value="${p.mrNumber} - ${p.name}">`).join('');
}

function refreshDashboard() {
  const fHosp = document.getElementById('filter-hospital').value;
  const fDoc = document.getElementById('filter-doctor').value;
  const fSpec = document.getElementById('filter-spec').value;
  const fDate = document.getElementById('filter-date').value;

  const filteredDoctors = appData.staff.filter(s =>
    s.role === 'Doctor' &&
    (fHosp === 'All' || s.hospital === fHosp) &&
    (fSpec === 'All' || s.specialization === fSpec)
  );

  const filteredPatients = appData.patients.filter(p =>
    (fHosp === 'All' || p.hospital === fHosp) &&
    (fDoc === 'All' || p.doctor === fDoc) &&
    (fSpec === 'All' || p.department === fSpec) &&
    (!fDate || p.date === fDate)
  );

  document.getElementById('kpi-doctors').textContent = filteredDoctors.length;
  const femaleCount = filteredPatients.filter(p => p.gender === 'F').length;
  const maleCount = filteredPatients.filter(p => p.gender === 'M').length;
  document.getElementById('kpi-patients-f').textContent = femaleCount;
  document.getElementById('kpi-patients-m').textContent = maleCount;

  const inpatients = filteredPatients.filter(p => p.visitType === 'Inpatient');
  const avgStay = inpatients.length
    ? Math.round(inpatients.reduce((acc, p) => acc + p.stayDays, 0) / inpatients.length)
    : 0;
  document.getElementById('kpi-stay').textContent = `${avgStay} days`;
  document.getElementById('kpi-admitted').textContent = String(inpatients.filter(p => p.status === 'Active').length).padStart(2, '0');

  const apptList = document.getElementById('dashboard-appointments-list');
  if (filteredPatients.length === 0) {
    apptList.innerHTML = `
      <div class="empty-state">
        <p>No appointments scheduled yet.</p>
        <span>Use <strong>Patients &amp; OPD</strong> to register incoming patients.</span>
      </div>`;
  } else {
    apptList.innerHTML = filteredPatients.slice(0, 5).map(p => `
      <div style="display:flex; justify-content:space-between; align-items:center; padding:10px 0; border-bottom:1px solid var(--border-color);">
        <div>
          <strong>${p.name}</strong> <span style="color:var(--text-secondary); font-size:0.8rem;">(${p.mrNumber})</span>
          <div style="font-size:0.78rem; color:var(--text-secondary);">${p.department} &bull; ${p.doctor}</div>
        </div>
        <span class="status-pill ${p.status === 'Active' ? 'status-info' : 'status-ok'}">${p.visitType}</span>
      </div>
    `).join('');
  }

  const specContainer = document.getElementById('specialization-bars');
  const specs = ['General Medicine', 'Cardiology', 'Pediatrics', 'Orthopedics', 'Gynecology', 'Emergency'];
  if (filteredPatients.length === 0) {
    specContainer.innerHTML = `
      <div class="empty-state">
        <p>No specialization data recorded.</p>
        <span>Add doctors and patients to generate live department distribution.</span>
      </div>`;
  } else {
    const maxCount = Math.max(1, ...specs.map(sp => filteredPatients.filter(p => p.department === sp).length));
    specContainer.innerHTML = specs.map(sp => {
      const inC = filteredPatients.filter(p => p.department === sp && p.visitType === 'Inpatient').length;
      const outC = filteredPatients.filter(p => p.department === sp && p.visitType === 'Outpatient').length;
      const inPct = (inC / maxCount) * 100;
      const outPct = (outC / maxCount) * 100;
      return `
        <div class="spec-bar-item">
          <div class="spec-bar-header">
            <span>${sp}</span>
            <span>${inC + outC} patients</span>
          </div>
          <div class="spec-bar-track">
            <div class="spec-fill-in" style="width:${inPct}%"></div>
            <div class="spec-fill-out" style="width:${outPct}%"></div>
          </div>
        </div>`;
    }).join('');
  }

  renderCharts(filteredPatients);
}

function renderCharts(patients) {
  const donutEmpty = document.getElementById('donut-empty-msg');
  const lineEmpty = document.getElementById('line-empty-msg');

  if (patients.length === 0) {
    donutEmpty.classList.remove('hidden');
    lineEmpty.classList.remove('hidden');
    return;
  }

  donutEmpty.classList.add('hidden');
  lineEmpty.classList.add('hidden');

  const ageBuckets = [
    patients.filter(p => p.age <= 10).length,
    patients.filter(p => p.age > 10 && p.age <= 30).length,
    patients.filter(p => p.age > 30 && p.age <= 40).length,
    patients.filter(p => p.age > 40 && p.age <= 50).length,
    patients.filter(p => p.age > 50).length
  ];

  const donutCtx = document.getElementById('ageDonutChart').getContext('2d');
  if (ageChartInstance) ageChartInstance.destroy();
  ageChartInstance = new Chart(donutCtx, {
    type: 'doughnut',
    data: {
      labels: ['0-10', '10-30', '30-40', '40-50', '50+'],
      datasets: [{
        data: ageBuckets,
        backgroundColor: ['#8B7CF6', '#38BDF8', '#2DD4BF', '#F97316', '#FACC15'],
        borderWidth: 0
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      cutout: '60%',
      plugins: { legend: { position: 'right' } }
    }
  });

  const dates = [...new Set(patients.map(p => p.date))].sort();
  const inSeries = dates.map(d => patients.filter(p => p.date === d && p.visitType === 'Inpatient').length);
  const outSeries = dates.map(d => patients.filter(p => p.date === d && p.visitType === 'Outpatient').length);

  const lineCtx = document.getElementById('visitLineChart').getContext('2d');
  if (visitChartInstance) visitChartInstance.destroy();
  visitChartInstance = new Chart(lineCtx, {
    type: 'line',
    data: {
      labels: dates,
      datasets: [
        {
          label: 'Inpatient',
          data: inSeries,
          borderColor: '#0044CC',
          backgroundColor: '#0044CC',
          tension: 0.4,
          fill: false
        },
        {
          label: 'Outpatient',
          data: outSeries,
          borderColor: '#8B7CF6',
          backgroundColor: '#8B7CF6',
          tension: 0.4,
          fill: false
        }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { display: false } },
      scales: { y: { beginAtZero: true, ticks: { precision: 0 } } }
    }
  });
}

function renderPatientsTable() {
  const tbody = document.getElementById('patients-table-body');
  const perms = currentRolePolicy.permissions;
  if (appData.patients.length === 0) {
    tbody.innerHTML = '<tr><td colspan="9" style="text-align:center; padding:24px; color:var(--text-secondary);">No patient records yet.</td></tr>';
    return;
  }
  tbody.innerHTML = appData.patients.map(p => {
    const actions = [];
    if (perms.editPatient) actions.push(`<button class="btn btn-secondary btn-sm" onclick="togglePatientStatus(${p.id})">Toggle Status</button>`);
    if (perms.deletePatient) actions.push(`<button class="btn-danger-outline" onclick="deleteRecord('patients', ${p.id}, '${p.mrNumber}')">Delete</button>`);
    const actionsHtml = actions.length ? actions.join(' ') : '<span style="color:var(--text-muted); font-size:0.78rem;">Read-Only</span>';

    return `
      <tr>
        <td><strong>${p.mrNumber}</strong></td>
        <td>${p.name}</td>
        <td>${p.age}y / ${p.gender}</td>
        <td>${p.visitType}</td>
        <td>${p.department}</td>
        <td>${p.doctor}</td>
        <td>${p.stayDays}</td>
        <td><span class="status-pill ${p.status === 'Active' ? 'status-info' : 'status-ok'}">${p.status}</span></td>
        <td>${actionsHtml}</td>
      </tr>
    `;
  }).join('');
}

function renderStaffTable() {
  const tbody = document.getElementById('staff-table-body');
  const perms = currentRolePolicy.permissions;
  if (appData.staff.length === 0) {
    tbody.innerHTML = '<tr><td colspan="8" style="text-align:center; padding:24px; color:var(--text-secondary);">No staff members added yet.</td></tr>';
    return;
  }
  tbody.innerHTML = appData.staff.map(s => {
    const actionHtml = perms.deleteStaff
      ? `<button class="btn-danger-outline" onclick="deleteRecord('staff', ${s.id}, '${s.name}')">Remove</button>`
      : '<span style="color:var(--text-muted); font-size:0.78rem;">Read-Only</span>';

    return `
      <tr>
        <td><strong>${s.staffId}</strong></td>
        <td>${s.name}</td>
        <td>${s.role}</td>
        <td>${s.specialization}</td>
        <td>${s.hospital}</td>
        <td>${s.phone}</td>
        <td><span class="status-pill ${s.onDuty === false ? 'status-warn' : 'status-ok'}">${s.onDuty === false ? 'Off Duty' : 'On Duty'}</span></td>
        <td>${actionHtml}</td>
      </tr>
    `;
  }).join('');
}

function renderClinicalTables() {
  const perms = currentRolePolicy.permissions;
  const labBody = document.getElementById('lab-table-body');
  if (appData.labOrders.length === 0) {
    labBody.innerHTML = '<tr><td colspan="5" style="text-align:center; padding:20px; color:var(--text-secondary);">No lab tests ordered yet.</td></tr>';
  } else {
    labBody.innerHTML = appData.labOrders.map(l => {
      const actions = [];
      if (perms.editLab) actions.push(`<button class="btn btn-secondary btn-sm" onclick="advanceLabStatus(${l.id})">Update</button>`);
      if (perms.deleteLab) actions.push(`<button class="btn-danger-outline" onclick="deleteRecord('labOrders', ${l.id}, '${l.testId}')">&times;</button>`);
      const actionsHtml = actions.length ? actions.join(' ') : '<span style="color:var(--text-muted); font-size:0.78rem;">Read-Only</span>';

      return `
        <tr>
          <td><strong>${l.testId}</strong></td>
          <td>${l.patient}</td>
          <td>${l.testName}</td>
          <td><span class="status-pill ${l.status === 'Result Ready' ? 'status-ok' : 'status-warn'}">${l.status}</span></td>
          <td>${actionsHtml}</td>
        </tr>
      `;
    }).join('');
  }

  const rxBody = document.getElementById('rx-table-body');
  if (appData.prescriptions.length === 0) {
    rxBody.innerHTML = '<tr><td colspan="5" style="text-align:center; padding:20px; color:var(--text-secondary);">No prescriptions issued yet.</td></tr>';
  } else {
    rxBody.innerHTML = appData.prescriptions.map(r => {
      const actions = [];
      if (perms.editRx) actions.push(`<button class="btn btn-secondary btn-sm" onclick="dispensePrescription(${r.id})">Dispense</button>`);
      if (perms.deleteRx) actions.push(`<button class="btn-danger-outline" onclick="deleteRecord('prescriptions', ${r.id}, '${r.rxId}')">&times;</button>`);
      const actionsHtml = actions.length ? actions.join(' ') : '<span style="color:var(--text-muted); font-size:0.78rem;">Read-Only</span>';

      return `
        <tr>
          <td><strong>${r.rxId}</strong></td>
          <td>${r.patient}</td>
          <td>${r.medication}</td>
          <td><span class="status-pill ${r.status === 'Dispensed' ? 'status-ok' : 'status-info'}">${r.status}</span></td>
          <td>${actionsHtml}</td>
        </tr>
      `;
    }).join('');
  }
}

function renderInventoryTable() {
  const tbody = document.getElementById('inventory-table-body');
  const perms = currentRolePolicy.permissions;
  const searchInput = document.getElementById('inventory-search-input');
  const q = searchInput ? searchInput.value.trim().toLowerCase() : '';

  const filtered = q
    ? appData.inventory.filter(item =>
        (item.name || '').toLowerCase().includes(q) ||
        (item.code || '').toLowerCase().includes(q) ||
        (item.category || '').toLowerCase().includes(q) ||
        (item.description || '').toLowerCase().includes(q)
      )
    : appData.inventory;

  if (filtered.length === 0) {
    const emptyMsg = q
      ? `No inventory items matched "<strong>${q}</strong>".`
      : 'Inventory is currently empty.';
    tbody.innerHTML = `<tr><td colspan="8" style="text-align:center; padding:24px; color:var(--text-secondary);">${emptyMsg}</td></tr>`;
    return;
  }

  tbody.innerHTML = filtered.map(item => {
    const isLow = item.qty <= item.reorderLevel;
    const actions = [];
    if (perms.restockInventory) actions.push(`<button class="btn btn-secondary btn-sm" onclick="adjustStock(${item.id}, 10)">+10</button>`);
    if (perms.dispenseInventory) actions.push(`<button class="btn btn-secondary btn-sm" onclick="adjustStock(${item.id}, -1)">-1</button>`);
    if (perms.deleteInventory) actions.push(`<button class="btn-danger-outline" onclick="deleteRecord('inventory', ${item.id}, '${item.name}')">Delete</button>`);
    const actionsHtml = actions.length ? actions.join(' ') : '<span style="color:var(--text-muted); font-size:0.78rem;">Read-Only</span>';

    return `
      <tr>
        <td><strong>${item.code}</strong></td>
        <td>${item.name}</td>
        <td>${item.category}</td>
        <td><span style="color:var(--text-secondary); font-size:0.84rem;">${item.description || '—'}</span></td>
        <td><strong>${item.qty}</strong></td>
        <td>${item.reorderLevel}</td>
        <td><span class="status-pill ${isLow ? 'status-danger' : 'status-ok'}">${isLow ? 'Low Stock' : 'In Stock'}</span></td>
        <td>${actionsHtml}</td>
      </tr>`;
  }).join('');
}

function renderAnnouncements() {
  const container = document.getElementById('announcements-list');
  const badge = document.getElementById('notif-badge');
  const perms = currentRolePolicy.permissions;
  if (appData.announcements.length === 0) {
    badge.classList.add('hidden');
    container.innerHTML = '<div class="panel-card empty-state"><p>No announcements posted.</p><span>Hospital circulars and emergency updates will appear here.</span></div>';
    return;
  }
  badge.classList.remove('hidden');
  container.innerHTML = appData.announcements.map(a => `
    <div class="notice-card">
      <div style="display:flex; justify-content:space-between; align-items:start;">
        <h3>${a.title}</h3>
        ${perms.deleteAnnouncement ? `<button class="btn-danger-outline" onclick="deleteRecord('announcements', ${a.id}, 'Notice')">&times;</button>` : ''}
      </div>
      <p style="margin-top:8px; font-size:0.9rem;">${a.body}</p>
      <div class="notice-meta">Posted by ${a.author} &bull; ${a.timestamp}</div>
    </div>
  `).join('');
}

function updateReportCounters() {
  document.getElementById('rep-staff-count').textContent = appData.staff.length;
  document.getElementById('rep-patient-count').textContent = appData.patients.length;
  document.getElementById('rep-lab-count').textContent = appData.labOrders.length;
  document.getElementById('rep-rx-count').textContent = appData.prescriptions.length;
  document.getElementById('rep-inv-count').textContent = appData.inventory.length;
}

/* ================= SEARCH, EXPORT/IMPORT & EMAILJS SETTINGS ================= */
function handleGlobalSearch(query) {
  const q = query.trim().toLowerCase();
  if (!q) return;
  if (currentRolePolicy.views.includes('patients')) {
    const foundPatient = appData.patients.find(p => p.name.toLowerCase().includes(q) || p.mrNumber.toLowerCase().includes(q));
    if (foundPatient) {
      navigateTo('patients');
      showStatusBanner(`Found patient ${foundPatient.name} (${foundPatient.mrNumber}).`, false);
      return;
    }
  }
  if (currentRolePolicy.views.includes('staff')) {
    const foundStaff = appData.staff.find(s => s.name.toLowerCase().includes(q) || s.staffId.toLowerCase().includes(q));
    if (foundStaff) {
      navigateTo('staff');
      showStatusBanner(`Found staff member ${foundStaff.name} (${foundStaff.role}).`, false);
      return;
    }
  }
  if (currentRolePolicy.views.includes('inventory')) {
    const foundInv = appData.inventory.find(i =>
      (i.name || '').toLowerCase().includes(q) ||
      (i.description || '').toLowerCase().includes(q) ||
      (i.code || '').toLowerCase().includes(q)
    );
    if (foundInv) {
      const invSearch = document.getElementById('inventory-search-input');
      if (invSearch) invSearch.value = query.trim();
      renderInventoryTable();
      navigateTo('inventory');
      showStatusBanner(`Found inventory item ${foundInv.name} (${foundInv.code}).`, false);
    }
  }
}

function exportAllJSON() {
  const blob = new Blob([JSON.stringify(appData, null, 2)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `SEHAT_ERP_Backup_${new Date().toISOString().slice(0,10)}.json`;
  a.click();
  showStatusBanner('Exported full SEHAT ERP backup as JSON.', false);
}

function exportPatientsCSV() {
  if (appData.patients.length === 0) {
    showStatusBanner('No patient records available to export.', false);
    return;
  }
  const headers = ['MR_Number', 'Name', 'CNIC', 'Age', 'Gender', 'Visit_Type', 'Department', 'Doctor', 'Hospital', 'Date', 'Status'];
  const rows = appData.patients.map(p => [p.mrNumber, p.name, p.cnic, p.age, p.gender, p.visitType, p.department, p.doctor, p.hospital, p.date, p.status]);
  const csv = [headers.join(','), ...rows.map(r => r.map(v => `"${v}"`).join(','))].join('\n');
  const blob = new Blob([csv], { type: 'text/csv' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `SEHAT_Patients_${new Date().toISOString().slice(0,10)}.csv`;
  a.click();
  showStatusBanner('Exported patient records to CSV.', false);
}

function importAllJSON(event) {
  const file = event.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = async function(e) {
    try {
      const parsed = JSON.parse(e.target.result);
      if (parsed.patients && parsed.staff) {
        appData = {
          patients: parsed.patients || [],
          staff: parsed.staff || [],
          labOrders: parsed.labOrders || [],
          prescriptions: parsed.prescriptions || [],
          inventory: parsed.inventory || [],
          announcements: parsed.announcements || []
        };

        if (sb) {
          for (const [collection, meta] of Object.entries(COLLECTION_TABLES)) {
            const mapper = COLLECTION_MAPPERS[collection];
            for (const item of appData[collection]) {
              try {
                await sb.from(meta.table).insert(mapper.toDb(item));
              } catch (_) {}
            }
          }
          await syncFromSupabase();
        }

        saveData();
        renderAll();
        showStatusBanner('Successfully imported hospital dataset.', false);
      }
    } catch (err) {
      showStatusBanner('Invalid JSON backup file.', false);
    }
  };
  reader.readAsText(file);
}

function saveEmailConfig(event) {
  event.preventDefault();
  if (!currentRolePolicy.permissions.manageEmailSettings) return;
  const cfg = {
    publicKey: document.getElementById('ejs-public-key').value.trim(),
    serviceId: document.getElementById('ejs-service-id').value.trim(),
    templateId: document.getElementById('ejs-template-id').value.trim()
  };
  localStorage.setItem(STORAGE_KEYS.EMAIL_CFG, JSON.stringify(cfg));
  showStatusBanner('EmailJS OTP settings saved.', false);
}

// On Page Load
window.addEventListener('DOMContentLoaded', async () => {
  if (localStorage.getItem(STORAGE_KEYS.THEME) === 'dark') {
    document.body.classList.add('dark-mode');
  }
  syncThemeToggleUI();

  if (sb) {
    try {
      const { data, error } = await sb.auth.getSession();
      if (!error && data && data.session && data.session.user) {
        const sessionUser = buildSessionUser(data.session.user);
        localStorage.setItem(STORAGE_KEYS.SESSION, JSON.stringify(sessionUser));
        await initAuthenticatedApp();
        return;
      }
      if (!error && data && !data.session) {
        localStorage.removeItem(STORAGE_KEYS.SESSION);
        return;
      }
    } catch (err) {
      console.warn('Supabase getSession unreachable — checking local session:', err);
    }
  }

  const session = JSON.parse(localStorage.getItem(STORAGE_KEYS.SESSION));
  if (session && session.verified) {
    await initAuthenticatedApp();
  }
});
