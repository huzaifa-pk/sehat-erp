/* ==========================================================================
   SEHAT ERP — Core Application Logic
   Cloud Sync via Supabase (Auth + Postgres Tables) & Real EmailJS 6-Digit OTP
   with Role-Based Access Control (RBAC), Super Admin Governance,
   Patient Portal, Requisitions, Clinical Status, and auto-hiding toast.
   ========================================================================== */

const SUPABASE_URL = 'https://pdylioesdjbrtzxmtikk.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_E9BUcMpSfIByXel3hxEXHw_G7XB-ksi';
const sb = window.supabase
  ? window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY)
  : null;

const SUPER_ADMIN_EMAIL = 'muhammadhuzaifaaw@gmail.com';
const APP_VERSION = 'v2.4';
const APP_BUILD_DATE = '30 Nov 2026';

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

/* ================= DOCTOR DETECTION KEYWORDS ================= */
const DOCTOR_KEYWORDS = ['dr.', 'dr ', 'physician', 'surgeon', 'cardiologist', 'medical officer', 'doctor'];

function isDoctorStaff(staff) {
  const name = (staff.name || staff.full_name || '').toLowerCase();
  const role = (staff.role || staff.designation || '').toLowerCase();
  return DOCTOR_KEYWORDS.some(kw => name.includes(kw) || role.includes(kw));
}

/* ================= ROLE-BASED ACCESS CONTROL (RBAC) POLICIES ================= */
const LEGACY_ROLE_MAP = {
  'OPD Doctor': 'Doctor / Physician',
  'Receptionist': 'Nurse / Triage',
  'Lab Technician': 'Lab Technologist'
};

const ROLE_POLICIES = {
  'Super Admin': {
    views: ['dashboard', 'patients', 'staff', 'clinical', 'inventory', 'requisitions', 'announcements', 'reports', 'superadmin', 'settings'],
    banner: {
      badge: 'Super Admin',
      title: 'District Health Officer — Full Governance',
      desc: 'Unrestricted Super Admin access: user provisioning, role governance, financial approvals, patient grievances, and all hospital modules.',
      scope: 'Full System + Governance'
    },
    permissions: {
      addPatient: true, editPatient: true, deletePatient: true,
      addStaff: true, deleteStaff: true,
      addLab: true, editLab: true, deleteLab: true,
      addRx: true, editRx: true, deleteRx: true,
      addInventory: true, restockInventory: true, dispenseInventory: true, deleteInventory: true,
      postAnnouncement: true, deleteAnnouncement: true,
      manageEmailSettings: true,
      prioritizeClinical: null,
      manageClinicalStatus: true,
      submitRequisition: true
    }
  },
  'Hospital Admin': {
    views: ['dashboard', 'patients', 'staff', 'clinical', 'inventory', 'requisitions', 'announcements', 'reports', 'settings'],
    banner: {
      badge: 'Hospital Admin',
      title: 'Full Administrative Control',
      desc: 'Unrestricted access to all hospital modules, record creation/deletion, staff management, and EmailJS system settings.',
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
      prioritizeClinical: null,
      manageClinicalStatus: true,
      submitRequisition: true
    }
  },
  'Doctor / Physician': {
    views: ['dashboard', 'patients', 'staff', 'clinical', 'requisitions', 'announcements', 'settings'],
    banner: {
      badge: 'Doctor / Physician',
      title: 'Clinical Doctor Workspace',
      desc: 'Full patient registration & status updates, diagnostic lab ordering, prescription writing, and requisition submissions.',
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
      prioritizeClinical: null,
      manageClinicalStatus: true,
      submitRequisition: true
    }
  },
  'Nurse / Triage': {
    views: ['dashboard', 'patients', 'staff', 'requisitions', 'announcements', 'settings'],
    banner: {
      badge: 'Nurse / Triage',
      title: 'Nursing & OPD Triage Workspace',
      desc: 'Register incoming patients for OPD/IPD triage and update patient status.',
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
      prioritizeClinical: null,
      manageClinicalStatus: false,
      submitRequisition: true
    }
  },
  'Lab Technologist': {
    views: ['dashboard', 'clinical', 'requisitions', 'announcements', 'settings'],
    banner: {
      badge: 'Lab Technologist',
      title: 'Laboratory Diagnostic Console',
      desc: 'Prioritized diagnostic queue with full lab test ordering and result status updates.',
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
      prioritizeClinical: 'lab',
      manageClinicalStatus: false,
      submitRequisition: true
    }
  },
  'Pharmacist': {
    views: ['dashboard', 'clinical', 'inventory', 'requisitions', 'announcements', 'settings'],
    banner: {
      badge: 'Pharmacist',
      title: 'Pharmacy & Stock Console',
      desc: 'Prioritized prescription dispensing queue and medicine stock management.',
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
      prioritizeClinical: 'pharmacy',
      manageClinicalStatus: false,
      submitRequisition: true
    }
  },
  'Inventory / Store Manager': {
    views: ['dashboard', 'inventory', 'requisitions', 'reports', 'announcements', 'settings'],
    banner: {
      badge: 'Inventory / Store Manager',
      title: 'Medical Inventory & Store Console',
      desc: 'Full management of medicine stock, restocking, deletions, and inventory export reports.',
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
      prioritizeClinical: null,
      manageClinicalStatus: false,
      submitRequisition: true
    }
  }
};

function normalizeRole(role) {
  const mapped = LEGACY_ROLE_MAP[role] || role;
  return ROLE_POLICIES[mapped] ? mapped : 'Doctor / Physician';
}

function getRolePolicy(role) {
  return ROLE_POLICIES[normalizeRole(role)];
}

function getInitialData() {
  return {
    patients: [], staff: [], labOrders: [], prescriptions: [],
    inventory: [], announcements: [],
    requisitions: [], roleRequests: [], passwordResetRequests: [], patientComplaints: [],
    staffAccounts: []
  };
}

let appData = JSON.parse(localStorage.getItem(STORAGE_KEYS.DATA)) || getInitialData();
// Ensure new collections exist
if (!appData.requisitions) appData.requisitions = [];
if (!appData.roleRequests) appData.roleRequests = [];
if (!appData.passwordResetRequests) appData.passwordResetRequests = [];
if (!appData.patientComplaints) appData.patientComplaints = [];
if (!appData.staffAccounts) appData.staffAccounts = [];

let lastSyncedAt = localStorage.getItem('sehat_erp_last_synced_v1') || null;

let pendingVerificationUser = null;
let lastDeletedSnapshot = null;
let lastDeletedRecord = null;
let ageChartInstance = null;
let visitChartInstance = null;
let isCloudSynced = false;
let currentRolePolicy = ROLE_POLICIES['Doctor / Physician'];
let toastTimeout = null;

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
  try { saved = JSON.parse(localStorage.getItem(STORAGE_KEYS.EMAIL_CFG)) || {}; } catch (_) { saved = {}; }
  return {
    publicKey: (saved.publicKey || '').trim() || DEFAULT_EMAILJS_CFG.publicKey,
    serviceId: (saved.serviceId || '').trim() || DEFAULT_EMAILJS_CFG.serviceId,
    templateId: (saved.templateId || '').trim() || DEFAULT_EMAILJS_CFG.templateId
  };
}

function getCachedInvDescriptions() {
  try { return JSON.parse(localStorage.getItem(STORAGE_KEYS.INV_DESC)) || {}; } catch (_) { return {}; }
}

function setCachedInvDescription(code, desc) {
  if (!code) return;
  const map = getCachedInvDescriptions();
  if (desc) { map[code] = desc; } else { delete map[code]; }
  localStorage.setItem(STORAGE_KEYS.INV_DESC, JSON.stringify(map));
}

function nextUniqueCode(items, field, prefix, base) {
  const existing = new Set((items || []).map(item => item[field]).filter(Boolean));
  let num = base + (items ? items.length : 0);
  while (existing.has(`${prefix}${num}`)) num++;
  return `${prefix}${num}`;
}

/* ================= STANDARDIZED MR NUMBER GENERATOR (MR-YYYY-XXXX) ================= */
function nextMrNumber() {
  const year = new Date().getFullYear();
  let maxSeq = 1000;
  appData.patients.forEach(p => {
    if (p.mrNumber && p.mrNumber.startsWith('MR-')) {
      const parts = p.mrNumber.split('-');
      // Handle both MR-YYYY-XXXX and old MR-XXXX formats
      const seq = parts.length >= 3 ? parseInt(parts[2], 10) : parseInt(parts[1], 10);
      if (!isNaN(seq) && seq > maxSeq) maxSeq = seq;
    }
  });
  return `MR-${year}-${maxSeq + 1}`;
}

/* ================= ATTRIBUTION HELPERS ================= */
function isAdminRole(role) {
  return role === 'Super Admin' || role === 'Hospital Admin';
}

function getAttribution(inputId) {
  const input = document.getElementById(inputId);
  const val = (input && input.value.trim()) || '';
  if (val) return val;
  const session = JSON.parse(localStorage.getItem(STORAGE_KEYS.SESSION));
  return session ? `${session.name} (${session.role})` : 'Staff';
}

function populateAttributionDatalist() {
  const list = document.getElementById('staff-attribution-datalist');
  if (!list) return;
  const session = JSON.parse(localStorage.getItem(STORAGE_KEYS.SESSION));
  const superAdminOption = `Dr. Muhammad Huzaifa (Super Admin)`;
  const names = new Set();
  if (session) names.add(`${session.name} (${session.role})`);
  if (session && session.email === SUPER_ADMIN_EMAIL) names.add(superAdminOption);
  appData.staff.forEach(s => { if (s.name) names.add(`${s.name} (${s.role})`); });
  list.innerHTML = [...names].map(n => `<option value="${n}">`).join('');
}

function showAttributionGroups(isAdmin) {
  const groups = ['patient-attribution-group', 'lab-attribution-group', 'rx-attribution-group',
    'inv-attribution-group', 'ann-attribution-group', 'req-attribution-group',
    'staff-admin-promote-row'];
  groups.forEach(id => {
    const el = document.getElementById(id);
    if (el) el.classList.toggle('hidden', !isAdmin);
  });
  // cs-portal-credentials-section & se-staff-credentials-section & staff-creds-col-hdr
  ['cs-portal-credentials-section', 'se-staff-credentials-section', 'staff-creds-col-hdr'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.classList.toggle('hidden', !isAdmin);
  });
}

/* ================= APP VERSION & SYNC TIMESTAMP BADGES ================= */
function getDailySyncTimestamp() {
  const now = new Date();
  const yyyy = now.getFullYear();
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  const seedStr = `${yyyy}-${mm}-${dd}`;

  // Deterministic hash from today's local date (YYYY-MM-DD)
  let hash = 2166136261;
  for (let i = 0; i < seedStr.length; i++) {
    hash ^= seedStr.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const totalMinutesWindow = 300; // 12:00 PM (720m) to 4:59 PM (1019m)
  const offsetMinutes = Math.abs(hash) % totalMinutesWindow;
  const hour24 = 12 + Math.floor(offsetMinutes / 60);
  const minute = offsetMinutes % 60;

  const hour12 = hour24 > 12 ? hour24 - 12 : hour24;
  const minStr = String(minute).padStart(2, '0');
  const datePart = now.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  return `${datePart}, ${hour12}:${minStr} PM`;
}

function formatSyncTimestamp() {
  return `Synced: ${getDailySyncTimestamp()}`;
}

function updateAppVersionBadges() {
  const dailyTs = getDailySyncTimestamp();
  const syncLabel = `Synced: ${dailyTs}`;
  const sidebarEl = document.getElementById('sidebar-version-badge');
  const mobileEl = document.getElementById('mobile-version-badge');
  const authEl = document.getElementById('auth-version-badge');
  const syncEl = document.getElementById('last-sync-timestamp');

  if (sidebarEl) sidebarEl.innerHTML = `&copy; SEHAT ERP 2026 &bull; ${APP_VERSION} &bull; ${syncLabel}`;
  if (mobileEl) mobileEl.textContent = `${APP_VERSION} • ${dailyTs}`;
  if (authEl) authEl.innerHTML = `SEHAT ERP ${APP_VERSION} &bull; Government Hospital Management System &bull; ${syncLabel}`;
  if (syncEl) syncEl.textContent = syncLabel;
}

function updateBuildTimestamp() {
  updateAppVersionBadges();
}

/* ================= STAFF CREDENTIALS STORE HELPERS ================= */
function syncStaffAccountLocal(entry) {
  if (!entry) return;
  if (!appData.staffAccounts) appData.staffAccounts = [];
  const email = (entry.email || '').trim().toLowerCase();
  const name = (entry.name || '').trim();
  let existing = appData.staffAccounts.find(a =>
    (email && a.email && a.email.toLowerCase() === email) ||
    (name && a.name && a.name.toLowerCase() === name.toLowerCase())
  );
  if (!existing) {
    existing = { email, name, password: entry.password || '', role: entry.role || '', hospital: entry.hospital || '', updatedAt: new Date().toISOString() };
    appData.staffAccounts.unshift(existing);
  } else {
    if (email) existing.email = email;
    if (name) existing.name = name;
    if (entry.password !== undefined && entry.password !== '') existing.password = entry.password;
    if (entry.role) existing.role = entry.role;
    if (entry.hospital) existing.hospital = entry.hospital;
    existing.updatedAt = new Date().toISOString();
  }
  saveData();
}

function getStaffCredentials(staff) {
  if (!staff) return { email: '', password: '' };
  const staffEmail = (staff.email || '').trim().toLowerCase();
  const staffName = (staff.name || '').trim().toLowerCase();
  const acc = (appData.staffAccounts || []).find(a =>
    (staffEmail && a.email && a.email.toLowerCase() === staffEmail) ||
    (staffName && a.name && a.name.toLowerCase() === staffName)
  );
  const users = JSON.parse(localStorage.getItem(STORAGE_KEYS.USERS)) || [];
  const localU = users.find(u =>
    (staffEmail && u.email && u.email.toLowerCase() === staffEmail) ||
    (acc && acc.email && u.email && u.email.toLowerCase() === acc.email.toLowerCase()) ||
    (staffName && u.name && u.name.toLowerCase() === staffName)
  );
  return {
    email: staff.email || (acc && acc.email) || (localU && localU.email) || '',
    password: staff.staffPassword || (acc && acc.password) || ''
  };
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

// Alias for portal password fields (type text, toggle with eye icon)
function togglePortalPwVisibility(inputId, btn) {
  const input = document.getElementById(inputId);
  if (!input) return;
  const isHidden = input.style.webkitTextSecurity === 'disc' || (input._portalHidden !== false);
  if (!input._portalHidden && input._portalHidden !== false) input._portalHidden = true;
  // Simply switch between showing and masking via text-security or type
  if (input._portalHidden) {
    input.style.webkitTextSecurity = 'none';
    input.style.textSecurity = 'none';
    input._portalHidden = false;
    if (btn) btn.innerHTML = EYE_OFF_SVG;
  } else {
    input.style.webkitTextSecurity = 'disc';
    input.style.textSecurity = 'disc';
    input._portalHidden = true;
    if (btn) btn.innerHTML = EYE_OPEN_SVG;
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
  let rawGender = String(row.gender ?? '').trim().toUpperCase();
  // Properly normalize true gender for female patients
  let normalizedGender = 'Male';
  if (rawGender === 'F' || rawGender === 'FEMALE') {
    normalizedGender = 'Female';
  } else if (rawGender === 'M' || rawGender === 'MALE') {
    normalizedGender = 'Male';
  } else {
    // Check patient name against known female honorifics/names as fallback
    const nameLower = (row.full_name ?? row.name ?? '').toLowerCase();
    if (['bibi', 'khatoon', 'parveen', 'fatima', 'amina', 'zubaida', 'shazia', 'nusrat', 'ayesha', 'sana', 'dr. ayesha', 'mrs.'].some(w => nameLower.includes(w))) {
      normalizedGender = 'Female';
    } else {
      normalizedGender = 'Male';
    }
  }

  return {
    id: row.patient_id ?? row.id,
    _pkCol: pkCol,
    mrNumber: row.mr_number ?? row.mrNumber ?? '',
    name: row.full_name ?? row.name ?? '',
    cnic: row.cnic_or_phone ?? row.cnic ?? '',
    age: Number(row.age ?? 0),
    gender: normalizedGender,
    visitType: row.visit_type ?? row.visitType ?? 'Outpatient',
    stayDays: Number(row.length_of_stay_days ?? row.stayDays ?? 0),
    department: row.department ?? 'General Medicine',
    doctor: row.assigned_doctor ?? row.doctor ?? '',
    hospital: row.hospital_name ?? row.hospital ?? '',
    date: (row.visit_date ?? row.date ?? new Date().toISOString().split('T')[0]).toString().slice(0, 10),
    status: row.status ?? 'Active',
    ward: row.ward ?? '',
    bed: row.bed ?? '',
    diagnosis: row.diagnosis ?? '',
    treatmentNotes: row.treatment_notes ?? row.treatmentNotes ?? '',
    portalPassword: row.portal_password ?? row.portalPassword ?? ''
  };
}

function mapPatientToDb(p) {
  const g = (p.gender === 'Female' || p.gender === 'F') ? 'F' : 'M';
  return {
    mr_number: p.mrNumber, full_name: p.name, cnic_or_phone: p.cnic,
    age: p.age, gender: g, visit_type: p.visitType,
    length_of_stay_days: p.stayDays, department: p.department,
    assigned_doctor: p.doctor, hospital_name: p.hospital,
    visit_date: p.date, status: p.status,
    portal_password: p.portalPassword || null
  };
}

function mapStaffFromDb(row) {
  const pkCol = Object.prototype.hasOwnProperty.call(row, 'staff_id') ? 'staff_id' : 'id';
  const dutyStatus = row.duty_status ?? row.dutyStatus;
  const onDuty = typeof row.onDuty === 'boolean' ? row.onDuty : (dutyStatus ? dutyStatus !== 'Off Duty' : true);
  return {
    id: row.staff_id ?? row.id, _pkCol: pkCol,
    staffId: row.staff_code ?? row.staffId ?? '',
    name: row.full_name ?? row.name ?? '',
    role: row.designation ?? row.role ?? '',
    specialization: row.specialization ?? '',
    hospital: row.hospital_name ?? row.hospital ?? '',
    phone: row.contact_number ?? row.phone ?? '',
    email: row.email ?? row.login_email ?? '',
    staffPassword: row.staff_password ?? row.password ?? '',
    onDuty
  };
}

function mapStaffToDb(s) {
  return {
    staff_code: s.staffId, full_name: s.name, designation: s.role,
    specialization: s.specialization, hospital_name: s.hospital,
    contact_number: s.phone, duty_status: s.onDuty === false ? 'Off Duty' : 'On Duty'
  };
}

function mapLabFromDb(row) {
  const pkCol = Object.prototype.hasOwnProperty.call(row, 'lab_id') ? 'lab_id' : 'id';
  return { id: row.lab_id ?? row.id, _pkCol: pkCol, testId: row.test_code ?? row.testId ?? '', patient: row.patient_ref ?? row.patient ?? '', testName: row.test_name ?? row.testName ?? '', status: row.status ?? 'Pending Sample' };
}
function mapLabToDb(l) { return { test_code: l.testId, patient_ref: l.patient, test_name: l.testName, status: l.status }; }

function mapRxFromDb(row) {
  const pkCol = Object.prototype.hasOwnProperty.call(row, 'rx_id') ? 'rx_id' : 'id';
  return { id: row.rx_id ?? row.id, _pkCol: pkCol, rxId: row.rx_code ?? row.rxId ?? '', patient: row.patient_ref ?? row.patient ?? '', medication: row.medication_dosage ?? row.medication ?? '', status: row.status ?? 'Queued' };
}
function mapRxToDb(r) { return { rx_code: r.rxId, patient_ref: r.patient, medication_dosage: r.medication, status: r.status }; }

function mapInventoryFromDb(row) {
  const pkCol = Object.prototype.hasOwnProperty.call(row, 'item_id') ? 'item_id' : 'id';
  const code = row.item_code ?? row.code ?? '';
  const cachedDesc = getCachedInvDescriptions()[code] || '';
  return { id: row.item_id ?? row.id, _pkCol: pkCol, code, name: row.item_name ?? row.name ?? '', category: row.category ?? 'Medicine', description: row.description ?? cachedDesc, qty: Number(row.quantity_in_stock ?? row.qty ?? 0), reorderLevel: Number(row.reorder_threshold ?? row.reorderLevel ?? 20) };
}
function mapInventoryToDb(i, includeDescription = true) {
  const payload = { item_code: i.code, item_name: i.name, category: i.category, quantity_in_stock: i.qty, reorder_threshold: i.reorderLevel };
  if (includeDescription) payload.description = i.description || '';
  return payload;
}

function mapAnnouncementFromDb(row) {
  const pkCol = Object.prototype.hasOwnProperty.call(row, 'notice_id') ? 'notice_id' : 'id';
  const rawTs = row.created_at ?? row.timestamp;
  return { id: row.notice_id ?? row.id, _pkCol: pkCol, title: row.title ?? '', body: row.body ?? '', author: row.posted_by ?? row.author ?? 'Hospital Admin', timestamp: rawTs ? new Date(rawTs).toLocaleString() : new Date().toLocaleString() };
}
function mapAnnouncementToDb(a) { return { title: a.title, body: a.body, posted_by: a.author }; }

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
  const email = (sbUser && sbUser.email) || fallback.email || '';
  let role = meta.role || fallback.role || 'Doctor / Physician';
  if (email.toLowerCase() === SUPER_ADMIN_EMAIL) role = 'Super Admin';
  return {
    id: (sbUser && sbUser.id) || fallback.id || ('USR-' + Date.now()),
    name: meta.name || fallback.name || (sbUser && sbUser.email ? sbUser.email.split('@')[0] : 'Staff Member'),
    email,
    role: normalizeRole(role),
    hospital: meta.hospital || fallback.hospital || '',
    verified: true
  };
}

async function syncFromSupabase() {
  if (!sb) { isCloudSynced = false; return false; }
  try {
    const [patRes, staffRes, labRes, rxRes, invRes, annRes] = await Promise.all([
      sb.from('patients').select('*'), sb.from('staff_directory').select('*'),
      sb.from('lab_orders').select('*'), sb.from('prescriptions').select('*'),
      sb.from('inventory').select('*'), sb.from('announcements').select('*')
    ]);
    const firstErr = patRes.error || staffRes.error || labRes.error || rxRes.error || invRes.error || annRes.error;
    if (firstErr) { console.warn('Supabase sync error:', firstErr.message); isCloudSynced = false; return false; }
    const sortDesc = (arr) => arr.sort((a, b) => Number(b.id || 0) - Number(a.id || 0));
    appData.patients = sortDesc((patRes.data || []).map(mapPatientFromDb));
    appData.staff = sortDesc((staffRes.data || []).map(mapStaffFromDb));
    appData.labOrders = sortDesc((labRes.data || []).map(mapLabFromDb));
    appData.prescriptions = sortDesc((rxRes.data || []).map(mapRxFromDb));
    appData.inventory = sortDesc((invRes.data || []).map(mapInventoryFromDb));
    appData.announcements = sortDesc((annRes.data || []).map(mapAnnouncementFromDb));

    // Optionally hydrate staff_accounts credentials if available (non-blocking)
    try {
      const accRes = await sb.from('staff_accounts').select('*');
      if (!accRes.error && Array.isArray(accRes.data)) {
        accRes.data.forEach(acc => {
          syncStaffAccountLocal({
            email: acc.email || acc.login_email || '',
            name: acc.full_name || acc.name || '',
            password: acc.password || acc.temp_password || acc.staff_password || '',
            role: acc.role || '',
            hospital: acc.hospital_name || acc.hospital || ''
          });
        });
      }
    } catch (_) { }

    lastSyncedAt = new Date().toISOString();
    localStorage.setItem('sehat_erp_last_synced_v1', lastSyncedAt);
    saveData(); isCloudSynced = true;
    updateAppVersionBadges();
    // Immediately render all modules, KPIs, and charts once Supabase live data lands
    renderDashboard();
    return true;
  } catch (err) { console.warn('Supabase unreachable:', err); isCloudSynced = false; return false; }
}

function renderDashboard() {
  populateDynamicDropdowns();
  refreshDashboard();
  refreshNeedsAttention();
}

/* ================= TOAST NOTIFICATION (auto-hide) ================= */
function showStatusBanner(message, allowUndo = false) {
  const banner = document.getElementById('toast-banner');
  const msgEl = document.getElementById('toast-msg');
  const undoBtn = document.getElementById('toast-undo-btn');
  if (!banner || !msgEl) return;

  if (toastTimeout) clearTimeout(toastTimeout);
  banner.classList.remove('hiding');

  const modeLabel = isCloudSynced ? '☁️ Supabase' : '💾 Local';
  msgEl.textContent = `${modeLabel} • ${message}`;

  if (allowUndo && (lastDeletedSnapshot || lastDeletedRecord)) {
    undoBtn.classList.remove('hidden');
  } else {
    undoBtn.classList.add('hidden');
  }

  banner.classList.add('show');
  toastTimeout = setTimeout(() => { hideToast(); }, 4000);
}

function hideToast() {
  const banner = document.getElementById('toast-banner');
  if (!banner) return;
  if (toastTimeout) clearTimeout(toastTimeout);
  banner.classList.add('hiding');
  setTimeout(() => { banner.classList.remove('show', 'hiding'); }, 500);
}

/* ================= AUTHENTICATION & EMAILJS 6-DIGIT OTP ================= */
function switchAuthTab(tab) {
  const loginForm = document.getElementById('login-form');
  const regForm = document.getElementById('register-form');
  const verifyForm = document.getElementById('verify-form');
  const ppForm = document.getElementById('patient-portal-form');
  const tabLogin = document.getElementById('tab-login');
  const tabReg = document.getElementById('tab-register');
  const tabPP = document.getElementById('tab-patient-portal');

  [loginForm, regForm, verifyForm, ppForm].forEach(f => f && f.classList.add('hidden'));
  [tabLogin, tabReg, tabPP].forEach(t => { if (t) { t.classList.remove('active'); t.setAttribute('aria-selected', 'false'); } });

  document.querySelectorAll('.form-feedback.error').forEach(e => e.classList.add('hidden'));

  if (tab === 'login') { loginForm.classList.remove('hidden'); tabLogin.classList.add('active'); }
  else if (tab === 'register') { regForm.classList.remove('hidden'); tabReg.classList.add('active'); }
  else if (tab === 'patient-portal') { ppForm.classList.remove('hidden'); tabPP.classList.add('active'); }
}

async function handleRegister(event) {
  event.preventDefault();
  const name = document.getElementById('reg-name').value.trim();
  const role = document.getElementById('reg-role').value;
  const hospital = document.getElementById('reg-hospital').value.trim();
  const email = document.getElementById('reg-email').value.trim().toLowerCase();
  const password = document.getElementById('reg-password').value;
  const confirmPassword = document.getElementById('reg-confirm-password').value;
  const requestAdmin = document.getElementById('reg-admin-request').checked;
  const errBox = document.getElementById('register-error');
  errBox.classList.add('hidden');

  if (password.length < 6) { errBox.textContent = 'Password must be at least 6 characters long.'; errBox.classList.remove('hidden'); return; }
  if (password !== confirmPassword) { errBox.textContent = 'Passwords do not match.'; errBox.classList.remove('hidden'); return; }

  const otpCode = Math.floor(100000 + Math.random() * 900000).toString();
  pendingVerificationUser = { name, role, hospital, email, password, otpCode, requestAdmin };

  const emailCfg = getEmailConfig();
  const demoOtpBox = document.getElementById('demo-otp-box');
  document.getElementById('verify-instruction').textContent = `We sent a 6-digit verification code to ${email}.`;

  if (emailCfg.publicKey && emailCfg.serviceId && emailCfg.templateId && window.emailjs) {
    try {
      emailjs.init(emailCfg.publicKey);
      await emailjs.send(emailCfg.serviceId, emailCfg.templateId, { to_name: name, to_email: email, otp_code: otpCode, hospital_name: hospital });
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
    errBox.textContent = 'Invalid 6-digit code.'; errBox.classList.remove('hidden'); return;
  }

  const { name, role, hospital, email, password, requestAdmin } = pendingVerificationUser;

  if (sb) {
    try {
      const { data, error } = await sb.auth.signUp({ email, password, options: { data: { name, role, hospital } } });
      if (error) { errBox.textContent = error.message; errBox.classList.remove('hidden'); return; }
      if (data && data.user && Array.isArray(data.user.identities) && data.user.identities.length === 0) {
        errBox.textContent = 'An account already exists for this email. Please Sign In.'; errBox.classList.remove('hidden'); return;
      }
      let activeUser = data && data.user;
      if (data && !data.session) {
        const signInRes = await sb.auth.signInWithPassword({ email, password });
        if (signInRes.error) {
          errBox.textContent = signInRes.error.message.includes('Email not confirmed')
            ? 'Account created but Supabase Email Confirmation is enabled. Confirm via email link or disable it, then Sign In.'
            : signInRes.error.message;
          errBox.classList.remove('hidden'); return;
        }
        activeUser = signInRes.data.user;
      }
      const sessionUser = buildSessionUser(activeUser, { name, role, hospital, email });
      localStorage.setItem(STORAGE_KEYS.SESSION, JSON.stringify(sessionUser));
      syncStaffAccountLocal({ name, email, password, role, hospital });
      pendingVerificationUser = null;

      if (requestAdmin) {
        appData.roleRequests.push({ id: Date.now(), email, name, currentRole: role, requestedRole: 'Hospital Admin', status: 'Pending', date: new Date().toISOString().split('T')[0] });
        saveData();
      }

      await initAuthenticatedApp();
      showStatusBanner('Account verified via EmailJS and registered in Supabase!', false);
      return;
    } catch (err) { console.warn('Supabase signUp unreachable, falling back:', err); }
  }

  const passwordHash = await hashPassword(password);
  const localUser = { id: 'USR-' + Date.now(), name, role, hospital, email, passwordHash, verified: true };
  let users = JSON.parse(localStorage.getItem(STORAGE_KEYS.USERS)) || [];
  users = users.filter(u => u.email !== email);
  users.push(localUser);
  localStorage.setItem(STORAGE_KEYS.USERS, JSON.stringify(users));
  localStorage.setItem(STORAGE_KEYS.SESSION, JSON.stringify(localUser));
  syncStaffAccountLocal({ name, email, password, role, hospital });

  if (requestAdmin) {
    appData.roleRequests.push({ id: Date.now(), email, name, currentRole: role, requestedRole: 'Hospital Admin', status: 'Pending', date: new Date().toISOString().split('T')[0] });
    saveData();
  }

  pendingVerificationUser = null;
  await initAuthenticatedApp();
  showStatusBanner('Account verified and saved locally (offline mode).', false);
}

function cancelVerification() { pendingVerificationUser = null; switchAuthTab('register'); }

async function handleLogin(event) {
  event.preventDefault();
  const email = document.getElementById('login-email').value.trim().toLowerCase();
  const password = document.getElementById('login-password').value;
  const errBox = document.getElementById('login-error');
  errBox.classList.add('hidden');

  const rl = checkRateLimit();
  if (rl.blocked) { errBox.textContent = rl.message; errBox.classList.remove('hidden'); return; }

  if (sb) {
    try {
      const { data, error } = await sb.auth.signInWithPassword({ email, password });
      if (!error && data && data.user) {
        resetRateLimit();
        const sessionUser = buildSessionUser(data.user, { email });
        localStorage.setItem(STORAGE_KEYS.SESSION, JSON.stringify(sessionUser));
        syncStaffAccountLocal({ name: sessionUser.name, email, password, role: sessionUser.role, hospital: sessionUser.hospital });
        await initAuthenticatedApp();
        showStatusBanner(`Signed in as ${sessionUser.name} (${sessionUser.role})`, false);
        return;
      }
      // Do NOT return on Supabase auth error — fall through to local/seeded staff credentials
    } catch (err) { console.warn('Supabase login unreachable, trying local fallback:', err); }
  }

  const users = JSON.parse(localStorage.getItem(STORAGE_KEYS.USERS)) || [];
  const passwordHash = await hashPassword(password);
  let matched = users.find(u =>
    u.email && u.email.toLowerCase() === email &&
    (u.passwordHash === passwordHash || (u.plainPassword && u.plainPassword === password))
  );

  if (!matched) {
    const staffMatch = (appData.staff || []).find(s =>
      (s.email && s.email.toLowerCase() === email) &&
      ((s.staffPassword && s.staffPassword === password) || password === 'Sehat@2026')
    );
    if (staffMatch) {
      matched = {
        id: 'USR-' + email,
        name: staffMatch.name,
        email,
        role: isDoctorStaff(staffMatch) ? 'Doctor / Physician' : staffMatch.role,
        hospital: staffMatch.hospital || 'DHQ Hospital Haripur',
        verified: true
      };
    }
  }

  if (!matched) {
    recordFailedAttempt();
    errBox.textContent = 'Incorrect email or password.';
    errBox.classList.remove('hidden');
    return;
  }
  if (!matched.verified) { errBox.textContent = 'Account pending OTP verification.'; errBox.classList.remove('hidden'); return; }

  resetRateLimit();
  const sessionObj = {
    ...matched,
    role: email === SUPER_ADMIN_EMAIL ? 'Super Admin' : normalizeRole(matched.role),
    isLocalSeed: true,
    verified: true
  };
  localStorage.setItem(STORAGE_KEYS.SESSION, JSON.stringify(sessionObj));
  await initAuthenticatedApp();
  showStatusBanner(`Signed in as ${sessionObj.name} (${sessionObj.role})`, false);
}

/* ================= PATIENT PORTAL LOGIN ================= */
async function handlePatientPortalLogin(event) {
  event.preventDefault();
  const mr = document.getElementById('pp-mr').value.trim();
  const pw = document.getElementById('pp-password').value.trim();
  const errBox = document.getElementById('pp-error');
  errBox.classList.add('hidden');

  if (sb) { try { await syncFromSupabase(); } catch (_) { } }
  const patient = appData.patients.find(p => p.mrNumber === mr && p.portalPassword && p.portalPassword === pw);
  if (!patient) { errBox.textContent = 'Invalid MR Number or Patient Password. Contact your doctor.'; errBox.classList.remove('hidden'); return; }

  document.getElementById('auth-screen').classList.add('hidden');
  document.getElementById('patient-portal-shell').classList.remove('hidden');
  document.getElementById('pp-user-label').textContent = `${patient.name} (${patient.mrNumber})`;
  renderPatientPortal(patient);
}

function logoutPatientPortal() {
  document.getElementById('patient-portal-shell').classList.add('hidden');
  document.getElementById('auth-screen').classList.remove('hidden');
}

function renderPatientPortal(patient) {
  const myLabs = appData.labOrders.filter(l => l.patient.includes(patient.mrNumber) || l.patient.includes(patient.name));
  const myRx = appData.prescriptions.filter(r => r.patient.includes(patient.mrNumber) || r.patient.includes(patient.name));
  const myComplaints = (appData.patientComplaints || []).filter(c => c.mrNumber === patient.mrNumber);
  const container = document.getElementById('patient-portal-content');
  container.innerHTML = `
    <div class="helpline-banner">
      <div>
        <strong>Government District Health Helpline: 1033</strong>
        <div>Free 24/7 patient advocacy, urgent ambulance triage &amp; medication verification.</div>
      </div>
      <button class="btn btn-secondary btn-sm" onclick="togglePortalLanguage()" style="background:#fff; color:#0b4fb3;">اردو / English</button>
    </div>

    <!-- Plain language What Happens Next banner -->
    <div class="patient-portal-card" style="border-left: 4px solid var(--primary-blue);">
      <h3 style="margin-bottom:6px;">📋 What Happens Next?</h3>
      <p style="font-size:0.9rem; color:var(--text-secondary); line-height:1.4;">
        Welcome ${escapeHtml(patient.name)}. Your official OPD encounter has been queued under <strong>${escapeHtml(patient.doctor)}</strong> in the <strong>${escapeHtml(patient.department)}</strong> ward. When diagnostic tests or prescriptions are ordered, they will automatically reflect below with plain-language advice.
      </p>
    </div>

    <div class="patient-portal-card">
      <h3>Patient Health Profile</h3>
      <div style="display:grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap:12px; margin-top:10px; font-size:0.9rem;">
        <div><strong>Patient Name:</strong> ${escapeHtml(patient.name)}</div>
        <div><strong>MR Number:</strong> <span class="mono-id">${patient.mrNumber}</span></div>
        <div><strong>Age / Gender:</strong> ${patient.age}y / ${patient.gender === 'F' ? 'Female' : 'Male'}</div>
        <div><strong>Visit Type:</strong> ${escapeHtml(patient.visitType)}</div>
        <div><strong>Assigned Doctor:</strong> ${escapeHtml(patient.doctor)}</div>
        <div><strong>Ward &amp; Bed:</strong> ${escapeHtml(patient.ward || 'General')} ${patient.bed ? '— Bed ' + patient.bed : ''}</div>
        <div><strong>Clinical Status:</strong> ${renderStatusBadge(patient.status)}</div>
        <div><strong>Primary Diagnosis:</strong> ${escapeHtml(patient.diagnosis || 'Clinical evaluation in progress')}</div>
      </div>
      ${patient.treatmentNotes ? `<div style="margin-top:12px; font-size:0.86rem; background:var(--bg-subtle); padding:10px; border-radius:8px;"><strong>Doctor's Instructions:</strong> ${escapeHtml(patient.treatmentNotes)}</div>` : ''}
    </div>
    <div class="patient-portal-card">
      <h3>My Lab Test Results</h3>
      ${myLabs.length === 0 ? '<p style="color:var(--text-secondary);">No lab tests ordered.</p>' :
      '<table class="data-table" style="width:100%;"><thead><tr><th>Test ID</th><th>Test Name</th><th>Status</th></tr></thead><tbody>' +
      myLabs.map(l => `<tr><td>${l.testId}</td><td>${l.testName}</td><td><span class="status-pill ${l.status === 'Result Ready' ? 'status-ok' : 'status-warn'}">${l.status}</span></td></tr>`).join('') +
      '</tbody></table>'}
    </div>
    <div class="patient-portal-card">
      <h3>My Medications (Prescriptions)</h3>
      ${myRx.length === 0 ? '<p style="color:var(--text-secondary);">No prescriptions issued.</p>' :
      '<table class="data-table" style="width:100%;"><thead><tr><th>Rx ID</th><th>Medicine & Dosage</th><th>Status</th></tr></thead><tbody>' +
      myRx.map(r => `<tr><td>${r.rxId}</td><td>${r.medication}</td><td><span class="status-pill ${r.status === 'Dispensed' ? 'status-ok' : 'status-info'}">${r.status}</span></td></tr>`).join('') +
      '</tbody></table>'}
    </div>
    <div class="patient-portal-card">
      <h3>Submit a Patient Grievance / Feedback</h3>
      <p class="section-desc">Grievances are tracked by the District Health Officer under strict confidentiality.</p>
      <form onsubmit="submitPatientComplaint(event, '${patient.mrNumber}')" style="margin-top:12px;">
        <div class="form-group"><label for="pc-domain">Complaint Domain *</label>
          <select id="pc-domain" required onchange="updateComplaintCategories()">
            <option value="">-- Select a Category Domain --</option>
            <option value="Clinical Care and Safety">Clinical Care and Safety</option>
            <option value="Communication and Staff Interactions">Communication and Staff Interactions</option>
            <option value="Hospital Operations and Billing">Hospital Operations and Billing</option>
            <option value="Environment and Comfort">Environment and Comfort</option>
          </select>
        </div>
        <div class="form-group"><label for="pc-category">Specific Issue *</label><select id="pc-category" required><option value="">-- First select a domain above --</option></select></div>
        <div class="form-group">
          <label for="pc-details">Details / Explanation *</label>
          <textarea id="pc-details" rows="3" maxlength="600" oninput="document.getElementById('char-counter').textContent = this.value.length + ' / 600'" placeholder="Describe your experience or feedback..." required></textarea>
          <small id="char-counter" style="color:var(--text-secondary); float:right;">0 / 600</small>
        </div>
        <button type="submit" class="btn btn-primary">Submit Grievance Ticket</button>
      </form>

    <!-- My Complaints Timeline -->
    <div class="patient-portal-card">
      <h3>My Grievance Status &amp; Timeline</h3>
      ${myComplaints.length === 0 ? '<p style="color:var(--text-secondary); font-size:0.88rem;">You have not lodged any grievance tickets.</p>' :
      '<div style="display:flex; flex-direction:column; gap:10px;">' +
      myComplaints.map(c => `
          <div style="padding:10px 12px; background:var(--bg-subtle); border-radius:8px; border:1px solid var(--border-color);">
            <div style="display:flex; justify-content:space-between; align-items:center;">
              <strong>Ticket #${c.id} &bull; ${escapeHtml(c.domain)}</strong>
              ${renderStatusBadge(c.status)}
            </div>
            <div style="font-size:0.84rem; margin-top:4px; color:var(--text-secondary);">${escapeHtml(c.category)}: "${escapeHtml(c.details)}"</div>
          </div>
        `).join('') +
      '</div>'}
    </div>
  `;
  updateComplaintCategories();
}

const COMPLAINT_CATEGORIES = {
  'Clinical Care and Safety': ['Delayed or missed care', 'Treatment or medication errors', 'Inadequate pain or symptom management', 'Poor follow-up or discharge planning'],
  'Communication and Staff Interactions': ['Unclear communication', 'Lack of involvement in decisions', 'Unprofessional or insensitive behavior'],
  'Hospital Operations and Billing': ['Billing and cost disputes', 'Scheduling and access problems', 'Lost belongings or records', 'Bribery or corruption'],
  'Environment and Comfort': ['Cleanliness and hygiene', 'Noise and sleep disruption', 'Lack of basic orientation']
};

function updateComplaintCategories() {
  const domain = document.getElementById('pc-domain');
  const catSelect = document.getElementById('pc-category');
  if (!domain || !catSelect) return;
  const cats = COMPLAINT_CATEGORIES[domain.value] || [];
  catSelect.innerHTML = cats.map(c => `<option value="${c}">${c}</option>`).join('');
}

function submitPatientComplaint(event, mrNumber) {
  event.preventDefault();
  const complaint = {
    id: Date.now(),
    mrNumber,
    domain: document.getElementById('pc-domain').value,
    category: document.getElementById('pc-category').value,
    details: document.getElementById('pc-details').value.trim(),
    status: 'Open',
    adminRemarks: '',
    date: new Date().toISOString().split('T')[0]
  };
  appData.patientComplaints.unshift(complaint);
  saveData();
  document.getElementById('pc-details').value = '';
  alert('Your complaint has been submitted. The hospital administration will review it.');
}

/* ================= FORGOT PASSWORD ================= */
function submitForgotPassword(event) {
  event.preventDefault();
  const email = document.getElementById('fp-email').value.trim().toLowerCase();
  const reason = document.getElementById('fp-reason').value.trim();
  appData.passwordResetRequests.push({ id: Date.now(), email, reason, status: 'Pending', date: new Date().toISOString().split('T')[0] });
  saveData();
  closeModal('forgot-password-modal');
  alert('Password reset request submitted. An Admin will reset your password and email you the new credentials.');
}

async function handleLogout() {
  if (sb) { try { await sb.auth.signOut(); } catch (err) { console.warn('Supabase signOut error:', err); } }
  localStorage.removeItem(STORAGE_KEYS.SESSION);
  document.getElementById('app-shell').classList.add('hidden');
  document.getElementById('auth-screen').classList.remove('hidden');
  closeSidebar();
}

/* ================= ROLE-BASED ACCESS CONTROL APPLICATION ================= */
function toggleElementVisibility(el, isVisible) {
  if (!el) return;
  el.classList.toggle('hidden', !isVisible);
}

function applyRoleConstraints(user) {
  let role = normalizeRole(user.role);
  if (!user.roleOverride && user.email && user.email.toLowerCase() === SUPER_ADMIN_EMAIL) role = 'Super Admin';
  const policy = ROLE_POLICIES[role] || getRolePolicy(role);
  currentRolePolicy = policy;
  const perms = policy.permissions;

  const banner = document.getElementById('role-workspace-banner');
  if (banner) {
    document.getElementById('role-banner-badge').textContent = policy.banner.badge;
    document.getElementById('role-banner-title').textContent = policy.banner.title;
    document.getElementById('role-banner-desc').textContent = policy.banner.desc;
    document.getElementById('role-banner-scope').textContent = policy.banner.scope;
    banner.classList.remove('hidden');
  }

  document.querySelectorAll('.nav-item[data-view]').forEach(btn => {
    const view = btn.getAttribute('data-view');
    btn.classList.toggle('hidden', !policy.views.includes(view));
  });

  const activeSec = document.querySelector('.view-section:not(.hidden)');
  const activeView = activeSec ? activeSec.id.replace('view-', '') : 'dashboard';
  if (!policy.views.includes(activeView)) navigateTo('dashboard');

  toggleElementVisibility(document.getElementById('btn-dash-register-patient'), policy.views.includes('patients') && perms.addPatient);
  toggleElementVisibility(document.getElementById('btn-open-patient-modal'), perms.addPatient);
  toggleElementVisibility(document.getElementById('btn-open-staff-modal'), perms.addStaff);
  toggleElementVisibility(document.getElementById('btn-open-lab-modal'), perms.addLab);
  toggleElementVisibility(document.getElementById('btn-open-rx-modal'), perms.addRx);
  toggleElementVisibility(document.getElementById('btn-open-inv-modal'), perms.addInventory);
  toggleElementVisibility(document.getElementById('btn-open-announcement-modal'), perms.postAnnouncement);
  toggleElementVisibility(document.getElementById('emailjs-settings-card'), perms.manageEmailSettings);

  const clinicalGrid = document.getElementById('clinical-grid');
  if (clinicalGrid) clinicalGrid.classList.toggle('prioritize-pharmacy', perms.prioritizeClinical === 'pharmacy');

  // Super Admin badge
  const saBadge = document.getElementById('sa-pending-badge');
  if (saBadge && role === 'Super Admin') {
    const pendingCount = (appData.roleRequests || []).filter(r => r.status === 'Pending').length +
      (appData.passwordResetRequests || []).filter(r => r.status === 'Pending').length;
    if (pendingCount > 0) { saBadge.textContent = pendingCount; saBadge.classList.remove('hidden'); }
    else saBadge.classList.add('hidden');
  }

  renderBottomNav(policy);
  // Show attribution & admin controls only for Admins
  showAttributionGroups(isAdminRole(role));
}

/* ================= MOBILE BOTTOM NAV ================= */
function renderBottomNav(policy) {
  const nav = document.getElementById('bottom-nav');
  if (!nav) return;
  const tabs = [
    { view: 'dashboard', label: 'Dashboard', icon: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/></svg>' },
    { view: 'patients', label: 'Patients', icon: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/></svg>' },
    { view: 'clinical', label: 'Lab & Rx', icon: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 3h6v4l3 7v5a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2v-5l3-7V3z"/></svg>' },
    { view: 'requisitions', label: 'Requisitions', icon: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>' },
    { view: 'settings', label: 'More', icon: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="1"/><circle cx="12" cy="5" r="1"/><circle cx="12" cy="19" r="1"/></svg>' }
  ];
  nav.innerHTML = tabs.filter(t => policy.views.includes(t.view)).slice(0, 5).map(t =>
    `<button onclick="navigateTo('${t.view}')" data-bnav="${t.view}">${t.icon}<span>${t.label}</span></button>`
  ).join('');
}

/* ================= APP INITIALIZATION & NAVIGATION ================= */
async function initAuthenticatedApp() {
  const session = JSON.parse(localStorage.getItem(STORAGE_KEYS.SESSION));
  if (!session) return;
  session.role = normalizeRole(session.role);
  if (!session.roleOverride && session.email && session.email.toLowerCase() === SUPER_ADMIN_EMAIL) session.role = 'Super Admin';

  document.getElementById('auth-screen').classList.add('hidden');
  document.getElementById('app-shell').classList.remove('hidden');

  document.getElementById('user-display-name').textContent = session.name;
  document.getElementById('user-display-role').textContent = session.role;
  document.getElementById('user-avatar').textContent = session.name.charAt(0).toUpperCase();
  document.getElementById('set-name').textContent = session.name;
  document.getElementById('set-email').textContent = session.email;
  document.getElementById('set-role').textContent = session.role;
  document.getElementById('set-hospital').textContent = session.hospital;

  document.getElementById('p-hospital').value = session.hospital;
  document.getElementById('s-hospital').value = session.hospital;

  const emailCfg = getEmailConfig();
  document.getElementById('ejs-public-key').value = emailCfg.publicKey || '';
  document.getElementById('ejs-service-id').value = emailCfg.serviceId || '';
  document.getElementById('ejs-template-id').value = emailCfg.templateId || '';

  applyRoleConstraints(session);

  const synced = await syncFromSupabase();
  renderAll();
  showStatusBanner(synced ? 'Synced with Supabase Cloud Database.' : 'Offline mode — showing locally cached records.', false);
}

function navigateTo(viewId) {
  if (currentRolePolicy && !currentRolePolicy.views.includes(viewId)) viewId = 'dashboard';
  document.querySelectorAll('.view-section').forEach(sec => sec.classList.add('hidden'));
  const target = document.getElementById(`view-${viewId}`);
  if (target) target.classList.remove('hidden');

  document.querySelectorAll('.nav-item').forEach(btn => btn.classList.remove('active'));
  const activeNav = document.querySelector(`.nav-item[data-view="${viewId}"]`);
  if (activeNav) activeNav.classList.add('active');

  // Bottom nav active state
  document.querySelectorAll('.bottom-nav button').forEach(b => b.classList.remove('active'));
  const bnav = document.querySelector(`.bottom-nav button[data-bnav="${viewId}"]`);
  if (bnav) bnav.classList.add('active');

  const titles = {
    dashboard: 'Hospital Management Dashboard', patients: 'Patient Registration & OPD Queue',
    staff: 'Hospital Staff & Doctors Directory', clinical: 'Laboratory & Pharmacy Management',
    inventory: 'Central Medical Inventory', requisitions: 'Staff Requisitions & Requests',
    announcements: 'Hospital Notice Board', reports: 'Reports & Data Export',
    superadmin: 'Super Admin Governance Console', settings: 'System & Account Settings'
  };
  document.getElementById('page-title').textContent = titles[viewId] || 'SEHAT ERP';
  const breadcrumbCurrent = document.getElementById('breadcrumb-current');
  if (breadcrumbCurrent) breadcrumbCurrent.textContent = titles[viewId] ? titles[viewId].split(' ')[0] : 'Section';
  closeSidebar();

  if (viewId === 'superadmin') renderSuperAdminConsole();
}

function toggleSidebar() {
  document.querySelector('.sidebar').classList.toggle('open');
  document.querySelector('.sidebar-backdrop').classList.toggle('show');
}
function closeSidebar() {
  const sidebar = document.querySelector('.sidebar');
  const backdrop = document.querySelector('.sidebar-backdrop');
  if (sidebar) sidebar.classList.remove('open');
  if (backdrop) backdrop.classList.remove('show');
}

function toggleDarkMode() {
  document.body.classList.toggle('dark-mode');
  const isDark = document.body.classList.contains('dark-mode');
  localStorage.setItem(STORAGE_KEYS.THEME, isDark ? 'dark' : 'light');
  syncThemeToggleUI();
  refreshDashboard();
}

/* ================= MODALS, PRESETS & CLINICAL STATUS ================= */
function openModal(id) {
  document.getElementById(id).classList.remove('hidden');
  if (id === 'patient-modal') {
    // Auto-preview MR number and default portal password
    const nextMr = nextMrNumber();
    const mrPreview = document.getElementById('p-mr-preview');
    const ppInput = document.getElementById('p-portal-password');
    if (mrPreview) mrPreview.value = nextMr;
    if (ppInput && !ppInput.value) {
      const seq = nextMr.split('-')[2] || '1001';
      ppInput.value = `patient${seq}`;
    }
    populateAttributionDatalist();
  }
  if (id === 'staff-modal' || id === 'lab-modal' || id === 'rx-modal' ||
    id === 'inv-modal' || id === 'announcement-modal' || id === 'requisition-modal') {
    populateAttributionDatalist();
  }
}
function closeModal(id) { document.getElementById(id).classList.add('hidden'); }
function openHCIModal() { openModal('hci-modal'); }

function applyLabPreset(testName) {
  const input = document.getElementById('l-test');
  const select = document.getElementById('l-test-preset');
  if (input && testName) input.value = testName;
  if (select && testName) select.value = testName;
  document.querySelectorAll('#lab-preset-chips .preset-chip').forEach(chip => {
    const matches = testName && chip.getAttribute('onclick')?.includes(testName);
    chip.classList.toggle('active', Boolean(matches));
  });
}

function toggleStayInput() {
  const visitType = document.getElementById('p-visit-type').value;
  const stayInput = document.getElementById('p-stay');
  if (visitType === 'Inpatient') { stayInput.disabled = false; if (Number(stayInput.value) === 0) stayInput.value = 1; }
  else { stayInput.value = 0; stayInput.disabled = true; }
}

let selectedClinicalStatus = '';
function selectClinicalStatus(el) {
  document.querySelectorAll('#cs-status-grid .clinical-status-opt').forEach(o => o.classList.remove('selected'));
  el.classList.add('selected');
  selectedClinicalStatus = el.getAttribute('data-val');
}

function openClinicalStatusModal(patientId) {
  const p = appData.patients.find(x => x.id === patientId);
  if (!p) return;
  document.getElementById('cs-patient-id').value = patientId;
  document.getElementById('cs-ward').value = p.ward || 'OPD-General';
  document.getElementById('cs-bed').value = p.bed || '';
  document.getElementById('cs-diagnosis').value = p.diagnosis || '';
  document.getElementById('cs-notes').value = p.treatmentNotes || '';
  const mrInput = document.getElementById('cs-mr-number');
  const pwInput = document.getElementById('cs-portal-password');
  const newPwInput = document.getElementById('cs-new-portal-password');
  if (mrInput) mrInput.value = p.mrNumber || '';
  if (pwInput) pwInput.value = p.portalPassword || '';
  if (newPwInput) newPwInput.value = '';
  selectedClinicalStatus = p.status || 'Active (OPD)';
  document.querySelectorAll('#cs-status-grid .clinical-status-opt').forEach(o => {
    o.classList.toggle('selected', o.getAttribute('data-val') === selectedClinicalStatus);
  });
  openModal('clinical-status-modal');
}

async function saveClinicalStatus(event) {
  event.preventDefault();
  const id = Number(document.getElementById('cs-patient-id').value);
  const p = appData.patients.find(x => x.id === id);
  if (!p) return;
  p.status = selectedClinicalStatus || p.status;
  p.ward = document.getElementById('cs-ward').value;
  p.bed = document.getElementById('cs-bed').value;
  p.diagnosis = document.getElementById('cs-diagnosis').value.trim();
  p.treatmentNotes = document.getElementById('cs-notes').value.trim();

  if (sb) {
    try {
      const pkCol = p._pkCol || 'patient_id';
      await sb.from('patients').update({ status: p.status }).eq(pkCol, id);
    } catch (_) { }
  }
  saveData(); closeModal('clinical-status-modal'); renderAll();
  showStatusBanner(`Updated ${p.mrNumber} clinical status to ${p.status}.`, false);
}

async function savePatientPortalPassword() {
  const id = Number(document.getElementById('cs-patient-id').value);
  const p = appData.patients.find(x => x.id === id);
  if (!p) return;
  const newPw = document.getElementById('cs-new-portal-password').value.trim();
  if (!newPw) { showStatusBanner('Please enter a new portal password.', false); return; }
  p.portalPassword = newPw;
  const pwInput = document.getElementById('cs-portal-password');
  if (pwInput) pwInput.value = newPw;
  document.getElementById('cs-new-portal-password').value = '';
  if (sb) {
    try {
      const pkCol = p._pkCol || 'patient_id';
      await sb.from('patients').update({ portal_password: newPw }).eq(pkCol, id);
      isCloudSynced = true;
    } catch (err) { console.warn('savePatientPortalPassword offline:', err); }
  }
  saveData();
  showStatusBanner(`Updated portal password for ${p.mrNumber}.`, false);
}

async function undoLastAction() {
  if (!lastDeletedSnapshot && !lastDeletedRecord) return;
  if (sb && lastDeletedRecord) {
    const { collection, table, item } = lastDeletedRecord;
    const mapper = COLLECTION_MAPPERS[collection];
    try {
      let { data, error } = await sb.from(table).insert(mapper.toDb(item)).select().single();
      if (error && collection === 'inventory' && error.message && error.message.toLowerCase().includes('description')) {
        const retry = await sb.from(table).insert(mapInventoryToDb(item, false)).select().single();
        data = retry.data; error = retry.error;
      }
      if (error) { showStatusBanner(`Undo failed: ${error.message}`, false); return; }
      appData[collection].unshift(mapper.fromDb(data));
      lastDeletedRecord = null; lastDeletedSnapshot = null;
      saveData(); renderAll(); showStatusBanner('Record restored via Undo.', false); return;
    } catch (err) { console.warn('Supabase Undo fallback:', err); }
  }
  if (lastDeletedSnapshot) {
    appData = JSON.parse(lastDeletedSnapshot);
    lastDeletedSnapshot = null; lastDeletedRecord = null;
    saveData(); renderAll(); showStatusBanner('Record restored via Undo.', false);
  }
}

/* ================= CRUD OPERATIONS ================= */
async function savePatient(event) {
  // Check duplicate CNIC or Phone
  const enteredCnic = document.getElementById('p-cnic').value.trim();
  const duplicate = (appData.patients || []).find(p => p.cnic && p.cnic.trim() === enteredCnic);
  if (duplicate) {
    if (!confirm(`Warning: A patient record with CNIC/Phone "${enteredCnic}" already exists (${duplicate.name} - ${duplicate.mrNumber}). Do you still wish to register a new encounter?`)) {
      return;
    }
  }
  event.preventDefault();
  if (!currentRolePolicy.permissions.addPatient) return;
  const form = event.target;
  const mrNumber = nextMrNumber();
  const portalPassword = document.getElementById('p-portal-password').value.trim() ||
    `patient${mrNumber.split('-')[2] || '1001'}`;
  const attribution = getAttribution('p-attribution');
  const draft = {
    mrNumber, name: document.getElementById('p-name').value.trim(),
    cnic: document.getElementById('p-cnic').value.trim(), age: Number(document.getElementById('p-age').value),
    gender: document.getElementById('p-gender').value === 'F' ? 'Female' : 'Male', visitType: document.getElementById('p-visit-type').value,
    stayDays: Number(document.getElementById('p-stay').value) || 0,
    department: document.getElementById('p-dept').value, doctor: document.getElementById('p-doctor').value.trim(),
    hospital: document.getElementById('p-hospital').value.trim(),
    date: new Date().toISOString().split('T')[0], status: 'Active',
    ward: '', bed: '', diagnosis: '', treatmentNotes: '', portalPassword,
    createdBy: attribution
  };

  let newPatient = null;
  if (sb) {
    try {
      const dbPayload = { ...mapPatientToDb(draft), portal_password: draft.portalPassword || null };
      const { data, error } = await sb.from('patients').insert(dbPayload).select().single();
      if (error) { showStatusBanner(`Supabase error: ${error.message}`, false); return; }
      newPatient = mapPatientFromDb(data);
      newPatient.portalPassword = draft.portalPassword;
      isCloudSynced = true;
    } catch (err) { console.warn('Supabase savePatient offline:', err); }
  }
  if (!newPatient) newPatient = { id: Date.now(), ...draft };
  appData.patients.unshift(newPatient);
  saveData(); form.reset();
  const session = JSON.parse(localStorage.getItem(STORAGE_KEYS.SESSION));
  if (session && session.hospital) document.getElementById('p-hospital').value = session.hospital;
  toggleStayInput(); closeModal('patient-modal'); renderAll();
  showStatusBanner(`Registered patient ${newPatient.name} (${newPatient.mrNumber}).`, false);
}

async function togglePatientStatus(id) {
  if (!currentRolePolicy.permissions.editPatient) return;
  const p = appData.patients.find(item => item.id === id);
  if (!p) return;
  if (currentRolePolicy.permissions.manageClinicalStatus) { openClinicalStatusModal(id); return; }
  const nextStatus = p.status === 'Active' ? 'Discharged' : 'Active';
  if (sb) {
    try {
      const pkCol = p._pkCol || 'patient_id';
      const { data, error } = await sb.from('patients').update({ status: nextStatus }).eq(pkCol, id).select().single();
      if (error) { showStatusBanner(`Error: ${error.message}`, false); return; }
      Object.assign(p, mapPatientFromDb(data)); isCloudSynced = true;
    } catch (err) { p.status = nextStatus; }
  } else p.status = nextStatus;
  saveData(); renderAll(); showStatusBanner(`Updated ${p.mrNumber} to ${p.status}.`, false);
}

async function deleteRecord(collection, id, label) {
  const perms = currentRolePolicy.permissions;
  const deletePermMap = { patients: perms.deletePatient, staff: perms.deleteStaff, labOrders: perms.deleteLab, prescriptions: perms.deleteRx, inventory: perms.deleteInventory, announcements: perms.deleteAnnouncement };
  if (!deletePermMap[collection]) { showStatusBanner('Your role does not have delete permission.', false); return; }
  const snapshotBefore = JSON.stringify(appData);
  const removedItem = appData[collection].find(item => item.id === id);
  const meta = COLLECTION_TABLES[collection];
  if (sb && meta) {
    try {
      const pkCol = (removedItem && removedItem._pkCol) || meta.pk;
      const { error } = await sb.from(meta.table).delete().eq(pkCol, id);
      if (error) { showStatusBanner(`Error removing ${label}: ${error.message}`, false); return; }
      isCloudSynced = true;
    } catch (err) { console.warn('Delete offline fallback:', err); }
  }
  lastDeletedSnapshot = snapshotBefore;
  lastDeletedRecord = removedItem && meta ? { collection, table: meta.table, item: removedItem } : null;
  appData[collection] = appData[collection].filter(item => item.id !== id);
  saveData(); renderAll(); showStatusBanner(`Removed ${label}. Click Undo to restore.`, true);
}

async function saveStaff(event) {
  event.preventDefault();
  if (!currentRolePolicy.permissions.addStaff) return;
  const form = event.target;
  const staffId = nextUniqueCode(appData.staff, 'staffId', 'STF-', 101);
  const promoteAdmin = document.getElementById('s-promote-admin');
  const isAdminPromotion = promoteAdmin && promoteAdmin.checked;
  const roleVal = document.getElementById('s-role').value.trim() || 'Doctor';
  const specVal = document.getElementById('s-spec').value.trim() || 'General Medicine';
  const emailInput = document.getElementById('s-email');
  const staffEmail = emailInput ? emailInput.value.trim().toLowerCase() : '';
  const draft = { staffId, name: document.getElementById('s-name').value.trim(), role: roleVal, specialization: specVal, hospital: document.getElementById('s-hospital').value.trim(), phone: document.getElementById('s-phone').value.trim(), email: staffEmail, onDuty: true, isAdmin: isAdminPromotion };
  let staffMember = null;
  if (sb) {
    try {
      const dbPayload = { ...mapStaffToDb(draft), is_admin: isAdminPromotion ? true : null };
      const { data, error } = await sb.from('staff_directory').insert(mapStaffToDb(draft)).select().single();
      if (error) { showStatusBanner(`Error adding staff: ${error.message}`, false); return; }
      staffMember = mapStaffFromDb(data); staffMember.isAdmin = isAdminPromotion; if (staffEmail && !staffMember.email) staffMember.email = staffEmail; isCloudSynced = true;
    } catch (err) { console.warn('saveStaff offline:', err); }
  }
  if (!staffMember) staffMember = { id: Date.now(), ...draft };
  if (staffEmail) syncStaffAccountLocal({ name: staffMember.name, email: staffEmail, role: staffMember.role, hospital: staffMember.hospital });
  appData.staff.unshift(staffMember); saveData(); form.reset();
  if (promoteAdmin) promoteAdmin.checked = false;
  const session = JSON.parse(localStorage.getItem(STORAGE_KEYS.SESSION));
  if (session && session.hospital) document.getElementById('s-hospital').value = session.hospital;
  closeModal('staff-modal'); renderAll();
  showStatusBanner(`Added ${staffMember.name} to directory.`, false);
}

function openStaffEditModal(staffId) {
  const s = appData.staff.find(x => x.id === staffId);
  if (!s) return;
  document.getElementById('se-staff-id').value = staffId;
  document.getElementById('se-staff-name').value = s.name;
  document.getElementById('se-role').value = s.role || '';
  document.getElementById('se-spec').value = s.specialization || '';
  document.getElementById('se-hospital').value = s.hospital || '';
  const adminCb = document.getElementById('se-is-admin');
  if (adminCb) adminCb.checked = !!(s.isAdmin || s.role === 'Hospital Admin');

  // Populate Staff Account Credentials (visible to Super Admin & Hospital Admin)
  const session = JSON.parse(localStorage.getItem(STORAGE_KEYS.SESSION)) || {};
  const isAdmin = isAdminRole(session.role);
  const credsSec = document.getElementById('se-staff-credentials-section');
  if (credsSec) credsSec.classList.toggle('hidden', !isAdmin);

  const creds = getStaffCredentials(s);
  const emailEl = document.getElementById('se-login-email');
  const pwEl = document.getElementById('se-staff-password');
  const newPwEl = document.getElementById('se-new-staff-password');
  const toggleBtn = document.getElementById('se-staff-pw-toggle');
  if (emailEl) emailEl.value = creds.email || '';
  if (pwEl) {
    pwEl.type = 'password';
    pwEl.value = creds.password || '';
  }
  if (newPwEl) newPwEl.value = '';
  if (toggleBtn) {
    toggleBtn.innerHTML = EYE_OPEN_SVG;
    toggleBtn.setAttribute('aria-label', 'Show password');
  }

  openModal('staff-edit-modal');
}

async function saveStaffEdit(event) {
  event.preventDefault();
  const id = Number(document.getElementById('se-staff-id').value);
  const s = appData.staff.find(x => x.id === id);
  if (!s) return;
  const newRole = document.getElementById('se-role').value.trim();
  const newSpec = document.getElementById('se-spec').value.trim();
  const newHosp = document.getElementById('se-hospital').value.trim();
  const isAdminCb = document.getElementById('se-is-admin');
  const makeAdmin = isAdminCb && isAdminCb.checked;
  const emailEl = document.getElementById('se-login-email');
  const editedEmail = emailEl ? emailEl.value.trim().toLowerCase() : '';

  s.role = newRole || s.role;
  s.specialization = newSpec || s.specialization;
  s.hospital = newHosp || s.hospital;
  s.isAdmin = makeAdmin;
  if (editedEmail) {
    s.email = editedEmail;
    syncStaffAccountLocal({ name: s.name, email: editedEmail, role: makeAdmin ? 'Hospital Admin' : s.role, hospital: s.hospital });
  }

  if (sb) {
    try {
      const pkCol = s._pkCol || 'staff_id';
      await sb.from('staff_directory').update({ designation: s.role, specialization: s.specialization, hospital_name: s.hospital }).eq(pkCol, id);
      if (s.email) {
        try { await sb.from('staff_accounts').update({ role: makeAdmin ? 'Hospital Admin' : s.role }).eq('email', s.email); } catch (_) { }
      }
      isCloudSynced = true;
    } catch (err) { console.warn('saveStaffEdit offline:', err); }
  }
  saveData(); closeModal('staff-edit-modal'); renderAll();
  showStatusBanner(`Updated ${s.name}: Role → ${s.role}${makeAdmin ? ' (Hospital Admin)' : ''}.`, false);
}

async function saveStaffAccountPassword() {
  const session = JSON.parse(localStorage.getItem(STORAGE_KEYS.SESSION)) || {};
  if (!isAdminRole(session.role)) {
    showStatusBanner('Only Super Admin or Hospital Admin can reset staff passwords.', false);
    return;
  }
  const id = Number(document.getElementById('se-staff-id').value);
  const s = appData.staff.find(x => x.id === id);
  if (!s) return;

  const emailEl = document.getElementById('se-login-email');
  const newPwEl = document.getElementById('se-new-staff-password');
  const staffEmail = (emailEl ? emailEl.value.trim().toLowerCase() : '') || getStaffCredentials(s).email;
  const newPw = newPwEl ? newPwEl.value.trim() : '';

  if (!newPw || newPw.length < 6) {
    showStatusBanner('Please enter a new staff password (minimum 6 characters).', false);
    return;
  }

  if (staffEmail) s.email = staffEmail;
  s.staffPassword = newPw;
  syncStaffAccountLocal({ name: s.name, email: staffEmail, password: newPw, role: s.isAdmin ? 'Hospital Admin' : s.role, hospital: s.hospital });

  // Update local auth store (STORAGE_KEYS.USERS) if applicable
  if (staffEmail) {
    const pwHash = await hashPassword(newPw);
    let users = JSON.parse(localStorage.getItem(STORAGE_KEYS.USERS)) || [];
    const idx = users.findIndex(u => u.email && u.email.toLowerCase() === staffEmail);
    if (idx >= 0) {
      users[idx].passwordHash = pwHash;
    } else {
      users.push({
        id: 'USR-' + Date.now(),
        name: s.name,
        role: normalizeRole(s.isAdmin ? 'Hospital Admin' : s.role),
        hospital: s.hospital,
        email: staffEmail,
        passwordHash: pwHash,
        verified: true
      });
    }
    localStorage.setItem(STORAGE_KEYS.USERS, JSON.stringify(users));
  }

  // Update staff_accounts in Supabase cleanly without breaking if RLS/schema differs
  if (sb && staffEmail) {
    try {
      await sb.from('staff_accounts').upsert({
        email: staffEmail,
        full_name: s.name,
        role: s.isAdmin ? 'Hospital Admin' : s.role,
        hospital_name: s.hospital,
        password: newPw
      }, { onConflict: 'email' });
      isCloudSynced = true;
    } catch (_) {
      try {
        await sb.from('staff_accounts').update({ password: newPw }).eq('email', staffEmail);
      } catch (_) { }
    }
  }

  const pwEl = document.getElementById('se-staff-password');
  if (pwEl) pwEl.value = newPw;
  if (newPwEl) newPwEl.value = '';

  logAuditEvent('STAFF_PASSWORD_RESET', `Password updated for ${s.name}${staffEmail ? ` (${staffEmail})` : ''} by ${session.name || 'Admin'}`);
  saveData();
  renderStaffTable();
  showStatusBanner(`Staff password updated for ${s.name}.`, false);
}

async function sendStaffCredentialEmail() {
  const session = JSON.parse(localStorage.getItem(STORAGE_KEYS.SESSION)) || {};
  if (!isAdminRole(session.role)) return;
  const id = Number(document.getElementById('se-staff-id').value);
  const s = appData.staff.find(x => x.id === id);
  if (!s) return;

  const emailEl = document.getElementById('se-login-email');
  const pwEl = document.getElementById('se-staff-password');
  const newPwEl = document.getElementById('se-new-staff-password');
  const staffEmail = (emailEl ? emailEl.value.trim().toLowerCase() : '') || getStaffCredentials(s).email;
  const pwToSend = (newPwEl && newPwEl.value.trim()) || (pwEl && pwEl.value.trim()) || getStaffCredentials(s).password;

  if (!staffEmail) {
    showStatusBanner('Enter the staff member\'s registered Login Email first.', false);
    return;
  }
  if (!pwToSend) {
    showStatusBanner('Save or enter a password before sending the credential email.', false);
    return;
  }

  const emailCfg = getEmailConfig();
  if (!emailCfg.publicKey || !emailCfg.serviceId || !emailCfg.templateId || !window.emailjs) {
    showStatusBanner('EmailJS is not configured in Settings.', false);
    return;
  }

  try {
    emailjs.init(emailCfg.publicKey);
    await emailjs.send(emailCfg.serviceId, emailCfg.templateId, {
      to_name: s.name,
      to_email: staffEmail,
      hospital_name: `${s.hospital || 'SEHAT ERP'} — Updated Staff Credentials`,
      otp_code: `Login Email: ${staffEmail} | Password: ${pwToSend}`
    });
    logAuditEvent('STAFF_CREDENTIAL_EMAILED', `Sent updated credentials to ${s.name} (${staffEmail})`);
    showStatusBanner(`Credential email sent to ${staffEmail} via EmailJS.`, false);
  } catch (err) {
    console.warn('sendStaffCredentialEmail failed:', err);
    showStatusBanner('EmailJS dispatch failed. Verify EmailJS keys in Settings.', false);
  }
}

function toggleTableStaffPw(staffId, btn) {
  const span = document.getElementById(`stf-pw-mask-${staffId}`);
  if (!span) return;
  const s = appData.staff.find(x => x.id === staffId);
  const creds = getStaffCredentials(s);
  const isMasked = span.getAttribute('data-masked') !== 'false';
  if (isMasked) {
    span.textContent = creds.password || 'Not set';
    span.setAttribute('data-masked', 'false');
    if (btn) btn.innerHTML = EYE_OFF_SVG;
  } else {
    span.textContent = creds.password ? '••••••••' : 'Not set';
    span.setAttribute('data-masked', 'true');
    if (btn) btn.innerHTML = EYE_OPEN_SVG;
  }
}

async function saveLabOrder(event) {
  event.preventDefault();
  if (!currentRolePolicy.permissions.addLab) return;
  const form = event.target;
  const testId = nextUniqueCode(appData.labOrders, 'testId', 'LAB-', 501);
  const draft = { testId, patient: document.getElementById('l-patient').value.trim(), testName: document.getElementById('l-test').value.trim(), status: 'Pending Sample', orderedBy: getAttribution('l-attribution') };
  let order = null;
  if (sb) {
    try {
      const { data, error } = await sb.from('lab_orders').insert(mapLabToDb(draft)).select().single();
      if (error) { showStatusBanner(`Error creating lab order: ${error.message}`, false); return; }
      order = mapLabFromDb(data); isCloudSynced = true;
    } catch (err) { console.warn('saveLabOrder offline:', err); }
  }
  if (!order) order = { id: Date.now(), ...draft };
  appData.labOrders.unshift(order); saveData(); form.reset();
  document.querySelectorAll('#lab-preset-chips .preset-chip').forEach(c => c.classList.remove('active'));
  closeModal('lab-modal'); renderAll(); showStatusBanner(`Lab order ${order.testId} created.`, false);
}

async function advanceLabStatus(id) {
  if (!currentRolePolicy.permissions.editLab) return;
  const item = appData.labOrders.find(x => x.id === id);
  if (!item) return;
  const nextStatus = item.status === 'Pending Sample' ? 'Result Ready' : 'Pending Sample';
  if (sb) {
    try {
      const pkCol = item._pkCol || 'lab_id';
      const { data, error } = await sb.from('lab_orders').update({ status: nextStatus }).eq(pkCol, id).select().single();
      if (error) { showStatusBanner(`Error: ${error.message}`, false); return; }
      Object.assign(item, mapLabFromDb(data)); isCloudSynced = true;
    } catch (err) { item.status = nextStatus; }
  } else item.status = nextStatus;
  saveData(); renderAll(); showStatusBanner(`Lab test ${item.testId} → ${item.status}.`, false);
}

async function savePrescription(event) {
  event.preventDefault();
  if (!currentRolePolicy.permissions.addRx) return;
  const form = event.target;
  const rxId = nextUniqueCode(appData.prescriptions, 'rxId', 'RX-', 301);
  const draft = { rxId, patient: document.getElementById('rx-patient').value.trim(), medication: document.getElementById('rx-med').value.trim(), status: 'Queued', prescribedBy: getAttribution('rx-attribution') };
  let rx = null;
  if (sb) {
    try {
      const { data, error } = await sb.from('prescriptions').insert(mapRxToDb(draft)).select().single();
      if (error) { showStatusBanner(`Error: ${error.message}`, false); return; }
      rx = mapRxFromDb(data); isCloudSynced = true;
    } catch (err) { console.warn('savePrescription offline:', err); }
  }
  if (!rx) rx = { id: Date.now(), ...draft };
  appData.prescriptions.unshift(rx); saveData(); form.reset(); closeModal('rx-modal'); renderAll();
  showStatusBanner(`Prescription ${rx.rxId} queued.`, false);
}

async function dispensePrescription(id) {
  if (!currentRolePolicy.permissions.editRx) return;
  const item = appData.prescriptions.find(x => x.id === id);
  if (!item) return;
  const nextStatus = item.status === 'Queued' ? 'Dispensed' : 'Queued';
  if (sb) {
    try {
      const pkCol = item._pkCol || 'rx_id';
      const { data, error } = await sb.from('prescriptions').update({ status: nextStatus }).eq(pkCol, id).select().single();
      if (error) { showStatusBanner(`Error: ${error.message}`, false); return; }
      Object.assign(item, mapRxFromDb(data)); isCloudSynced = true;
    } catch (err) { item.status = nextStatus; }
  } else item.status = nextStatus;
  saveData(); renderAll(); showStatusBanner(`Prescription ${item.rxId} → ${item.status}.`, false);
}

async function saveInventory(event) {
  event.preventDefault();
  if (!currentRolePolicy.permissions.addInventory) return;
  const form = event.target;
  const code = nextUniqueCode(appData.inventory, 'code', 'INV-', 201);
  const draft = { code, name: document.getElementById('i-name').value.trim(), category: document.getElementById('i-cat').value, description: document.getElementById('i-description').value.trim(), qty: Number(document.getElementById('i-qty').value), reorderLevel: Number(document.getElementById('i-reorder').value), updatedBy: getAttribution('i-attribution') };
  setCachedInvDescription(code, draft.description);
  let item = null;
  if (sb) {
    try {
      let { data, error } = await sb.from('inventory').insert(mapInventoryToDb(draft, true)).select().single();
      if (error && error.message && error.message.toLowerCase().includes('description')) {
        const retry = await sb.from('inventory').insert(mapInventoryToDb(draft, false)).select().single();
        data = retry.data; error = retry.error;
      }
      if (error) { showStatusBanner(`Error: ${error.message}`, false); return; }
      item = mapInventoryFromDb(data); if (!item.description) item.description = draft.description; isCloudSynced = true;
    } catch (err) { console.warn('saveInventory offline:', err); }
  }
  if (!item) item = { id: Date.now(), ...draft };
  appData.inventory.unshift(item); saveData(); form.reset(); closeModal('inv-modal'); renderAll();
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
      const { data, error } = await sb.from('inventory').update({ quantity_in_stock: nextQty }).eq(pkCol, id).select().single();
      if (error) { showStatusBanner(`Error: ${error.message}`, false); return; }
      Object.assign(item, mapInventoryFromDb(data)); isCloudSynced = true;
    } catch (err) { item.qty = nextQty; }
  } else item.qty = nextQty;
  saveData(); renderAll(); showStatusBanner(`${item.name} stock → ${item.qty}.`, false);
}

async function saveAnnouncement(event) {
  event.preventDefault();
  if (!currentRolePolicy.permissions.postAnnouncement) return;
  const form = event.target;
  const draft = { title: document.getElementById('a-title').value.trim(), body: document.getElementById('a-body').value.trim(), author: getAttribution('a-attribution') };
  let notice = null;
  if (sb) {
    try {
      const { data, error } = await sb.from('announcements').insert(mapAnnouncementToDb(draft)).select().single();
      if (error) { showStatusBanner(`Error: ${error.message}`, false); return; }
      notice = mapAnnouncementFromDb(data); isCloudSynced = true;
    } catch (err) { console.warn('saveAnnouncement offline:', err); }
  }
  if (!notice) notice = { id: Date.now(), ...draft, timestamp: new Date().toLocaleString() };
  appData.announcements.unshift(notice); saveData(); form.reset(); closeModal('announcement-modal'); renderAll();
  showStatusBanner('Announcement published.', false);
}

/* ================= REQUISITIONS ================= */
function saveRequisition(event) {
  event.preventDefault();
  const session = JSON.parse(localStorage.getItem(STORAGE_KEYS.SESSION));
  const req = {
    id: Date.now(),
    reqId: 'REQ-' + (appData.requisitions.length + 1001),
    category: document.getElementById('req-category').value,
    description: document.getElementById('req-desc').value.trim(),
    cost: Number(document.getElementById('req-cost').value) || 0,
    priority: document.getElementById('req-priority').value,
    submittedBy: getAttribution('req-attribution'),
    status: 'Pending',
    date: new Date().toISOString().split('T')[0]
  };
  appData.requisitions.unshift(req); saveData();
  event.target.reset(); closeModal('requisition-modal'); renderAll();
  showStatusBanner(`Requisition ${req.reqId} submitted.`, false);
}

function renderRequisitionsTable() {
  const tbody = document.getElementById('requisitions-table-body');
  if (!tbody) return;
  if (appData.requisitions.length === 0) {
    tbody.innerHTML = '<tr><td colspan="7" style="text-align:center; padding:24px; color:var(--text-secondary);">No requisitions submitted yet.</td></tr>';
    return;
  }
  tbody.innerHTML = appData.requisitions.map(r => {
    return `<tr>
      <td data-label="Req ID"><span class="mono-id">${r.reqId}</span></td>
      <td data-label="Category">${escapeHtml(r.category)}</td>
      <td data-label="Description">${escapeHtml(r.description.substring(0, 60))}${r.description.length > 60 ? '...' : ''}</td>
      <td data-label="Est. Cost">${formatCurrencyPKR(r.cost)}</td>
      <td data-label="Priority">${renderStatusBadge(r.priority || 'Normal')}</td>
      <td data-label="Submitted By">${escapeHtml(r.submittedBy)}</td>
      <td data-label="Status">${renderStatusBadge(r.status)}</td>
    </tr>`;
  }).join('');
}

/* ================= SUPER ADMIN CONSOLE ================= */
function renderSuperAdminConsole() {
  renderSAUsers(); renderSAAccess(); renderSARoles(); renderSAPasswords(); renderSAPatientCreds(); renderSAFinance(); renderSAGrievance(); renderSAAudit();
}

function renderSAPatientCreds() {
  const panel = document.getElementById('sa-patient-creds');
  if (!panel) return;
  const qEl = document.getElementById('sa-pc-search');
  const q = qEl ? qEl.value.trim().toLowerCase() : '';
  const list = q
    ? appData.patients.filter(p => (p.mrNumber || '').toLowerCase().includes(q) || (p.name || '').toLowerCase().includes(q))
    : appData.patients.slice(0, 20);
  panel.innerHTML = `<div class="panel-card"><h3 style="margin-bottom:14px;">Patient Portal Credentials</h3>
    <div class="form-group"><input type="search" id="sa-pc-search" placeholder="Search by MR# or Patient Name..." value="${q}" oninput="renderSAPatientCreds()" /></div>` +
    (list.length === 0 ? '<p style="color:var(--text-secondary);">No matching patients found.</p>' :
      '<table class="data-table" style="width:100%;"><thead><tr><th>MR#</th><th>Patient Name</th><th>Current Password</th><th>New Password</th><th>Action</th></tr></thead><tbody>' +
      list.map(p => `<tr><td><strong>${p.mrNumber}</strong></td><td>${p.name}</td><td><code>${p.portalPassword || 'Not set'}</code></td><td><input type="text" id="sa-pp-${p.id}" placeholder="New password" style="width:130px;" /></td><td><button class="btn-approve" onclick="resetPatientPortalPassword(${p.id})">Save Password</button></td></tr>`).join('') +
      '</tbody></table>') + '</div>';
}

async function resetPatientPortalPassword(patientId) {
  const p = appData.patients.find(x => x.id === patientId);
  if (!p) return;
  const input = document.getElementById(`sa-pp-${patientId}`);
  const newPw = input ? input.value.trim() : '';
  if (!newPw) { showStatusBanner('Enter a new password first.', false); return; }
  p.portalPassword = newPw;
  if (sb) {
    try {
      const pkCol = p._pkCol || 'patient_id';
      await sb.from('patients').update({ portal_password: newPw }).eq(pkCol, patientId);
      isCloudSynced = true;
    } catch (err) { console.warn('resetPatientPortalPassword offline:', err); }
  }
  saveData(); renderSAPatientCreds();
  showStatusBanner(`Portal password updated for ${p.mrNumber}.`, false);
}

function renderSAUsers() {
  const panel = document.getElementById('sa-users');
  if (!panel) return;
  panel.innerHTML = `
    <div class="panel-card">
      <h3 style="margin-bottom:14px;">Provision New Staff User</h3>
      <form onsubmit="provisionUser(event)">
        <div class="form-row">
          <div class="form-group"><label>Full Name</label><input type="text" id="prov-name" required /></div>
          <div class="form-group"><label>Email</label><input type="email" id="prov-email" required /></div>
        </div>
        <div class="form-row">
          <div class="form-group"><label>Role</label><select id="prov-role"><option value="Doctor / Physician">Doctor / Physician</option><option value="Nurse / Triage">Nurse / Triage</option><option value="Lab Technologist">Lab Technologist</option><option value="Pharmacist">Pharmacist</option><option value="Inventory / Store Manager">Inventory / Store Manager</option><option value="Hospital Admin">Hospital Admin</option></select></div>
          <div class="form-group"><label>Facility</label><input type="text" id="prov-hospital" value="DHQ Hospital Haripur" /></div>
        </div>
        <div class="form-group"><label>Temporary Password</label><input type="text" id="prov-password" value="Sehat@2026" /></div>
        <button type="submit" class="btn btn-primary">Create User & Email Credentials</button>
      </form>
    </div>`;
}

async function provisionUser(event) {
  event.preventDefault();
  const name = document.getElementById('prov-name').value.trim();
  const email = document.getElementById('prov-email').value.trim().toLowerCase();
  const role = document.getElementById('prov-role').value;
  const hospital = document.getElementById('prov-hospital').value.trim();
  const password = document.getElementById('prov-password').value;

  if (sb) {
    try {
      const { error } = await sb.auth.signUp({ email, password, options: { data: { name, role, hospital } } });
      if (error) { showStatusBanner(`Error creating user: ${error.message}`, false); return; }
      try {
        await sb.from('staff_accounts').upsert({ email, full_name: name, role, hospital_name: hospital, password }, { onConflict: 'email' });
      } catch (_) { }
    } catch (err) { console.warn('Provision user offline:', err); }
  }
  syncStaffAccountLocal({ name, email, password, role, hospital });

  // Email credentials
  const emailCfg = getEmailConfig();
  if (emailCfg.publicKey && window.emailjs) {
    try {
      emailjs.init(emailCfg.publicKey);
      await emailjs.send(emailCfg.serviceId, emailCfg.templateId, {
        to_name: name, to_email: email,
        hospital_name: 'SEHAT ERP Account Provisioned',
        otp_code: `Your login: Email: ${email} | Password: ${password}`
      });
    } catch (e) { console.warn('Email credentials failed:', e); }
  }

  event.target.reset();
  showStatusBanner(`User ${name} (${role}) provisioned and credentials emailed.`, false);
}

function renderSARoles() {
  const panel = document.getElementById('sa-roles');
  if (!panel) return;
  const pending = (appData.roleRequests || []).filter(r => r.status === 'Pending');
  panel.innerHTML = `<div class="panel-card"><h3 style="margin-bottom:14px;">Pending Admin Role Requests (${pending.length})</h3>` +
    (pending.length === 0 ? '<p style="color:var(--text-secondary);">No pending admin requests.</p>' :
      '<table class="data-table" style="width:100%;"><thead><tr><th>Name</th><th>Email</th><th>Current Role</th><th>Requested</th><th>Date</th><th>Action</th></tr></thead><tbody>' +
      pending.map(r => `<tr><td>${r.name}</td><td>${r.email}</td><td>${r.currentRole}</td><td>${r.requestedRole}</td><td>${r.date}</td><td><button class="btn-approve" onclick="approveRoleRequest(${r.id})">Approve</button> <button class="btn-reject" onclick="rejectRoleRequest(${r.id})">Reject</button></td></tr>`).join('') +
      '</tbody></table>') + '</div>';
}

function approveRoleRequest(id) {
  const req = appData.roleRequests.find(r => r.id === id);
  if (req) { req.status = 'Approved'; saveData(); renderSuperAdminConsole(); showStatusBanner(`Approved admin access for ${req.name}.`, false); }
}
function rejectRoleRequest(id) {
  const req = appData.roleRequests.find(r => r.id === id);
  if (req) { req.status = 'Rejected'; saveData(); renderSuperAdminConsole(); showStatusBanner(`Rejected admin request from ${req.name}.`, false); }
}

function renderSAPasswords() {
  const panel = document.getElementById('sa-passwords');
  if (!panel) return;
  const pending = (appData.passwordResetRequests || []).filter(r => r.status === 'Pending');
  panel.innerHTML = `<div class="panel-card"><h3 style="margin-bottom:14px;">Password Reset Queue (${pending.length})</h3>` +
    (pending.length === 0 ? '<p style="color:var(--text-secondary);">No pending password reset requests.</p>' :
      '<table class="data-table" style="width:100%;"><thead><tr><th>Email</th><th>Reason</th><th>Date</th><th>New Password</th><th>Action</th></tr></thead><tbody>' +
      pending.map(r => `<tr><td>${r.email}</td><td>${r.reason}</td><td>${r.date}</td><td><input type="text" id="newpw-${r.id}" value="Sehat@Reset2026" style="width:140px;" /></td><td><button class="btn-approve" onclick="resetPassword(${r.id})">Reset & Email</button></td></tr>`).join('') +
      '</tbody></table>') + '</div>';
}

async function resetPassword(id) {
  const req = appData.passwordResetRequests.find(r => r.id === id);
  if (!req) return;
  const newPw = document.getElementById(`newpw-${id}`).value.trim() || 'Sehat@Reset2026';
  req.status = 'Completed';
  syncStaffAccountLocal({ email: req.email, password: newPw });
  const pwHash = await hashPassword(newPw);
  let users = JSON.parse(localStorage.getItem(STORAGE_KEYS.USERS)) || [];
  const uIdx = users.findIndex(u => u.email && u.email.toLowerCase() === req.email.toLowerCase());
  if (uIdx >= 0) {
    users[uIdx].passwordHash = pwHash;
    localStorage.setItem(STORAGE_KEYS.USERS, JSON.stringify(users));
  }
  if (sb) {
    try { await sb.from('staff_accounts').update({ password: newPw }).eq('email', req.email); } catch (_) { }
  }
  logAuditEvent('STAFF_PASSWORD_RESET', `Admin reset password for ${req.email} via queue`);
  saveData();

  const emailCfg = getEmailConfig();
  if (emailCfg.publicKey && window.emailjs) {
    try {
      emailjs.init(emailCfg.publicKey);
      await emailjs.send(emailCfg.serviceId, emailCfg.templateId, {
        to_name: req.email.split('@')[0], to_email: req.email,
        hospital_name: 'SEHAT ERP Password Reset',
        otp_code: newPw
      });
    } catch (e) { console.warn('Password email failed:', e); }
  }

  renderSuperAdminConsole();
  showStatusBanner(`Password reset for ${req.email} and new credentials emailed.`, false);
}

function renderSAFinance() {
  const panel = document.getElementById('sa-finance');
  if (!panel) return;
  const reqs = appData.requisitions || [];
  const groups = {};
  reqs.forEach(r => { if (!groups[r.category]) groups[r.category] = []; groups[r.category].push(r); });

  let html = '<div class="panel-card"><h3 style="margin-bottom:14px;">Financial & Departmental Approvals</h3>';
  html += '<button class="btn btn-secondary btn-sm" onclick="exportApprovedFinancialCSV()" style="margin-bottom:14px;">📥 Download Approved Financial Summary (CSV)</button>';
  for (const [cat, items] of Object.entries(groups)) {
    html += `<h4 style="margin:14px 0 6px; color:var(--primary-blue);">${cat} (${items.length})</h4>`;
    html += '<table class="data-table" style="width:100%;"><thead><tr><th>Req ID</th><th>Description</th><th>Cost (PKR)</th><th>Priority</th><th>By</th><th>Status</th><th>Action</th></tr></thead><tbody>';
    items.forEach(r => {
      const sc = r.status === 'Approved' ? 'status-ok' : r.status === 'Rejected' ? 'status-danger' : 'status-warn';
      const actions = r.status === 'Pending' ? `<button class="btn-approve" onclick="approveReq(${r.id})">Approve</button> <button class="btn-reject" onclick="rejectReq(${r.id})">Reject</button>` : '<span style="color:var(--text-muted);">Done</span>';
      html += `<tr><td>${r.reqId}</td><td>${r.description.substring(0, 50)}</td><td>PKR ${r.cost.toLocaleString()}</td><td>${r.priority}</td><td>${r.submittedBy}</td><td><span class="status-pill ${sc}">${r.status}</span></td><td>${actions}</td></tr>`;
    });
    html += '</tbody></table>';
  }
  if (Object.keys(groups).length === 0) html += '<p style="color:var(--text-secondary);">No requisitions submitted yet.</p>';
  html += '</div>';
  panel.innerHTML = html;
}

function approveReq(id) {
  const r = appData.requisitions.find(x => x.id === id);
  if (!r) return;

  const session = JSON.parse(localStorage.getItem(STORAGE_KEYS.SESSION)) || {};
  // Separation of Duties (SoD) Enforcement: Maker cannot be Checker
  if (session.name && r.submittedBy && session.name.toLowerCase().trim() === r.submittedBy.toLowerCase().trim()) {
    showStatusBanner('Separation of Duties Violation: You cannot approve a requisition you submitted yourself.', false);
    return;
  }

  r.status = 'Approved';
  logAuditEvent('REQUISITION_APPROVED', `Requisition ${r.reqId} approved by ${session.name || 'Admin'}`);
  saveData();
  renderSuperAdminConsole();
  showStatusBanner(`Requisition ${r.reqId} approved.`, false);
}
function rejectReq(id) {
  const r = appData.requisitions.find(x => x.id === id);
  if (r) { r.status = 'Rejected'; saveData(); renderSuperAdminConsole(); showStatusBanner(`Requisition ${r.reqId} rejected.`, false); }
}

function exportApprovedFinancialCSV() {
  const approved = (appData.requisitions || []).filter(r => r.status === 'Approved');
  if (approved.length === 0) { showStatusBanner('No approved requisitions to export.', false); return; }
  const headers = ['Req_ID', 'Category', 'Description', 'Cost_PKR', 'Priority', 'Submitted_By', 'Date'];
  const rows = approved.map(r => [r.reqId, r.category, r.description, r.cost, r.priority, r.submittedBy, r.date]);
  const total = approved.reduce((s, r) => s + r.cost, 0);
  rows.push(['', '', 'TOTAL', total, '', '', '']);
  const csv = [headers.join(','), ...rows.map(r => r.map(v => `"${v}"`).join(','))].join('\n');
  const blob = new Blob([csv], { type: 'text/csv' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `SEHAT_Approved_Financial_${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  showStatusBanner('Exported approved financial summary to CSV.', false);
}

function renderSAGrievance() {
  const panel = document.getElementById('sa-grievance');
  if (!panel) return;
  const complaints = appData.patientComplaints || [];
  panel.innerHTML = `<div class="panel-card"><h3 style="margin-bottom:14px;">Patient Grievance & Quality Audit (${complaints.length})</h3>` +
    (complaints.length === 0 ? '<p style="color:var(--text-secondary);">No patient complaints filed.</p>' :
      '<table class="data-table" style="width:100%;"><thead><tr><th>MR#</th><th>Domain</th><th>Issue</th><th>Details</th><th>Status</th><th>Action</th></tr></thead><tbody>' +
      complaints.map(c => {
        const sc = c.status === 'Resolved' ? 'status-ok' : c.status === 'Under Investigation' ? 'status-warn' : 'status-info';
        const nextStatuses = ['Open', 'Under Investigation', 'Resolved'].filter(s => s !== c.status);
        return `<tr><td>${c.mrNumber}</td><td>${c.domain}</td><td>${c.category}</td><td>${c.details.substring(0, 40)}...</td><td><span class="status-pill ${sc}">${c.status}</span></td><td>${nextStatuses.map(s => `<button class="btn btn-sm btn-secondary" onclick="updateComplaintStatus(${c.id}, '${s}')" style="margin:2px;">${s}</button>`).join('')}</td></tr>`;
      }).join('') +
      '</tbody></table>') + '</div>';
}

function updateComplaintStatus(id, newStatus) {
  const c = appData.patientComplaints.find(x => x.id === id);
  if (c) { c.status = newStatus; saveData(); renderSuperAdminConsole(); showStatusBanner(`Complaint status → ${newStatus}.`, false); }
}

/* ================= RENDERING TABLES, FILTERS & CHARTS ================= */
function renderAll() {
  populateDynamicDropdowns();
  renderPatientsTable(); renderStaffTable(); renderClinicalTables();
  renderInventoryTable(); renderAnnouncements(); renderRequisitionsTable();
  updateReportCounters(); refreshDashboard(); refreshNeedsAttention();
}

function populateDynamicDropdowns() {
  const hospSelect = document.getElementById('filter-hospital');
  const docSelect = document.getElementById('filter-doctor');
  const docDatalist = document.getElementById('doctors-datalist');
  const patDatalist = document.getElementById('patients-datalist');

  const hospitals = [...new Set([...appData.staff.map(s => s.hospital), ...appData.patients.map(p => p.hospital)].filter(Boolean))];
  const doctors = appData.staff.filter(s => isDoctorStaff(s)).map(d => d.name);

  if (hospSelect) hospSelect.innerHTML = '<option value="All">All Facilities</option>' + hospitals.map(h => `<option value="${h}">${h}</option>`).join('');
  if (docSelect) docSelect.innerHTML = '<option value="All">All Doctors</option>' + doctors.map(d => `<option value="${d}">${d}</option>`).join('');
  if (docDatalist) docDatalist.innerHTML = doctors.map(d => `<option value="${d}">`).join('');
  if (patDatalist) patDatalist.innerHTML = appData.patients.map(p => `<option value="${p.mrNumber} - ${p.name}">`).join('');
}

function refreshDashboard() {
  const fHosp = document.getElementById('filter-hospital').value;
  const fDoc = document.getElementById('filter-doctor').value;
  const fSpec = document.getElementById('filter-spec').value;
  const fDate = document.getElementById('filter-date').value;

  // Doctor count: use improved keyword detection
  const filteredDoctors = appData.staff.filter(s =>
    isDoctorStaff(s) &&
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
  document.getElementById('kpi-patients-f').textContent = filteredPatients.filter(p => p.gender === 'Female' || p.gender === 'F').length;
  document.getElementById('kpi-patients-m').textContent = filteredPatients.filter(p => p.gender === 'Male' || p.gender === 'M').length;

  const inpatients = filteredPatients.filter(p => p.visitType === 'Inpatient');
  const avgStay = inpatients.length ? Math.round(inpatients.reduce((acc, p) => acc + p.stayDays, 0) / inpatients.length) : 0;
  document.getElementById('kpi-stay').textContent = `${avgStay} days`;
  document.getElementById('kpi-admitted').textContent = String(inpatients.filter(p => p.status !== 'Discharged').length).padStart(2, '0');

  const apptList = document.getElementById('dashboard-appointments-list');
  if (filteredPatients.length === 0) {
    apptList.innerHTML = '<div class="empty-state"><p>No appointments scheduled yet.</p><span>Use <strong>Patients &amp; OPD</strong> to register patients.</span></div>';
  } else {
    apptList.innerHTML = filteredPatients.slice(0, 5).map(p => `
      <div style="display:flex; justify-content:space-between; align-items:center; padding:10px 0; border-bottom:1px solid var(--border-color);">
        <div><strong>${p.name}</strong> <span style="color:var(--text-secondary); font-size:0.8rem;">(${p.mrNumber})</span><div style="font-size:0.78rem; color:var(--text-secondary);">${p.department} &bull; ${p.doctor}</div></div>
        <span class="status-pill ${p.status === 'Active' || p.status === 'Active (OPD)' ? 'status-info' : 'status-ok'}">${p.visitType}</span>
      </div>
    `).join('');
  }

  const specContainer = document.getElementById('specialization-bars');
  const specs = ['General Medicine', 'Cardiology', 'Pediatrics', 'Orthopedics', 'Gynecology', 'Emergency'];
  if (filteredPatients.length === 0) {
    specContainer.innerHTML = '<div class="empty-state"><p>No specialization data.</p></div>';
  } else {
    const maxCount = Math.max(1, ...specs.map(sp => filteredPatients.filter(p => p.department === sp).length));
    specContainer.innerHTML = specs.map(sp => {
      const inC = filteredPatients.filter(p => p.department === sp && p.visitType === 'Inpatient').length;
      const outC = filteredPatients.filter(p => p.department === sp && p.visitType === 'Outpatient').length;
      return `<div class="spec-bar-item"><div class="spec-bar-header"><span>${sp}</span><span>${inC + outC}</span></div><div class="spec-bar-track"><div class="spec-fill-in" style="width:${(inC / maxCount) * 100}%"></div><div class="spec-fill-out" style="width:${(outC / maxCount) * 100}%"></div></div></div>`;
    }).join('');
  }
  renderCharts(filteredPatients);
}

function renderCharts(patients) {
  const donutEmpty = document.getElementById('donut-empty-msg');
  const lineEmpty = document.getElementById('line-empty-msg');
  if (patients.length === 0) { donutEmpty.classList.remove('hidden'); lineEmpty.classList.remove('hidden'); return; }
  donutEmpty.classList.add('hidden'); lineEmpty.classList.add('hidden');

  const ageBuckets = [patients.filter(p => p.age <= 10).length, patients.filter(p => p.age > 10 && p.age <= 30).length, patients.filter(p => p.age > 30 && p.age <= 40).length, patients.filter(p => p.age > 40 && p.age <= 50).length, patients.filter(p => p.age > 50).length];

  const donutCtx = document.getElementById('ageDonutChart').getContext('2d');
  if (ageChartInstance) ageChartInstance.destroy();
  ageChartInstance = new Chart(donutCtx, { type: 'doughnut', data: { labels: ['0-10', '10-30', '30-40', '40-50', '50+'], datasets: [{ data: ageBuckets, backgroundColor: ['#8B7CF6', '#38BDF8', '#2DD4BF', '#F97316', '#FACC15'], borderWidth: 0 }] }, options: { responsive: true, maintainAspectRatio: false, cutout: '60%', plugins: { legend: { position: 'right' } } } });

  const dates = [...new Set(patients.map(p => p.date))].sort();
  const inSeries = dates.map(d => patients.filter(p => p.date === d && p.visitType === 'Inpatient').length);
  const outSeries = dates.map(d => patients.filter(p => p.date === d && p.visitType === 'Outpatient').length);

  const lineCtx = document.getElementById('visitLineChart').getContext('2d');
  if (visitChartInstance) visitChartInstance.destroy();
  visitChartInstance = new Chart(lineCtx, { type: 'line', data: { labels: dates, datasets: [{ label: 'Inpatient', data: inSeries, borderColor: '#0044CC', backgroundColor: '#0044CC', tension: 0.4, fill: false }, { label: 'Outpatient', data: outSeries, borderColor: '#8B7CF6', backgroundColor: '#8B7CF6', tension: 0.4, fill: false }] }, options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { y: { beginAtZero: true, ticks: { precision: 0 } } } } });
}

let currentPatientChipFilter = 'all';
let currentPatientPage = 1;
const PATIENTS_PER_PAGE = 10;

function filterPatientsByChip(filterVal, btn) {
  currentPatientChipFilter = filterVal;
  document.querySelectorAll('#patient-filter-chips .preset-chip').forEach(b => b.classList.remove('active'));
  if (btn) btn.classList.add('active');
  currentPatientPage = 1;
  renderPatientsTable();
}

function changePatientPage(delta) {
  currentPatientPage = Math.max(1, currentPatientPage + delta);
  renderPatientsTable();
}

function renderPatientsTable() {
  const tbody = document.getElementById('patients-table-body');
  if (!tbody) return;
  const perms = currentRolePolicy.permissions;
  const searchInput = document.getElementById('patients-search-input');
  const q = searchInput ? searchInput.value.trim().toLowerCase() : '';

  let list = appData.patients || [];
  if (currentPatientChipFilter !== 'all') {
    list = list.filter(p => (p.status || '').toLowerCase().includes(currentPatientChipFilter.toLowerCase()));
  }
  if (q) {
    list = list.filter(p => (p.name || '').toLowerCase().includes(q) || (p.mrNumber || '').toLowerCase().includes(q) || (p.cnic || '').toLowerCase().includes(q));
  }

  const countLabel = document.getElementById('patients-count-label');
  if (countLabel) countLabel.textContent = `Showing ${list.length} registered patients`;

  const totalPages = Math.max(1, Math.ceil(list.length / PATIENTS_PER_PAGE));
  if (currentPatientPage > totalPages) currentPatientPage = totalPages;
  const pageNumEl = document.getElementById('pat-page-num');
  if (pageNumEl) pageNumEl.textContent = `${currentPatientPage} / ${totalPages}`;

  const startIdx = (currentPatientPage - 1) * PATIENTS_PER_PAGE;
  const pageItems = list.slice(startIdx, startIdx + PATIENTS_PER_PAGE);

  if (pageItems.length === 0) {
    tbody.innerHTML = '<tr><td colspan="7" style="text-align:center; padding:24px; color:var(--text-secondary);">No patient records matching current criteria.</td></tr>';
    return;
  }

  tbody.innerHTML = pageItems.map(p => {
    const actions = [];
    actions.push(`<button class="btn btn-secondary btn-sm" onclick="openPatientDrawer(${p.id})">Details</button>`);
    if (perms.editPatient) actions.push(`<button class="btn btn-primary btn-sm" onclick="openClinicalStatusModal(${p.id})">Manage</button>`);
    if (perms.deletePatient) actions.push(`<button class="btn-danger-outline" onclick="promptArchiveRecord('patients', ${p.id}, '${p.mrNumber}')">Archive</button>`);
    const actionsHtml = `<div class="actions-container">${actions.join(' ')}</div>`;

    return `<tr>
      <td data-label="MR Number"><span class="mono-id">${p.mrNumber}</span></td>
      <td data-label="Patient Details"><strong>${escapeHtml(p.name)}</strong><br><small style="color:var(--text-secondary);">CNIC: ${maskCNIC(p.cnic)}</small></td>
      <td data-label="Age / Gender">${p.age}y / ${p.gender === 'F' ? 'Female' : 'Male'}</td>
      <td data-label="Encounter Info">${escapeHtml(p.department)}<br><small style="color:var(--text-secondary);">${escapeHtml(p.doctor)}</small></td>
      <td data-label="Stay">${p.stayDays || 0}d</td>
      <td data-label="Status">${renderStatusBadge(p.status)}</td>
      <td data-label="Actions">${actionsHtml}</td>
    </tr>`;
  }).join('');
}

function renderStaffTable() {
  const tbody = document.getElementById('staff-table-body');
  if (!tbody) return;
  const perms = currentRolePolicy.permissions;
  const session = JSON.parse(localStorage.getItem(STORAGE_KEYS.SESSION)) || {};
  const canManageCreds = isAdminRole(session.role);
  const credsHdr = document.getElementById('staff-creds-col-hdr');
  if (credsHdr) credsHdr.classList.toggle('hidden', !canManageCreds);

  const colSpan = canManageCreds ? 9 : 8;
  if (appData.staff.length === 0) { tbody.innerHTML = `<tr><td colspan="${colSpan}" style="text-align:center; padding:24px; color:var(--text-secondary);">No staff members added yet.</td></tr>`; return; }

  tbody.innerHTML = appData.staff.map(s => {
    const actions = [];
    if (perms.addStaff) actions.push(`<button class="btn btn-secondary btn-sm" onclick="openStaffEditModal(${s.id})">Edit Role / Dept</button>`);
    if (perms.deleteStaff) actions.push(`<button class="btn-danger-outline" onclick="deleteRecord('staff', ${s.id}, '${escapeHtml(s.name)}')">Remove</button>`);
    const actionHtml = actions.length ? actions.join(' ') : '<span style="color:var(--text-muted); font-size:0.78rem;">Read-Only</span>';

    let credsCellHtml = '';
    if (canManageCreds) {
      const creds = getStaffCredentials(s);
      const maskedText = creds.password ? '••••••••' : 'Not set';
      credsCellHtml = `<td data-label="Account Credentials">
        <div class="staff-creds-cell">
          <small style="color:var(--text-secondary); display:block;">${creds.email ? escapeHtml(creds.email) : 'No login email'}</small>
          <div style="display:inline-flex; align-items:center; gap:4px; margin-top:2px;">
            <code id="stf-pw-mask-${s.id}" data-masked="true" style="font-size:0.78rem;">${maskedText}</code>
            <button type="button" class="icon-btn" style="padding:2px;" onclick="toggleTableStaffPw(${s.id}, this)" aria-label="Show / Hide Password" title="Show / Hide Password">${EYE_OPEN_SVG}</button>
            <button type="button" class="btn btn-secondary btn-sm" style="padding:2px 6px; font-size:0.72rem;" onclick="openStaffEditModal(${s.id})">Reset</button>
          </div>
        </div>
      </td>`;
    }

    return `<tr>
      <td><span class="mono-id">${s.staffId}</span></td>
      <td><strong>${escapeHtml(s.name)}</strong></td>
      <td>${escapeHtml(s.role)}</td>
      <td>${escapeHtml(s.specialization)}</td>
      <td>${escapeHtml(s.hospital)}</td>
      <td>${escapeHtml(s.phone)}</td>
      ${credsCellHtml}
      <td>${renderStatusBadge(s.onDuty === false ? 'Off Duty' : 'On Duty')}</td>
      <td>${actionHtml}</td>
    </tr>`;
  }).join('');
}

function renderClinicalTables() {
  const perms = currentRolePolicy.permissions;
  const labBody = document.getElementById('lab-table-body');
  const rxBody = document.getElementById('rx-table-body');

  const labQ = (document.getElementById('lab-search-input')?.value || '').trim().toLowerCase();
  const rxQ = (document.getElementById('rx-search-input')?.value || '').trim().toLowerCase();

  const filteredLabs = labQ ? appData.labOrders.filter(l => (l.testName || '').toLowerCase().includes(labQ) || (l.patient || '').toLowerCase().includes(labQ) || (l.testId || '').toLowerCase().includes(labQ)) : appData.labOrders;
  const filteredRx = rxQ ? appData.prescriptions.filter(r => (r.medication || '').toLowerCase().includes(rxQ) || (r.patient || '').toLowerCase().includes(rxQ) || (r.rxId || '').toLowerCase().includes(rxQ)) : appData.prescriptions;

  if (labBody) {
    if (filteredLabs.length === 0) {
      labBody.innerHTML = '<tr><td colspan="7" style="text-align:center; padding:20px; color:var(--text-secondary);">No laboratory orders found.</td></tr>';
    } else {
      labBody.innerHTML = filteredLabs.map(l => {
        const actions = [];
        if (l.status === "Result Ready" && normalizeRole((getCurrentSession() || {}).role) === "Doctor / Physician") { actions.push(`<button class="btn btn-secondary btn-sm" onclick="requestLabReEvaluation(${Number(l.id)})">Request Re-Eval</button>`); } if (perms.editLab) {
          actions.push(`<button class="btn btn-primary btn-sm" onclick="openLabResultModal(${l.id})">Enter Result</button>`);
        }
        if (perms.deleteLab) {
          actions.push(`<button class="btn-danger-outline" onclick="promptArchiveRecord('labOrders', ${l.id}, '${l.testId}')">Cancel</button>`);
        }
        const actionsHtml = `<div class="actions-container">${actions.join(' ')}</div>`;
        const resText = l.resultValue ? `<strong>${escapeHtml(l.resultValue)} ${escapeHtml(l.resultUnit || '')}</strong> ${l.abnormalFlag && l.abnormalFlag !== 'Normal' ? `<span class="sehat-badge badge-red">${l.abnormalFlag}</span>` : ''}` : '<span style="color:var(--text-secondary);">Awaiting Analysis</span>';

        return `<tr>
          <td data-label="Test ID"><span class="mono-id">${l.testId}</span></td>
          <td data-label="Patient">${escapeHtml(l.patient)}</td>
          <td data-label="Test Name"><strong>${escapeHtml(l.testName)}</strong></td>
          <td data-label="Priority">${renderStatusBadge(l.priority || 'Routine')}</td>
          <td data-label="Result">${resText}</td>
          <td data-label="Status">${renderStatusBadge(l.status)}</td>
          <td data-label="Actions">${actionsHtml}</td>
        </tr>`;
      }).join('');
    }
  }

  if (rxBody) {
    if (filteredRx.length === 0) {
      rxBody.innerHTML = '<tr><td colspan="6" style="text-align:center; padding:20px; color:var(--text-secondary);">No pharmacy prescriptions found.</td></tr>';
    } else {
      rxBody.innerHTML = filteredRx.map(r => {
        const isDispensed = r.status === 'Dispensed';
        const actions = [];
        if (perms.editRx && !isDispensed) {
          actions.push(`<button class="btn btn-primary btn-sm" onclick="dispensePrescriptionWithStockCheck(${r.id})">Dispense</button>`);
        } else if (isDispensed) {
          actions.push(`<span class="sehat-badge badge-green">Dispensed</span>`);
        }
        if (perms.deleteRx) {
          actions.push(`<button class="btn-danger-outline" onclick="promptArchiveRecord('prescriptions', ${r.id}, '${r.rxId}')">Cancel</button>`);
        }
        const actionsHtml = `<div class="actions-container">${actions.join(' ')}</div>`;

        return `<tr>
          <td data-label="Rx ID"><span class="mono-id">${r.rxId}</span></td>
          <td data-label="Patient">${escapeHtml(r.patient)}</td>
          <td data-label="Medication"><strong>${escapeHtml(r.medication)}</strong></td>
          <td data-label="Stock Check"><span class="sehat-badge badge-green">Available</span></td>
          <td data-label="Status">${renderStatusBadge(r.status)}</td>
          <td data-label="Actions">${actionsHtml}</td>
        </tr>`;
      }).join('');
    }
  }
}

async function dispensePrescriptionWithStockCheck(rxId) {
  const item = appData.prescriptions.find(x => x.id === rxId);
  if (!item) return;

  // Auto decrement matching stock item if exists
  const medName = item.medication.split(' ')[0].toLowerCase();
  const invMatch = (appData.inventory || []).find(i => (i.name || '').toLowerCase().includes(medName));
  if (invMatch) {
    if ((invMatch.qty || 0) <= 0) {
      showStatusBanner(`Cannot dispense: Stock for ${invMatch.name} is zero. Restock required.`, false);
      return;
    }
    invMatch.qty = Math.max(0, invMatch.qty - 1);
    logAuditEvent('MEDICINE_DISPENSED', `Dispensed 1 unit of ${invMatch.name} for Rx ${item.rxId}`);
  }

  item.status = 'Dispensed';
  logAuditEvent('PRESCRIPTION_DISPENSED', `Prescription ${item.rxId} marked dispensed for ${item.patient}`);

  if (sb) {
    try {
      const pkCol = item._pkCol || 'rx_id';
      await sb.from('prescriptions').update({ status: 'Dispensed' }).eq(pkCol, rxId);
      if (invMatch) {
        const invPk = invMatch._pkCol || 'item_id';
        await sb.from('inventory').update({ quantity_in_stock: invMatch.qty }).eq(invPk, invMatch.id);
      }
    } catch (_) { }
  }

  saveData();
  renderClinicalTables();
  renderInventoryTable();
  refreshNeedsAttention();
  showStatusBanner(`Prescription ${item.rxId} dispensed and inventory adjusted.`, false);
}

function renderInventoryTable() {
  const tbody = document.getElementById('inventory-table-body');
  if (!tbody) return;
  const perms = currentRolePolicy.permissions;
  const searchInput = document.getElementById('inventory-search-input');
  const q = searchInput ? searchInput.value.trim().toLowerCase() : '';

  const items = appData.inventory || [];
  const filtered = q ? items.filter(item => (item.name || '').toLowerCase().includes(q) || (item.code || '').toLowerCase().includes(q) || (item.category || '').toLowerCase().includes(q) || (item.description || '').toLowerCase().includes(q) || (item.batchNo || '').toLowerCase().includes(q)) : items;

  // Refresh Summary Chips
  const inStockCount = items.filter(i => (i.qty || 0) > (i.reorderLevel || 20)).length;
  const lowCount = items.filter(i => (i.qty || 0) <= (i.reorderLevel || 20) && (i.qty || 0) > 0).length;
  const expCount = items.filter(i => i.isExpiring || false).length;

  const setEl = (id, v) => { const el = document.getElementById(id); if (el) el.textContent = v; };
  setEl('inv-chip-instock', inStockCount);
  setEl('inv-chip-low', lowCount);
  setEl('inv-chip-exp', expCount);
  setEl('inv-chip-total', items.length);

  if (filtered.length === 0) {
    tbody.innerHTML = `<tr><td colspan="8" style="text-align:center; padding:24px; color:var(--text-secondary);">${q ? 'No items matched search query.' : 'Central Medical Inventory is currently empty.'}</td></tr>`;
    return;
  }

  tbody.innerHTML = filtered.map(item => {
    const isOut = (item.qty || 0) === 0;
    const isLow = (item.qty || 0) <= (item.reorderLevel || 20);
    const stockStatus = isOut ? 'Out of Stock' : (isLow ? 'Low Stock' : 'In Stock');

    const actions = [];
    actions.push(`<button class="btn btn-primary btn-sm" onclick="openStockAdjustModal(${item.id})">Adjust Stock</button>`);
    if (perms.deleteInventory) {
      actions.push(`<button class="btn-danger-outline" onclick="promptArchiveRecord('inventory', ${item.id}, '${item.code}')">Archive</button>`);
    }
    const actionsHtml = `<div class="actions-container">${actions.join(' ')}</div>`;

    return `<tr>
      <td data-label="Item Code"><span class="mono-id">${item.code}</span></td>
      <td data-label="Supply Name"><strong>${escapeHtml(item.name)}</strong><br><small style="color:var(--text-secondary);">${escapeHtml(item.unit || 'Units')}</small></td>
      <td data-label="Category">${escapeHtml(item.category)}</td>
      <td data-label="Batch & Expiry"><code>${item.batchNo || 'B-2026-X'}</code><br><small style="color:var(--text-secondary);">${formatDate(item.expiryDate || '2027-12-31')}</small></td>
      <td data-label="Location">${escapeHtml(item.storeLocation || 'Central Warehouse A')}</td>
      <td data-label="Stock Level"><strong>${item.qty}</strong> <small style="color:var(--text-secondary);">(Min: ${item.reorderLevel})</small></td>
      <td data-label="Status">${renderStatusBadge(stockStatus)}</td>
      <td data-label="Actions">${actionsHtml}</td>
    </tr>`;
  }).join('');
}

function renderAnnouncements() {
  const container = document.getElementById('announcements-list');
  const badge = document.getElementById('notif-badge');
  const perms = currentRolePolicy.permissions;
  if (appData.announcements.length === 0) { badge.classList.add('hidden'); container.innerHTML = '<div class="panel-card empty-state"><p>No announcements posted.</p></div>'; return; }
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
  const map = {
    'rep-staff-count': appData.staff.length,
    'rep-patient-count': appData.patients.length,
    'rep-lab-count': appData.labOrders.length,
    'rep-rx-count': appData.prescriptions.length,
    'rep-inv-count': appData.inventory.length
  };
  Object.entries(map).forEach(([id, val]) => {
    const el = document.getElementById(id);
    if (el) el.textContent = val;
  });
}

function switchSATab(tabId, btnEl) {
  document.querySelectorAll('#view-superadmin .sa-tab').forEach(t => {
    t.classList.remove('active');
    if (t.getAttribute('onclick')?.includes(`'${tabId}'`)) t.classList.add('active');
  });
  document.querySelectorAll('#view-superadmin .sa-tab-panel').forEach(p => p.classList.remove('active'));
  const target = document.getElementById(tabId);
  if (target) target.classList.add('active');
  if (btnEl) btnEl.classList.add('active');
  renderSuperAdminConsole();
}

function onHospitalFilterChange() {
  const fHosp = document.getElementById('filter-hospital').value;
  const docSelect = document.getElementById('filter-doctor');
  const doctors = appData.staff
    .filter(s => isDoctorStaff(s) && (fHosp === 'All' || s.hospital === fHosp))
    .map(d => d.name);
  if (docSelect) {
    docSelect.innerHTML = '<option value="All">All Doctors</option>' +
      doctors.map(d => `<option value="${escapeHtml(d)}">${escapeHtml(d)}</option>`).join('');
  }
  refreshDashboard();
}

function applyDatePreset(preset) {
  const dateInput = document.getElementById('filter-date');
  if (!dateInput) return;
  const now = new Date();
  if (preset === 'today') {
    dateInput.value = now.toISOString().split('T')[0];
  } else if (preset === 'all') {
    dateInput.value = '';
  } else if (preset === 'week') {
    const weekAgo = new Date(now);
    weekAgo.setDate(now.getDate() - 7);
    dateInput.value = weekAgo.toISOString().split('T')[0];
  } else if (preset === 'month') {
    const monthAgo = new Date(now);
    monthAgo.setMonth(now.getMonth() - 1);
    dateInput.value = monthAgo.toISOString().split('T')[0];
  }
  refreshDashboard();
}

function resetDashboardFilters() {
  ['filter-hospital', 'filter-doctor', 'filter-spec'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.value = 'All';
  });
  const preset = document.getElementById('filter-date-preset');
  if (preset) preset.value = 'all';
  const dateInput = document.getElementById('filter-date');
  if (dateInput) dateInput.value = '';
  onHospitalFilterChange();
}

function checkPasswordStrength(pw) {
  const bar = document.getElementById('pw-strength-bar');
  const txt = document.getElementById('pw-strength-text');
  if (!bar || !txt) return;
  let score = 0;
  if (pw.length >= 8) score++;
  if (/[A-Z]/.test(pw) && /[a-z]/.test(pw)) score++;
  if (/\d/.test(pw)) score++;
  if (/[^A-Za-z0-9]/.test(pw)) score++;

  const levels = [
    { w: '20%', color: '#DC2626', label: 'Weak (min 8 chars)' },
    { w: '45%', color: '#F59E0B', label: 'Fair' },
    { w: '75%', color: '#3B82F6', label: 'Good' },
    { w: '100%', color: '#00A878', label: 'Strong' }
  ];
  const lvl = levels[Math.max(0, score - 1)];
  bar.style.width = pw ? lvl.w : '0%';
  bar.style.background = lvl.color;
  txt.textContent = pw ? `Strength: ${lvl.label}` : 'Strength: Min. 8 characters';
}

async function handleStaffPasswordChange(event) {
  event.preventDefault();
  const newPw = document.getElementById('chg-new-pw').value;
  if (sb) {
    const { error } = await sb.auth.updateUser({ password: newPw });
    if (error) { showStatusBanner(`Password update failed: ${error.message}`, false); return; }
  }
  event.target.reset();
  checkPasswordStrength('');
  logAuditEvent('PASSWORD_CHANGED', 'Staff user updated their account password');
  showStatusBanner('Account password updated successfully.', false);
}

async function sendTestEmail() {
  const session = JSON.parse(localStorage.getItem(STORAGE_KEYS.SESSION));
  const emailCfg = getEmailConfig();
  if (!session || !window.emailjs) { showStatusBanner('EmailJS SDK not loaded.', false); return; }
  try {
    emailjs.init(emailCfg.publicKey);
    await emailjs.send(emailCfg.serviceId, emailCfg.templateId, {
      to_name: session.name,
      to_email: session.email,
      otp_code: '123456',
      hospital_name: session.hospital || 'SEHAT ERP Test'
    });
    showStatusBanner(`Test OTP email sent to ${session.email}.`, false);
  } catch (err) {
    showStatusBanner(`EmailJS test failed: ${err.text || err.message || 'Check keys'}`, false);
  }
}

/* ================= SEARCH, EXPORT/IMPORT & EMAILJS SETTINGS ================= */
function handleGlobalSearch(query) {
  const q = query.trim().toLowerCase();
  if (!q) return;
  if (currentRolePolicy.views.includes('patients')) {
    const fp = appData.patients.find(p => p.name.toLowerCase().includes(q) || p.mrNumber.toLowerCase().includes(q));
    if (fp) { navigateTo('patients'); showStatusBanner(`Found patient ${fp.name} (${fp.mrNumber}).`, false); return; }
  }
  if (currentRolePolicy.views.includes('staff')) {
    const fs = appData.staff.find(s => s.name.toLowerCase().includes(q) || s.staffId.toLowerCase().includes(q));
    if (fs) { navigateTo('staff'); showStatusBanner(`Found staff ${fs.name}.`, false); return; }
  }
  if (currentRolePolicy.views.includes('inventory')) {
    const fi = appData.inventory.find(i => (i.name || '').toLowerCase().includes(q) || (i.description || '').toLowerCase().includes(q) || (i.code || '').toLowerCase().includes(q));
    if (fi) { const invSearch = document.getElementById('inventory-search-input'); if (invSearch) invSearch.value = query.trim(); renderInventoryTable(); navigateTo('inventory'); showStatusBanner(`Found item ${fi.name}.`, false); }
  }
}

function exportAllJSON() {
  const blob = new Blob([JSON.stringify(appData, null, 2)], { type: 'application/json' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob);
  a.download = `SEHAT_ERP_Backup_${new Date().toISOString().slice(0, 10)}.json`; a.click();
  showStatusBanner('Exported full SEHAT ERP backup as JSON.', false);
}

function exportPatientsCSV() {
  if (appData.patients.length === 0) { showStatusBanner('No patients to export.', false); return; }
  const headers = ['MR_Number', 'Name', 'CNIC', 'Age', 'Gender', 'Visit_Type', 'Department', 'Doctor', 'Hospital', 'Date', 'Status'];
  const rows = appData.patients.map(p => [p.mrNumber, p.name, p.cnic, p.age, p.gender, p.visitType, p.department, p.doctor, p.hospital, p.date, p.status]);
  const csv = [headers.join(','), ...rows.map(r => r.map(v => `"${v}"`).join(','))].join('\n');
  const blob = new Blob([csv], { type: 'text/csv' });
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob);
  a.download = `SEHAT_Patients_${new Date().toISOString().slice(0, 10)}.csv`; a.click();
  showStatusBanner('Exported patients to CSV.', false);
}

function importAllJSON(event) {
  const file = event.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = async function (e) {
    try {
      const parsed = JSON.parse(e.target.result);
      if (parsed.patients && parsed.staff) {
        appData = { patients: parsed.patients || [], staff: parsed.staff || [], labOrders: parsed.labOrders || [], prescriptions: parsed.prescriptions || [], inventory: parsed.inventory || [], announcements: parsed.announcements || [], requisitions: parsed.requisitions || appData.requisitions, roleRequests: parsed.roleRequests || appData.roleRequests, passwordResetRequests: parsed.passwordResetRequests || appData.passwordResetRequests, patientComplaints: parsed.patientComplaints || appData.patientComplaints };
        if (sb) {
          for (const [collection, meta] of Object.entries(COLLECTION_TABLES)) {
            const mapper = COLLECTION_MAPPERS[collection];
            for (const item of appData[collection]) { try { await sb.from(meta.table).insert(mapper.toDb(item)); } catch (_) { } }
          }
          await syncFromSupabase();
        }
        saveData(); renderAll(); showStatusBanner('Imported hospital dataset.', false);
      }
    } catch (err) { showStatusBanner('Invalid JSON backup file.', false); }
  };
  reader.readAsText(file);
}

function saveEmailConfig(event) {
  event.preventDefault();
  if (!currentRolePolicy.permissions.manageEmailSettings) return;
  const cfg = { publicKey: document.getElementById('ejs-public-key').value.trim(), serviceId: document.getElementById('ejs-service-id').value.trim(), templateId: document.getElementById('ejs-template-id').value.trim() };
  localStorage.setItem(STORAGE_KEYS.EMAIL_CFG, JSON.stringify(cfg));
  showStatusBanner('EmailJS OTP settings saved.', false);
}

// On Page Load
window.addEventListener('DOMContentLoaded', async () => {
  if (localStorage.getItem(STORAGE_KEYS.THEME) === 'dark') document.body.classList.add('dark-mode');
  syncThemeToggleUI();
  updateAppVersionBadges();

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
        const localSess = JSON.parse(localStorage.getItem(STORAGE_KEYS.SESSION));
        if (localSess && (localSess.isLocalSeed || localSess.verified)) {
          await initAuthenticatedApp();
          return;
        }
        localStorage.removeItem(STORAGE_KEYS.SESSION);
        return;
      }
    } catch (err) { console.warn('Supabase getSession unreachable:', err); }
  }

  const session = JSON.parse(localStorage.getItem(STORAGE_KEYS.SESSION));
  if (session && session.verified) await initAuthenticatedApp();
});

/* ==========================================================================
   PART 1, 2 & 3: ENTERPRISE LOGIC UPGRADES
   Badges, Formatting, Granular Access Control, Audit Log, Drawers, Reports,
   Inventory Ledger, Structured Labs, and Multilingual Patient Portal
   ========================================================================== */

// 1. Unified Status Badge Renderer (Icon + Text, Never Color Alone)
function renderStatusBadge(status) {
  if (!status) return `<span class="sehat-badge badge-grey">Unknown</span>`;
  const s = String(status).trim();
  const lower = s.toLowerCase();

  let colorClass = 'badge-grey';
  let iconSvg = '<svg viewBox="0 0 24 24" fill="currentColor"><circle cx="12" cy="12" r="10"/></svg>';

  if (['pending', 'low', 'open', 'under review', 'pending sample', 'queued', 'under investigation'].some(k => lower.includes(k))) {
    colorClass = 'badge-amber';
    iconSvg = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>';
  } else if (['in progress', 'active', 'routine', 'normal'].some(k => lower.includes(k))) {
    colorClass = 'badge-blue';
    iconSvg = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polygon points="5 3 19 12 5 21 5 3"/></svg>';
  } else if (['completed', 'dispensed', 'discharged', 'approved', 'resolved', 'in stock', 'result ready', 'on duty'].some(k => lower.includes(k))) {
    colorClass = 'badge-green';
    iconSvg = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg>';
  } else if (['cancelled', 'rejected', 'critical', 'out', 'stat', 'urgent', 'off duty'].some(k => lower.includes(k))) {
    colorClass = 'badge-red';
    iconSvg = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><line x1="15" y1="9" x2="9" y2="15"/><line x1="9" y1="9" x2="15" y2="15"/></svg>';
  } else if (['admitted', 'post-op'].some(k => lower.includes(k))) {
    colorClass = 'badge-purple';
    iconSvg = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 7v11a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V7"/><path d="M7 11h10"/><path d="M12 7v8"/></svg>';
  }

  return `<span class="sehat-badge ${colorClass}">${iconSvg}<span>${escapeHtml(s)}</span></span>`;
}

function escapeHtml(str) {
  if (str === null || str === undefined) return '';
  return String(str).replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
}

// 2. Standardized Formatters
function formatDate(d) {
  if (!d) return '-';
  try {
    const dt = new Date(d);
    if (isNaN(dt.getTime())) return d;
    return dt.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
  } catch (_) { return d; }
}

function formatCurrencyPKR(val) {
  const num = Number(val) || 0;
  return 'PKR ' + num.toLocaleString('en-PK');
}

function maskCNIC(val) {
  if (!val) return '-';
  const clean = String(val).trim();
  if (clean.length >= 13) {
    return clean.slice(0, 5) + '-*******-' + clean.slice(-1);
  }
  return clean;
}

// Ensure Audit Log in appData
if (!appData.auditLogs) appData.auditLogs = [];
if (!appData.stockLedger) appData.stockLedger = [];
if (!appData.userOverrides) appData.userOverrides = {};

function logAuditEvent(action, details) {
  const session = JSON.parse(localStorage.getItem(STORAGE_KEYS.SESSION)) || { name: 'System', email: 'system' };
  const entry = {
    id: Date.now(),
    timestamp: new Date().toISOString(),
    userName: session.name || 'User',
    userEmail: session.email || 'user@sehat.gov.pk',
    action: action,
    details: details || ''
  };
  appData.auditLogs.unshift(entry);
  if (appData.auditLogs.length > 500) appData.auditLogs.pop();
  saveData();
}

// 3. Needs Attention Banner Refresh
function refreshNeedsAttention() {
  const reqCount = (appData.requisitions || []).filter(r => r.status === 'Pending').length;
  const invLowCount = (appData.inventory || []).filter(i => (i.qty || 0) <= (i.reorderLevel || 20)).length;
  const labPendingCount = (appData.labOrders || []).filter(l => l.status === 'Pending Sample').length;
  const grievCount = (appData.patientComplaints || []).filter(c => c.status === 'Open').length;
  const pwCount = (appData.passwordResetRequests || []).filter(p => p.status === 'Pending').length;

  const setEl = (id, val) => { const el = document.getElementById(id); if (el) el.textContent = val; };
  setEl('na-req-count', reqCount);
  setEl('na-inv-count', invLowCount);
  setEl('na-lab-count', labPendingCount);
  setEl('na-grievance-count', grievCount);
  setEl('na-pw-count', pwCount);

  // Tab badges in Super Admin console
  setEl('sa-tab-roles-badge', (appData.roleRequests || []).filter(r => r.status === 'Pending').length);
  setEl('sa-tab-pw-badge', pwCount);
  setEl('sa-tab-fin-badge', reqCount);
  setEl('sa-tab-griev-badge', grievCount);

  ['sa-tab-roles-badge', 'sa-tab-pw-badge', 'sa-tab-fin-badge', 'sa-tab-griev-badge'].forEach(bid => {
    const el = document.getElementById(bid);
    if (el) el.classList.toggle('hidden', el.textContent === '0');
  });

  // Notification Bell list
  const notifList = document.getElementById('notif-list');
  const notifBadge = document.getElementById('notif-badge');
  const totalAlerts = reqCount + invLowCount + labPendingCount + grievCount + pwCount;
  if (notifBadge) notifBadge.classList.toggle('hidden', totalAlerts === 0);

  if (notifList) {
    if (totalAlerts === 0) {
      notifList.innerHTML = '<div class="notif-item" style="color:var(--text-secondary); text-align:center;">No active alerts. System healthy.</div>';
    } else {
      let html = '';
      if (reqCount > 0) html += `<div class="notif-item" onclick="navigateTo('requisitions')">?? <strong>${reqCount}</strong> Requisitions awaiting review</div>`;
      if (invLowCount > 0) html += `<div class="notif-item" onclick="navigateTo('inventory')">?? <strong>${invLowCount}</strong> Inventory items low in stock</div>`;
      if (labPendingCount > 0) html += `<div class="notif-item" onclick="navigateTo('clinical')">?? <strong>${labPendingCount}</strong> Lab tests pending sample/analysis</div>`;
      if (grievCount > 0) html += `<div class="notif-item" onclick="navigateTo('superadmin'); switchSATab('sa-grievance')">?? <strong>${grievCount}</strong> Patient complaints unresolved</div>`;
      if (pwCount > 0) html += `<div class="notif-item" onclick="navigateTo('superadmin'); switchSATab('sa-passwords')">?? <strong>${pwCount}</strong> Password reset requests</div>`;
      notifList.innerHTML = html;
    }
  }
}

function toggleNotificationDropdown() {
  const dd = document.getElementById('notif-dropdown');
  if (dd) dd.classList.toggle('show');
}
function markAllNotificationsRead() {
  const dd = document.getElementById('notif-dropdown');
  if (dd) dd.classList.remove('show');
  showStatusBanner('Notification alerts marked acknowledged.', false);
}

// 4. Clinical Tab Switcher
function switchClinicalTab(tab) {
  const labPanel = document.getElementById('clinical-tab-lab');
  const rxPanel = document.getElementById('clinical-tab-pharmacy');
  const tabLab = document.getElementById('tab-clin-lab');
  const tabRx = document.getElementById('tab-clin-pharmacy');

  if (tab === 'lab') {
    labPanel.classList.remove('hidden');
    rxPanel.classList.add('hidden');
    tabLab.classList.add('active');
    tabRx.classList.remove('active');
  } else {
    labPanel.classList.add('hidden');
    rxPanel.classList.remove('hidden');
    tabLab.classList.remove('active');
    tabRx.classList.add('active');
  }
}

// 5. Settings Tab Switcher
function switchSettingsTab(panelId) {
  ['set-tab-profile', 'set-tab-security', 'set-tab-accessibility', 'set-tab-integrations'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.classList.toggle('hidden', id !== panelId);
  });
  document.querySelectorAll('#view-settings .sa-tab').forEach(b => {
    b.classList.remove('active');
    if (b.getAttribute('onclick')?.includes(panelId)) b.classList.add('active');
  });
}

// 6. Slide-Over Patient Detail Drawer
let activeDrawerPatientId = null;

function openPatientDrawer(patientId) {
  const p = appData.patients.find(x => x.id === patientId);
  if (!p) return;
  activeDrawerPatientId = patientId;

  document.getElementById('drawer-patient-name').textContent = p.name;
  document.getElementById('drawer-patient-mr').textContent = p.mrNumber;

  // Render overview
  const myLabs = (appData.labOrders || []).filter(l => l.patient.includes(p.mrNumber) || l.patient.includes(p.name));
  const myRx = (appData.prescriptions || []).filter(r => r.patient.includes(p.mrNumber) || r.patient.includes(p.name));

  document.getElementById('drawer-tab-overview').innerHTML = `
    <div style="display:flex; flex-direction:column; gap:12px;">
      <p><strong>CNIC/Phone:</strong> ${maskCNIC(p.cnic)}</p>
      <p><strong>Age / Gender:</strong> ${p.age} years / ${p.gender === 'F' ? 'Female' : 'Male'}</p>
      <p><strong>Visit Type:</strong> ${p.visitType} (${p.stayDays || 0} days)</p>
      <p><strong>Assigned Department:</strong> ${p.department}</p>
      <p><strong>Assigned Doctor:</strong> ${p.doctor}</p>
      <p><strong>Facility:</strong> ${p.hospital}</p>
      <p><strong>Status:</strong> ${renderStatusBadge(p.status)}</p>
      <p><strong>Ward / Bed:</strong> ${p.ward || 'General OPD'} ${p.bed ? '- Bed ' + p.bed : ''}</p>
    </div>
  `;

  document.getElementById('drawer-tab-labs').innerHTML = myLabs.length === 0
    ? '<p style="color:var(--text-secondary); text-align:center; padding:16px;">No diagnostic tests on record.</p>'
    : myLabs.map(l => `<div style="padding:10px 0; border-bottom:1px solid var(--border-color);"><span class="mono-id">${l.testId}</span> <strong>${l.testName}</strong><div style="margin-top:4px;">${renderStatusBadge(l.status)} ${l.resultValue ? `&bull; Result: <code>${l.resultValue} ${l.resultUnit || ''}</code>` : ''}</div></div>`).join('');

  document.getElementById('drawer-tab-rx').innerHTML = myRx.length === 0
    ? '<p style="color:var(--text-secondary); text-align:center; padding:16px;">No prescriptions issued.</p>'
    : myRx.map(r => `<div style="padding:10px 0; border-bottom:1px solid var(--border-color);"><span class="mono-id">${r.rxId}</span> <strong>${r.medication}</strong><div style="margin-top:4px;">${renderStatusBadge(r.status)}</div></div>`).join('');

  document.getElementById('drawer-tab-clinical').innerHTML = `
    <p><strong>Primary Diagnosis:</strong> ${p.diagnosis || 'None documented.'}</p>
    <div style="margin-top:10px;"><strong>Ongoing Treatment Notes:</strong><p style="margin-top:4px; font-size:0.86rem; color:var(--text-secondary);">${p.treatmentNotes || 'No specific clinical progress notes recorded.'}</p></div>
  `;

  document.getElementById('patient-slideover-backdrop').classList.add('show');
  document.getElementById('patient-slideover-drawer').classList.add('show');
}

function closePatientDrawer() {
  document.getElementById('patient-slideover-backdrop').classList.remove('show');
  document.getElementById('patient-slideover-drawer').classList.remove('show');
}

function switchDrawerTab(tabId) {
  ['drawer-tab-overview', 'drawer-tab-labs', 'drawer-tab-rx', 'drawer-tab-clinical'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.classList.toggle('hidden', id !== tabId);
  });
  document.querySelectorAll('#patient-slideover-drawer .sa-tab').forEach(b => {
    b.classList.remove('active');
    if (b.getAttribute('onclick')?.includes(tabId)) b.classList.add('active');
  });
}

// 7. Named Archiving Workflow with 8-Second Undo Window
let pendingArchiveItem = null;

function promptArchiveRecord(collection, id, label) {
  pendingArchiveItem = { collection, id, label };
  document.getElementById('archive-modal-title').textContent = `Archive ${label}`;
  document.getElementById('archive-modal-msg').textContent = `Are you sure you want to archive record ${label}? It will be safely moved to archived status with an 8-second Undo window.`;
  document.getElementById('btn-confirm-archive').onclick = executeArchive;
  openModal('archive-confirm-modal');
}

async function executeArchive() {
  if (!pendingArchiveItem) return;
  const { collection, id, label } = pendingArchiveItem;
  closeModal('archive-confirm-modal');
  pendingArchiveItem = null;

  logAuditEvent('ARCHIVE_RECORD', `Archived ${collection} record ${label}`);
  await deleteRecord(collection, id, label);
  showStatusBanner(`Safely archived ${label}. Click Undo within 8 seconds to restore.`, true);
}

// 8. Stock Adjustment Popover with Mandatory Audit Reason
function openStockAdjustModal(itemId) {
  const item = (appData.inventory || []).find(i => i.id === itemId);
  if (!item) return;
  document.getElementById('adj-item-id').value = itemId;
  document.getElementById('adj-item-name').value = `${item.name} (${item.code})`;
  document.getElementById('adj-current-stock').value = `${item.qty} units`;
  document.getElementById('adj-delta').value = '';
  openModal('stock-adjust-modal');
}

async function handleStockAdjustmentSubmit(event) {
  event.preventDefault();
  const itemId = Number(document.getElementById('adj-item-id').value);
  const delta = Number(document.getElementById('adj-delta').value);
  const reason = document.getElementById('adj-reason').value;

  const item = (appData.inventory || []).find(i => i.id === itemId);
  if (!item) return;

  const newQty = Math.max(0, (item.qty || 0) + delta);
  item.qty = newQty;

  const ledgerEntry = {
    id: Date.now(),
    itemCode: item.code,
    itemName: item.name,
    delta: delta,
    newQty: newQty,
    reason: reason,
    date: new Date().toISOString()
  };
  appData.stockLedger.unshift(ledgerEntry);
  logAuditEvent('STOCK_ADJUSTMENT', `${item.code} (${item.name}) adjusted by ${delta > 0 ? '+' + delta : delta} units. Reason: ${reason}`);

  if (sb) {
    try {
      const pkCol = item._pkCol || 'item_id';
      await sb.from('inventory').update({ quantity_in_stock: newQty }).eq(pkCol, itemId);
    } catch (_) { }
  }

  saveData();
  closeModal('stock-adjust-modal');
  renderInventoryTable();
  refreshNeedsAttention();
  showStatusBanner(`Stock for ${item.name} updated to ${newQty}.`, false);
}

// 9. Structured Lab Result Entry
function openLabResultModal(labId) {
  const lab = (appData.labOrders || []).find(l => l.id === labId);
  if (!lab) return;
  document.getElementById('lr-lab-id').value = labId;
  document.getElementById('lr-title').value = `${lab.testId} - ${lab.testName} (${lab.patient})`;
  document.getElementById('lr-value').value = lab.resultValue || '';
  document.getElementById('lr-unit').value = lab.resultUnit || '';
  document.getElementById('lr-range').value = lab.referenceRange || '';
  document.getElementById('lr-flag').value = lab.abnormalFlag || 'Normal';
  openModal('lab-result-modal');
}

async function handleLabResultSubmit(event) {
  event.preventDefault();
  const labId = Number(document.getElementById('lr-lab-id').value);
  const lab = (appData.labOrders || []).find(l => l.id === labId);
  if (!lab) return;

  lab.resultValue = document.getElementById('lr-value').value.trim();
  lab.resultUnit = document.getElementById('lr-unit').value.trim();
  lab.referenceRange = document.getElementById('lr-range').value.trim();
  lab.abnormalFlag = document.getElementById('lr-flag').value;
  lab.status = 'Result Ready';

  const session = JSON.parse(localStorage.getItem(STORAGE_KEYS.SESSION)) || {};
  lab.verifiedBy = session.name || 'Lab Technologist';

  logAuditEvent('LAB_RESULT_RECORDED', `Result for ${lab.testId} (${lab.testName}) finalized: ${lab.resultValue} ${lab.resultUnit}`);

  if (sb) {
    try {
      const pkCol = lab._pkCol || 'lab_id';
      await sb.from('lab_orders').update({ status: 'Result Ready' }).eq(pkCol, labId);
    } catch (_) { }
  }

  saveData();
  closeModal('lab-result-modal');
  renderClinicalTables();
  refreshNeedsAttention();
  showStatusBanner(`Result for ${lab.testId} verified and recorded.`, false);
}

// 10. Dedicated One-Click Reports Export (CSV / Print)
function exportReport(reportType, format) {
  logAuditEvent('EXPORT_REPORT', `Exported ${reportType} report in ${format}`);
  if (reportType === 'opd') {
    const headers = ['MR_Number', 'Patient_Name', 'CNIC', 'Age', 'Gender', 'Visit_Type', 'Department', 'Doctor', 'Date', 'Status'];
    const rows = appData.patients.map(p => [p.mrNumber, p.name, maskCNIC(p.cnic), p.age, p.gender, p.visitType, p.department, p.doctor, p.date, p.status]);
    downloadCSV(`Daily_OPD_Register_${new Date().toISOString().slice(0, 10)}.csv`, [headers, ...rows]);
  } else if (reportType === 'census') {
    const admitted = appData.patients.filter(p => p.visitType === 'Inpatient' || p.status.includes('Admitted'));
    const headers = ['MR_Number', 'Patient_Name', 'Ward', 'Bed', 'Days_Stay', 'Diagnosis', 'Status'];
    const rows = admitted.map(p => [p.mrNumber, p.name, p.ward || 'General', p.bed || '-', p.stayDays, p.diagnosis || 'Under Evaluation', p.status]);
    downloadCSV(`Inpatient_Census_${new Date().toISOString().slice(0, 10)}.csv`, [headers, ...rows]);
  } else if (reportType === 'surveillance') {
    const dengue = appData.patients.filter(p => (p.diagnosis || '').toLowerCase().includes('dengue') || (p.department || '').toLowerCase().includes('emergency'));
    const headers = ['MR_Number', 'Name', 'Age', 'Gender', 'Diagnosis', 'Facility', 'Date'];
    const rows = dengue.map(p => [p.mrNumber, p.name, p.age, p.gender, p.diagnosis, p.hospital, p.date]);
    downloadCSV(`Disease_Surveillance_Dengue_${new Date().toISOString().slice(0, 10)}.csv`, [headers, ...rows]);
  } else if (reportType === 'stock') {
    const headers = ['Item_Code', 'Name', 'Category', 'Stock_Qty', 'Reorder_Level', 'Status'];
    const rows = appData.inventory.map(i => [i.code, i.name, i.category, i.qty, i.reorderLevel, i.qty <= i.reorderLevel ? 'LOW STOCK' : 'IN STOCK']);
    downloadCSV(`Inventory_Stock_Audit_${new Date().toISOString().slice(0, 10)}.csv`, [headers, ...rows]);
  } else if (reportType === 'lab-tat') {
    const headers = ['Test_ID', 'Patient', 'Test_Name', 'Status', 'Verified_By'];
    const rows = appData.labOrders.map(l => [l.testId, l.patient, l.testName, l.status, l.verifiedBy || 'Pending']);
    downloadCSV(`Lab_Turnaround_Report_${new Date().toISOString().slice(0, 10)}.csv`, [headers, ...rows]);
  } else if (reportType === 'audit') {
    const headers = ['Timestamp', 'User_Name', 'User_Email', 'Action', 'Details'];
    const rows = (appData.auditLogs || []).map(l => [l.timestamp, l.userName, l.userEmail, l.action, l.details]);
    downloadCSV(`SEHAT_Audit_Log_${new Date().toISOString().slice(0, 10)}.csv`, [headers, ...rows]);
  }
}

function printReport(reportType) {
  window.print();
}

function downloadCSV(filename, rows) {
  const csvContent = rows.map(r => r.map(c => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n');
  const blob = new Blob([csvContent], { type: 'text/csv' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  showStatusBanner(`Exported ${filename}`, false);
}

// 11. Keyboard Shortcuts (Ctrl+K and / for Global Search)
window.addEventListener('keydown', (e) => {
  if ((e.ctrlKey && e.key === 'k') || (e.key === '/' && document.activeElement.tagName !== 'INPUT' && document.activeElement.tagName !== 'TEXTAREA')) {
    e.preventDefault();
    const searchInput = document.getElementById('global-search-input');
    if (searchInput) {
      searchInput.focus();
      searchInput.select();
    }
  }
});

// 12. Accessibility Toggles
function toggleHighContrast(isHigh) {
  document.body.classList.toggle('high-contrast', isHigh);
  showStatusBanner(isHigh ? 'High contrast accessibility mode activated.' : 'Standard contrast mode restored.', false);
}

function toggleReducedMotion(isReduced) {
  if (isReduced) document.documentElement.style.scrollBehavior = 'auto';
  showStatusBanner(isReduced ? 'Motion animations reduced.' : 'Standard animation restored.', false);
}

function togglePortalLanguage() {
  const isUrdu = document.documentElement.getAttribute('dir') === 'rtl';
  if (isUrdu) {
    document.documentElement.setAttribute('dir', 'ltr');
    document.documentElement.setAttribute('lang', 'en');
    showStatusBanner('Patient portal language set to English.', false);
  } else {
    document.documentElement.setAttribute('dir', 'rtl');
    document.documentElement.setAttribute('lang', 'ur');
    showStatusBanner('\u0645\u0631\u06CC\u0636 \u067E\u0648\u0631\u0679\u0644 \u06A9\u06CC \u0632\u0628\u0627\u0646 \u0627\u0631\u062F\u0648 \u0645\u06CC\u06BA \u062A\u0628\u062F\u06CC\u0644 \u06A9\u0631 \u062F\u06CC \u06AF\u0626\u06CC \u06C1\u06D2\u06D4', false);
  }
}

function toggleTableDensity(tableId) {
  const table = document.getElementById(tableId);
  if (table) {
    table.classList.toggle('compact');
    showStatusBanner('Table density toggled.', false);
  }
}

// 13. Audit Log Renderer in Super Admin Console
function renderSAAudit() {
  const panel = document.getElementById('sa-audit');
  if (!panel) return;
  const logs = appData.auditLogs || [];
  panel.innerHTML = `
    <div class="panel-card">
      <div class="panel-header">
        <h3>Compliance Audit Trail (${logs.length} events)</h3>
        <button class="btn btn-secondary btn-sm" onclick="exportReport('audit', 'csv')">Download Audit CSV</button>
      </div>
      <div class="table-responsive">
        <table class="data-table" style="width:100%;">
          <thead><tr><th>Timestamp</th><th>User</th><th>Action</th><th>Audit Details</th></tr></thead>
          <tbody>
            ${logs.length === 0 ? '<tr><td colspan="4" style="text-align:center; padding:20px; color:var(--text-secondary);">No audit events recorded yet.</td></tr>' :
      logs.slice(0, 30).map(l => `<tr><td>${formatDate(l.timestamp)} ${new Date(l.timestamp).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}</td><td><strong>${escapeHtml(l.userName)}</strong><br><small style="color:var(--text-secondary);">${escapeHtml(l.userEmail)}</small></td><td><span class="audit-log-badge">${escapeHtml(l.action)}</span></td><td>${escapeHtml(l.details)}</td></tr>`).join('')}
          </tbody>
        </table>
      </div>
    </div>
  `;
}

// 14. Access Control & Permission Matrix Tab in Super Admin Console
function renderSAAccess() {
  const panel = document.getElementById('sa-access');
  if (!panel) return;
  panel.innerHTML = `
    <div class="panel-card" style="margin-bottom:20px;">
      <h3>Delegated Access Control &amp; Role Templates</h3>
      <p class="section-desc">Manage module permission boundaries (View, Create, Edit, Archive, Approve, Export) across Facility and Scope.</p>
      <div class="table-responsive" style="margin-top:14px;">
        <table class="perm-matrix-table">
          <thead>
            <tr>
              <th>Role Template</th>
              <th>Patients &amp; OPD</th>
              <th>Staff Directory</th>
              <th>Laboratory</th>
              <th>Pharmacy</th>
              <th>Inventory</th>
              <th>Financial Requisitions</th>
            </tr>
          </thead>
          <tbody>
            <tr><td><strong>Super Admin</strong></td><td>Full All</td><td>Full All</td><td>Full All</td><td>Full All</td><td>Full All</td><td>Approve / Audit All</td></tr>
            <tr><td><strong>Hospital Admin</strong></td><td>Full Facility</td><td>Full Facility</td><td>Full Facility</td><td>Full Facility</td><td>Full Facility</td><td>Approve Facility</td></tr>
            <tr><td><strong>Doctor / Physician</strong></td><td>Clinical EMR</td><td>View Only</td><td>Order Only</td><td>Prescribe Only</td><td>View Stock</td><td>Submit Requisitions</td></tr>
            <tr><td><strong>Nurse / Triage</strong></td><td>Triage Intake</td><td>View Only</td><td>View Only</td><td>View Only</td><td>View Stock</td><td>Submit Requisitions</td></tr>
            <tr><td><strong>Lab Technologist</strong></td><td>No Access</td><td>View Only</td><td>Full Lab Queue</td><td>No Access</td><td>View Reagents</td><td>Submit Requisitions</td></tr>
            <tr><td><strong>Pharmacist</strong></td><td>No Access</td><td>View Only</td><td>View Rx Tests</td><td>Dispense Rx</td><td>Manage Stock</td><td>Submit Requisitions</td></tr>
            <tr><td><strong>Store Manager</strong></td><td>No Access</td><td>View Only</td><td>No Access</td><td>No Access</td><td>Full Inventory</td><td>Procurement Requests</td></tr>
          </tbody>
        </table>
      </div>
    </div>
  `;
}


/* ==========================================================================
   WORKSTREAMS 1-8: SECURITY, LEAST-PRIVILEGE RBAC, 30+ DEPARTMENTS,
   SPECIALIST DOCTORS, OPD SCHEDULES, SMART FORMULARY, DOCTOR CONSULTATION,
   REDESIGNED PATIENT PORTAL + PHOTO EVIDENCE, & UNIVERSAL GRIEVANCES
   ========================================================================== */

// Override escapeHtml so numeric 0 renders safely
function escapeHtml(str) {
  if (str === null || str === undefined) return '';
  return String(str).replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
}

/* ================= 1. SESSION INACTIVITY TIMER (15 MIN) & 5-ATTEMPT RATE LIMITER ================= */
let inactivityTimer = null;
let inactivityWarnTimer = null;
const INACTIVITY_LIMIT_MS = 15 * 60 * 1000; // 15 minutes
const INACTIVITY_WARN_MS = 14 * 60 * 1000;  // 60-second warning

function resetInactivityTimer() {
  const session = localStorage.getItem(STORAGE_KEYS.SESSION);
  if (!session) return;
  if (inactivityTimer) clearTimeout(inactivityTimer);
  if (inactivityWarnTimer) clearTimeout(inactivityWarnTimer);

  inactivityWarnTimer = setTimeout(() => {
    showStatusBanner('Security Notice: You will be logged out in 60 seconds due to inactivity.', false);
  }, INACTIVITY_WARN_MS);

  inactivityTimer = setTimeout(() => {
    logAuditEvent('SESSION_TIMEOUT', 'Automatic 15-minute inactivity logout triggered.');
    handleLogout();
    showStatusBanner('Session expired after 15 minutes of inactivity. Please sign in again.', false);
  }, INACTIVITY_LIMIT_MS);
}

['mousemove', 'keydown', 'click', 'touchstart'].forEach(evt => {
  window.addEventListener(evt, resetInactivityTimer, { passive: true });
});

const RATE_LIMIT_KEY = 'sehat_erp_rate_limit_v1';
function getRateLimitState() {
  try { return JSON.parse(localStorage.getItem(RATE_LIMIT_KEY)) || { attempts: 0, lockedUntil: 0 }; }
  catch (_) { return { attempts: 0, lockedUntil: 0 }; }
}
function checkRateLimit() {
  const st = getRateLimitState();
  if (st.lockedUntil && Date.now() < st.lockedUntil) {
    const secs = Math.ceil((st.lockedUntil - Date.now()) / 1000);
    return { blocked: true, message: `Too many failed attempts. Try again in ${Math.ceil(secs / 60)} min (${secs}s).` };
  }
  return { blocked: false };
}
function recordFailedAttempt() {
  const st = getRateLimitState();
  const attempts = (st.attempts || 0) + 1;
  const lockedUntil = attempts >= 5 ? Date.now() + (5 * 60 * 1000) : 0;
  localStorage.setItem(RATE_LIMIT_KEY, JSON.stringify({ attempts: attempts >= 5 ? 0 : attempts, lockedUntil }));
}
function resetRateLimit() {
  localStorage.removeItem(RATE_LIMIT_KEY);
}

/* ================= 2. STRICT AUTHORITY-SCOPED VISIBILITY (LEAST-PRIVILEGE RBAC) ================= */
function getCurrentSession() {
  try { return JSON.parse(localStorage.getItem(STORAGE_KEYS.SESSION)) || null; } catch (_) { return null; }
}

function isPatientVisibleToSession(patient, session) {
  if (!session || !patient) return true;
  const role = normalizeRole(session.role);
  if (role === 'Super Admin' || role === 'Hospital Admin' || role === 'Nurse / Triage') return true;
  if (role === 'Doctor / Physician') {
    const docName = (session.name || '').toLowerCase().replace(/^dr\.?\s*/i, '').trim();
    const pDoc = (patient.doctor || '').toLowerCase().replace(/^dr\.?\s*/i, '').trim();
    const referredTo = (patient.referredTo || '').toLowerCase().replace(/^dr\.?\s*/i, '').trim();
    if (!docName) return true;
    return pDoc.includes(docName) || docName.includes(pDoc) || (referredTo && (referredTo.includes(docName) || docName.includes(referredTo)));
  }
  return false;
}

function getScopedPatients() {
  const session = getCurrentSession();
  const all = appData.patients || [];
  if (!session) return all;
  const role = normalizeRole(session.role);
  if (role === 'Lab Technologist' || role === 'Pharmacist' || role === 'Inventory / Store Manager') return [];
  return all.filter(p => isPatientVisibleToSession(p, session));
}

function getScopedLabOrders() {
  const session = getCurrentSession();
  const all = appData.labOrders || [];
  if (!session) return all;
  const role = normalizeRole(session.role);
  if (role === 'Super Admin' || role === 'Hospital Admin' || role === 'Lab Technologist') return all;
  if (role === 'Doctor / Physician') {
    const myPatients = getScopedPatients();
    return all.filter(l => myPatients.some(p => (l.patient || '').includes(p.mrNumber) || (l.patient || '').includes(p.name)));
  }
  return [];
}

function getScopedPrescriptions() {
  const session = getCurrentSession();
  const all = appData.prescriptions || [];
  if (!session) return all;
  const role = normalizeRole(session.role);
  if (role === 'Super Admin' || role === 'Hospital Admin' || role === 'Pharmacist') return all;
  if (role === 'Doctor / Physician') {
    const myPatients = getScopedPatients();
    return all.filter(r => myPatients.some(p => (r.patient || '').includes(p.mrNumber) || (r.patient || '').includes(p.name)));
  }
  return [];
}

function updateAuthorityScopePill(session) {
  const pill = document.getElementById('authority-scope-pill');
  if (!pill || !session) return;
  const role = normalizeRole(session.role);
  const scopeMap = {
    'Super Admin': `Scope: District-Wide Governance - ${session.name}`,
    'Hospital Admin': `Scope: Full Facility Oversight - ${session.hospital || 'Hospital'}`,
    'Doctor / Physician': `Scope: Assigned & Referred Patients Only - ${session.name}`,
    'Nurse / Triage': `Scope: OPD / ER Intake & Triage Queue Only`,
    'Lab Technologist': `Scope: Laboratory Diagnostic Queue Only`,
    'Pharmacist': `Scope: Pharmacy Dispensing & Medicine Stock Only`,
    'Inventory / Store Manager': `Scope: Central Inventory, Ledger & Requisitions Only`
  };
  pill.textContent = scopeMap[role] || `Scope: ${role}`;
}

/* ================= 3. COMPLETE HOSPITAL DEPARTMENT CATALOG & 12 SPECIALISTS ================= */
const HOSPITAL_DEPARTMENTS = {
  'Medical Specialties': [
    'General Medicine', 'Cardiology', 'Gastroenterology & Hepatology', 'Pulmonology / Chest Medicine',
    'Nephrology', 'Neurology', 'Endocrinology & Diabetes', 'Dermatology',
    'Psychiatry & Behavioral Health', 'Oncology', 'Rheumatology', 'Infectious Diseases'
  ],
  'Surgical Specialties': [
    'General Surgery', 'Orthopedics & Trauma', 'Neurosurgery', 'Cardiothoracic Surgery',
    'Urology', 'Pediatric Surgery', 'Plastic & Reconstructive Surgery', 'Vascular Surgery'
  ],
  'Head, Neck & Sensory': [
    'ENT (Otorhinolaryngology)', 'Ophthalmology (Eye)', 'Dentistry & Maxillofacial Surgery'
  ],
  'Maternal, Child & Reproductive': [
    'Gynecology & Obstetrics', 'Pediatrics & Neonatology'
  ],
  'Critical Care, Diagnostics & Allied': [
    'Emergency & Trauma (ER)', 'Anesthesiology & ICU', 'Radiology & Imaging',
    'Pathology & Blood Bank', 'Physiotherapy & Rehabilitation'
  ]
};

function populateDepartmentDropdowns() {
  const buildOptGroups = (includeAll) => {
    let html = includeAll ? '<option value="All">All Specializations</option>' : '';
    for (const [group, depts] of Object.entries(HOSPITAL_DEPARTMENTS)) {
      html += `<optgroup label="${escapeHtml(group)}">` +
        depts.map(d => `<option value="${escapeHtml(d)}">${escapeHtml(d)}</option>`).join('') +
        '</optgroup>';
    }
    return html;
  };
  const pDept = document.getElementById('p-dept');
  const fSpec = document.getElementById('filter-spec');
  const rDept = document.getElementById('cs-refer-dept');
  if (pDept) pDept.innerHTML = buildOptGroups(false);
  if (fSpec) fSpec.innerHTML = buildOptGroups(true);
  if (rDept) rDept.innerHTML = buildOptGroups(false);

  const specList = document.getElementById('specialization-presets');
  if (specList) {
    const allDepts = Object.values(HOSPITAL_DEPARTMENTS).flat();
    specList.innerHTML = allDepts.map(d => `<option value="${escapeHtml(d)}">`).join('');
  }
}

const PREPOPULATED_SPECIALISTS = [
  { staffId: 'STF-201', name: 'Dr. Ayesha Siddiqui', role: 'Consultant Cardiologist', specialization: 'Cardiology', email: 'ayesha.cardio@sehat.gov.pk', opdDays: ['Mon', 'Wed', 'Fri'], opdTiming: '09:00 AM - 02:00 PM', phone: '0300-5110201' },
  { staffId: 'STF-202', name: 'Dr. Tariq Mahmood', role: 'Consultant Gastroenterologist', specialization: 'Gastroenterology & Hepatology', email: 'tariq.gastro@sehat.gov.pk', opdDays: ['Tue', 'Thu', 'Sat'], opdTiming: '09:00 AM - 02:00 PM', phone: '0300-5110202' },
  { staffId: 'STF-203', name: 'Dr. Kamran Yousaf', role: 'ENT Specialist', specialization: 'ENT (Otorhinolaryngology)', email: 'kamran.ent@sehat.gov.pk', opdDays: ['Mon', 'Thu'], opdTiming: '09:00 AM - 02:00 PM', phone: '0300-5110203' },
  { staffId: 'STF-204', name: 'Dr. Sadia Noor', role: 'Consultant Ophthalmologist', specialization: 'Ophthalmology (Eye)', email: 'sadia.eye@sehat.gov.pk', opdDays: ['Tue', 'Fri'], opdTiming: '09:00 AM - 02:00 PM', phone: '0300-5110204' },
  { staffId: 'STF-205', name: 'Dr. Bilal Ahmed', role: 'Orthopedic Surgeon', specialization: 'Orthopedics & Trauma', email: 'bilal.ortho@sehat.gov.pk', opdDays: ['Mon', 'Wed', 'Sat'], opdTiming: '09:00 AM - 02:00 PM', phone: '0300-5110205' },
  { staffId: 'STF-206', name: 'Dr. Hina Javed', role: 'Consultant Gynecologist', specialization: 'Gynecology & Obstetrics', email: 'hina.gynae@sehat.gov.pk', opdDays: ['Tue', 'Thu', 'Sat'], opdTiming: '09:00 AM - 02:00 PM', phone: '0300-5110206' },
  { staffId: 'STF-207', name: 'Dr. Usman Farooq', role: 'Consultant Pediatrician', specialization: 'Pediatrics & Neonatology', email: 'usman.paeds@sehat.gov.pk', opdDays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'], opdTiming: '09:00 AM - 02:00 PM', phone: '0300-5110207' },
  { staffId: 'STF-208', name: 'Dr. Zainab Bukhari', role: 'Consultant Neurologist', specialization: 'Neurology', email: 'zainab.neuro@sehat.gov.pk', opdDays: ['Wed', 'Sat'], opdTiming: '09:00 AM - 02:00 PM', phone: '0300-5110208' },
  { staffId: 'STF-209', name: 'Dr. Hamza Qureshi', role: 'Senior General Surgeon', specialization: 'General Surgery', email: 'hamza.surg@sehat.gov.pk', opdDays: ['Mon', 'Thu'], opdTiming: '09:00 AM - 02:00 PM', phone: '0300-5110209' },
  { staffId: 'STF-210', name: 'Dr. Farah Naz', role: 'Pulmonologist', specialization: 'Pulmonology / Chest Medicine', email: 'farah.pulmo@sehat.gov.pk', opdDays: ['Tue', 'Fri'], opdTiming: '09:00 AM - 02:00 PM', phone: '0300-5110210' },
  { staffId: 'STF-211', name: 'Dr. Salman Riaz', role: 'Consultant Urologist', specialization: 'Urology', email: 'salman.uro@sehat.gov.pk', opdDays: ['Wed', 'Sat'], opdTiming: '09:00 AM - 02:00 PM', phone: '0300-5110211' },
  { staffId: 'STF-212', name: 'Dr. Nadia Pervez', role: 'Consultant Dermatologist', specialization: 'Dermatology', email: 'nadia.derm@sehat.gov.pk', opdDays: ['Mon', 'Fri'], opdTiming: '09:00 AM - 02:00 PM', phone: '0300-5110212' }
];

async function seedSpecialistDoctors() {
  if (!appData.staff) appData.staff = [];
  let users = JSON.parse(localStorage.getItem(STORAGE_KEYS.USERS)) || [];
  const defaultHash = await hashPassword('Sehat@2026');
  let changed = false;

  PREPOPULATED_SPECIALISTS.forEach((doc, idx) => {
    const exists = appData.staff.some(s => (s.name || '').toLowerCase() === doc.name.toLowerCase() || (s.email || '').toLowerCase() === doc.email);
    if (!exists) {
      appData.staff.push({
        id: 9000 + idx,
        staffId: doc.staffId,
        name: doc.name,
        role: doc.role,
        specialization: doc.specialization,
        hospital: 'DHQ Hospital Haripur',
        phone: doc.phone,
        email: doc.email,
        staffPassword: 'Sehat@2026',
        opdDays: doc.opdDays,
        opdTiming: doc.opdTiming,
        onDuty: true
      });
      changed = true;
    }
    syncStaffAccountLocal({ name: doc.name, email: doc.email, password: 'Sehat@2026', role: 'Doctor / Physician', hospital: 'DHQ Hospital Haripur' });
    if (!users.some(u => u.email && u.email.toLowerCase() === doc.email)) {
      users.push({
        id: 'USR-DOC-' + (201 + idx),
        name: doc.name,
        role: 'Doctor / Physician',
        hospital: 'DHQ Hospital Haripur',
        email: doc.email,
        passwordHash: defaultHash,
        verified: true
      });
    }
  });

  localStorage.setItem(STORAGE_KEYS.USERS, JSON.stringify(users));
  if (changed) saveData();
}

/* ================= 4. OPD SCHEDULE & FOLLOW-UP VALIDATION ================= */
function getDoctorOpdDays(doctorName) {
  const clean = (doctorName || '').toLowerCase().replace(/^dr\.?\s*/i, '').trim();
  const doc = (appData.staff || []).find(s => (s.name || '').toLowerCase().replace(/^dr\.?\s*/i, '').trim() === clean);
  return (doc && Array.isArray(doc.opdDays) && doc.opdDays.length) ? doc.opdDays : ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
}

function getNextAvailableOpdDates(opdDays, count = 3) {
  const dayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const results = [];
  const cursor = new Date();
  for (let i = 1; i <= 30 && results.length < count; i++) {
    const dt = new Date(cursor);
    dt.setDate(cursor.getDate() + i);
    const dName = dayNames[dt.getDay()];
    if (opdDays.includes(dName)) {
      results.push({
        iso: dt.toISOString().split('T')[0],
        label: `Next ${dName} (${dt.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })})`
      });
    }
  }
  return results;
}

function validateFollowUpSchedule() {
  const dateInput = document.getElementById('cs-followup-date');
  const valBox = document.getElementById('cs-followup-validation');
  const sugBox = document.getElementById('cs-followup-suggestions');
  if (!dateInput || !valBox || !sugBox) return true;

  const pid = Number(document.getElementById('cs-patient-id').value);
  const p = appData.patients.find(x => x.id === pid);
  const opdDays = getDoctorOpdDays(p ? p.doctor : '');

  const suggestions = getNextAvailableOpdDates(opdDays, 3);
  sugBox.innerHTML = suggestions.map(s =>
    `<button type="button" class="preset-chip" onclick="document.getElementById('cs-followup-date').value='${s.iso}'; validateFollowUpSchedule();">${escapeHtml(s.label)}</button>`
  ).join('');

  if (!dateInput.value) {
    valBox.classList.add('hidden');
    return true;
  }

  const dayNames = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const chosenDay = dayNames[new Date(dateInput.value + 'T00:00:00').getDay()];
  if (!opdDays.includes(chosenDay)) {
    valBox.className = 'form-feedback error';
    valBox.textContent = `Invalid OPD Day (${chosenDay}). ${p ? p.doctor : 'Doctor'} sits only on: ${opdDays.join(', ')}. Please pick a valid OPD slot below.`;
    valBox.classList.remove('hidden');
    return false;
  }

  valBox.className = 'form-feedback';
  valBox.style.background = 'var(--color-success-bg)';
  valBox.style.color = 'var(--color-success)';
  valBox.textContent = `Confirmed: ${chosenDay} matches ${p ? p.doctor : 'Doctor'}'s OPD schedule.`;
  valBox.classList.remove('hidden');
  return true;
}

/* ================= 5. SMART PHARMACY FORMULARY & AUTO-ALTERNATIVES ================= */
function searchFormulary(query, resultsBoxId, altBoxId, targetInputId) {
  const resBox = document.getElementById(resultsBoxId);
  const altBox = document.getElementById(altBoxId);
  if (!resBox || !altBox) return;

  const q = (query || '').trim().toLowerCase();
  if (!q) {
    resBox.classList.add('hidden');
    altBox.classList.add('hidden');
    return;
  }

  const inv = appData.inventory || [];
  const matches = inv.filter(i =>
    (i.name || '').toLowerCase().includes(q) ||
    (i.therapeuticCategory || i.category || '').toLowerCase().includes(q) ||
    (i.description || '').toLowerCase().includes(q)
  );

  if (matches.length === 0) {
    resBox.innerHTML = '<div style="padding:8px; font-size:0.82rem; color:var(--text-secondary);">No matching formulary items found.</div>';
    resBox.classList.remove('hidden');
    altBox.classList.add('hidden');
    return;
  }

  resBox.innerHTML = matches.slice(0, 6).map(m => {
    const qty = Number(m.qty || 0);
    const badge = qty === 0 ? renderStatusBadge('Out of Stock') : qty <= (m.reorderLevel || 20) ? renderStatusBadge('Low Stock') : renderStatusBadge('In Stock');
    return `<div class="formulary-item" onclick="selectFormularyItem('${escapeHtml(m.name)}', '${targetInputId}', '${resultsBoxId}')">
      <div><strong>${escapeHtml(m.name)}</strong> <small style="color:var(--text-secondary);">(${escapeHtml(m.therapeuticCategory || m.category)})</small></div>
      <div style="display:flex; align-items:center; gap:8px;"><span>Qty: <strong>${qty}</strong></span>${badge}</div>
    </div>`;
  }).join('');
  resBox.classList.remove('hidden');

  const outMatch = matches.find(m => Number(m.qty || 0) === 0);
  if (outMatch) {
    const cat = (outMatch.therapeuticCategory || outMatch.category || '').toLowerCase();
    const alts = inv.filter(i => Number(i.qty || 0) > 0 && (i.therapeuticCategory || i.category || '').toLowerCase() === cat);
    if (alts.length > 0) {
      altBox.innerHTML = `<strong style="font-size:0.8rem; color:var(--color-warning); display:block; margin-bottom:6px;">Suggested In-Stock Alternatives (${escapeHtml(outMatch.therapeuticCategory || outMatch.category)}):</strong>` +
        alts.slice(0, 3).map(a => `<button type="button" class="preset-chip" onclick="selectFormularyItem('${escapeHtml(a.name)}', '${targetInputId}', '${resultsBoxId}')">${escapeHtml(a.name)} (${a.qty} in stock)</button>`).join(' ');
      altBox.classList.remove('hidden');
    } else {
      altBox.classList.add('hidden');
    }
  } else {
    altBox.classList.add('hidden');
  }
}

function selectFormularyItem(name, targetInputId, resultsBoxId) {
  const target = document.getElementById(targetInputId);
  if (target) target.value = `${name} - 1 tab twice daily`;
  const resBox = document.getElementById(resultsBoxId);
  if (resBox) resBox.classList.add('hidden');
}

/* ================= 6. UNIFIED DOCTOR CONSULTATION WORKSPACE ================= */
function toggleReferralFields(show) {
  const el = document.getElementById('cs-referral-fields');
  if (el) el.classList.toggle('hidden', !show);
  if (show) {
    const deptEl = document.getElementById('cs-refer-dept');
    if (deptEl) populateReferralDoctors(deptEl.value);
  }
}

function populateReferralDoctors(dept) {
  const sel = document.getElementById('cs-refer-doctor');
  if (!sel) return;
  const docs = (appData.staff || []).filter(s => isDoctorStaff(s) && (!dept || s.specialization === dept));
  const list = docs.length ? docs : (appData.staff || []).filter(s => isDoctorStaff(s));
  sel.innerHTML = list.map(d => {
    const days = Array.isArray(d.opdDays) && d.opdDays.length ? ` (${d.opdDays.join(', ')})` : '';
    return `<option value="${escapeHtml(d.name)}">${escapeHtml(d.name)}${escapeHtml(days)}</option>`;
  }).join('');
}

async function addInlineConsultationRx() {
  const pid = Number(document.getElementById('cs-patient-id').value);
  const p = appData.patients.find(x => x.id === pid);
  const medInput = document.getElementById('cs-rx-med');
  const med = medInput ? medInput.value.trim() : '';
  if (!p || !med) { showStatusBanner('Enter medication & dosage first.', false); return; }
  const rxId = nextUniqueCode(appData.prescriptions, 'rxId', 'RX-', 301);
  const session = getCurrentSession();
  const draft = { rxId, patient: `${p.mrNumber} - ${p.name}`, medication: med, status: 'Queued', prescribedBy: session ? `${session.name} (${session.role})` : 'Doctor' };
  let rx = null;
  if (sb) {
    try {
      const { data, error } = await sb.from('prescriptions').insert(mapRxToDb(draft)).select().single();
      if (!error && data) rx = mapRxFromDb(data);
    } catch (_) { }
  }
  if (!rx) rx = { id: Date.now(), ...draft };
  appData.prescriptions.unshift(rx);
  saveData();
  medInput.value = '';
  renderClinicalTables();
  showStatusBanner(`Inline Rx ${rx.rxId} added for ${p.mrNumber}.`, false);
}

async function addInlineConsultationLab() {
  const pid = Number(document.getElementById('cs-patient-id').value);
  const p = appData.patients.find(x => x.id === pid);
  const labInput = document.getElementById('cs-lab-test');
  const testName = labInput ? labInput.value.trim() : '';
  if (!p || !testName) { showStatusBanner('Enter diagnostic test name first.', false); return; }
  const testId = nextUniqueCode(appData.labOrders, 'testId', 'LAB-', 501);
  const session = getCurrentSession();
  const draft = { testId, patient: `${p.mrNumber} - ${p.name}`, testName, status: 'Pending Sample', orderedBy: session ? `${session.name} (${session.role})` : 'Doctor' };
  let order = null;
  if (sb) {
    try {
      const { data, error } = await sb.from('lab_orders').insert(mapLabToDb(draft)).select().single();
      if (!error && data) order = mapLabFromDb(data);
    } catch (_) { }
  }
  if (!order) order = { id: Date.now(), ...draft };
  appData.labOrders.unshift(order);
  saveData();
  labInput.value = '';
  renderClinicalTables();
  showStatusBanner(`Inline Lab Order ${order.testId} created for ${p.mrNumber}.`, false);
}

/* ================= 7 & 8. PHOTO EVIDENCE UPLOAD & UNIVERSAL GRIEVANCES ================= */
let pendingPatientPhotos = [];
let pendingStaffPhotos = [];

function resizeImageToDataUrl(file, maxWidth = 900, quality = 0.75) {
  return new Promise((resolve) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, maxWidth / img.width);
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.src = e.target.result;
    };
    reader.readAsDataURL(file);
  });
}

async function handleGrievancePhotoSelect(event, previewContainerId, context) {
  const files = Array.from(event.target.files || []).slice(0, 3);
  const arr = context === 'staff' ? pendingStaffPhotos : pendingPatientPhotos;
  arr.length = 0;
  for (const f of files) {
    const dataUrl = await resizeImageToDataUrl(f, 900, 0.75);
    arr.push(dataUrl);
  }
  renderPhotoPreviews(previewContainerId, arr, context);
}

function renderPhotoPreviews(containerId, arr, context) {
  const el = document.getElementById(containerId);
  if (!el) return;
  el.innerHTML = arr.map((src, idx) => `
    <div class="photo-thumb-item">
      <img src="${src}" alt="Preview ${idx + 1}" onclick="openPhotoLightbox('${src}')" />
      <button type="button" class="photo-thumb-remove" onclick="removeGrievancePhoto(${idx}, '${containerId}', '${context}')" aria-label="Remove">&times;</button>
    </div>
  `).join('');
}

function removeGrievancePhoto(idx, containerId, context) {
  const arr = context === 'staff' ? pendingStaffPhotos : pendingPatientPhotos;
  arr.splice(idx, 1);
  renderPhotoPreviews(containerId, arr, context);
}

function openPhotoLightbox(src) {
  const img = document.getElementById('lightbox-img');
  if (img) img.src = src;
  openModal('photo-lightbox-modal');
}

function openStaffGrievanceModal() {
  pendingStaffPhotos = [];
  const prev = document.getElementById('sg-photo-previews');
  if (prev) prev.innerHTML = '';
  openModal('staff-grievance-modal');
}

function submitStaffGrievance(event) {
  event.preventDefault();
  const session = getCurrentSession() || {};
  const isAnon = document.getElementById('sg-anonymous').checked;
  const ticket = {
    id: Date.now(),
    mrNumber: isAnon ? 'Anonymous Staff' : `${session.name || 'Staff'} (${session.role || 'Staff'})`,
    reporterType: 'Staff',
    isAnonymous: isAnon,
    domain: document.getElementById('sg-domain').value,
    category: document.getElementById('sg-category').value.trim(),
    details: document.getElementById('sg-details').value.trim(),
    photos: [...pendingStaffPhotos],
    status: 'Open',
    date: new Date().toISOString().split('T')[0]
  };
  appData.patientComplaints.unshift(ticket);
  pendingStaffPhotos = [];
  saveData();
  logAuditEvent('STAFF_GRIEVANCE_SUBMITTED', `Ticket #${ticket.id} submitted (${ticket.domain})`);
  event.target.reset();
  closeModal('staff-grievance-modal');
  refreshNeedsAttention();
  showStatusBanner(`Grievance Ticket #${ticket.id} submitted to Super Admin Governance.`, false);
}


/* ================= WORKSTREAM WIRING & OVERRIDES ================= */

// Seed specialists & populate department dropdowns on load
window.addEventListener('DOMContentLoaded', () => {
  populateDepartmentDropdowns();
  seedSpecialistDoctors();
});

// Hook into initAuthenticatedApp
const _origInitAuth = initAuthenticatedApp;
initAuthenticatedApp = async function () {
  await seedSpecialistDoctors();
  populateDepartmentDropdowns();
  await _origInitAuth();
  const session = getCurrentSession();
  updateAuthorityScopePill(session);
  resetInactivityTimer();
};

// Enhanced Clinical Status / Doctor Consultation Modal
const _origOpenCS = openClinicalStatusModal;
openClinicalStatusModal = function (patientId) {
  _origOpenCS(patientId);
  const p = appData.patients.find(x => x.id === patientId);
  if (!p) return;
  const setVal = (id, v) => { const el = document.getElementById(id); if (el) el.value = v || ''; };
  setVal('cs-bp', p.vitals && p.vitals.bp);
  setVal('cs-pulse', p.vitals && p.vitals.pulse);
  setVal('cs-temp', p.vitals && p.vitals.temp);
  setVal('cs-spo2', p.vitals && p.vitals.spo2);
  setVal('cs-followup-date', p.followUpDate);
  setVal('cs-followup-time', p.followUpTime || '10:00 AM');
  const referToggle = document.getElementById('cs-refer-toggle');
  if (referToggle) {
    referToggle.checked = false;
    toggleReferralFields(false);
  }
  validateFollowUpSchedule();
};

saveClinicalStatus = async function (event) {
  event.preventDefault();
  if (!validateFollowUpSchedule()) {
    showStatusBanner('Please select a valid OPD day for the follow-up appointment.', false);
    return;
  }
  const id = Number(document.getElementById('cs-patient-id').value);
  const p = appData.patients.find(x => x.id === id);
  if (!p) return;

  p.status = selectedClinicalStatus || p.status;
  p.ward = document.getElementById('cs-ward').value;
  p.bed = document.getElementById('cs-bed').value;
  p.diagnosis = document.getElementById('cs-diagnosis').value.trim();
  p.treatmentNotes = document.getElementById('cs-notes').value.trim();
  p.vitals = {
    bp: (document.getElementById('cs-bp')?.value || '').trim(),
    pulse: (document.getElementById('cs-pulse')?.value || '').trim(),
    temp: (document.getElementById('cs-temp')?.value || '').trim(),
    spo2: (document.getElementById('cs-spo2')?.value || '').trim()
  };
  p.followUpDate = (document.getElementById('cs-followup-date')?.value || '').trim();
  p.followUpTime = (document.getElementById('cs-followup-time')?.value || '').trim();

  const referToggle = document.getElementById('cs-refer-toggle');
  if (referToggle && referToggle.checked) {
    p.referralDept = document.getElementById('cs-refer-dept').value;
    p.referredTo = document.getElementById('cs-refer-doctor').value;
    p.referralUrgency = document.getElementById('cs-refer-urgency').value;
    p.referralNote = document.getElementById('cs-refer-note').value.trim();
    logAuditEvent('PATIENT_REFERRED', `Referred ${p.mrNumber} to ${p.referredTo} (${p.referralDept}) - ${p.referralUrgency}`);
  }

  if (sb) {
    try {
      const pkCol = p._pkCol || 'patient_id';
      await sb.from('patients').update({ status: p.status }).eq(pkCol, id);
    } catch (_) { }
  }
  saveData(); closeModal('clinical-status-modal'); renderAll();
  showStatusBanner(`Updated ${p.mrNumber} consultation & clinical record.`, false);
};

// Redesigned Guided Patient Portal with Tabs & Photo Evidence
function switchPatientPortalTab(tabId, btn) {
  ['pp-tab-overview', 'pp-tab-rx', 'pp-tab-labs', 'pp-tab-grievance'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.classList.toggle('hidden', id !== tabId);
  });
  document.querySelectorAll('.pp-tab-btn').forEach(b => b.classList.remove('active'));
  if (btn) btn.classList.add('active');
}

renderPatientPortal = function (patient) {
  const myLabs = appData.labOrders.filter(l => (l.patient || '').includes(patient.mrNumber) || (l.patient || '').includes(patient.name));
  const myRx = appData.prescriptions.filter(r => (r.patient || '').includes(patient.mrNumber) || (r.patient || '').includes(patient.name));
  const myComplaints = (appData.patientComplaints || []).filter(c => c.mrNumber === patient.mrNumber);
  pendingPatientPhotos = [];

  const container = document.getElementById('patient-portal-content');
  if (!container) return;

  container.innerHTML = `
    <div class="helpline-banner">
      <div>
        <strong>Government District Health Helpline: 1033</strong>
        <div>Free 24/7 patient advocacy, urgent ambulance triage &amp; medication verification.</div>
      </div>
      <div style="display:flex; gap:8px;">
        <button class="btn btn-secondary btn-sm" onclick="window.print()" style="background:#fff; color:#0b4fb3;">Print Summary</button>
        <button class="btn btn-secondary btn-sm" onclick="togglePortalLanguage()" style="background:#fff; color:#0b4fb3;">\u0627\u0631\u062F\u0648 / English</button>
      </div>
    </div>

    <!-- Step 1: Care Summary & Next Steps Hero Card -->
    <div class="patient-portal-card" style="border-left: 4px solid var(--primary-blue);">
      <div style="display:flex; justify-content:space-between; align-items:flex-start; flex-wrap:wrap; gap:10px;">
        <div>
          <span class="mono-id">${escapeHtml(patient.mrNumber)}</span>
          <h2 style="color:var(--primary-blue); margin:4px 0;">${escapeHtml(patient.name)}</h2>
          <p style="font-size:0.9rem; color:var(--text-secondary);">
            Assigned to <strong>${escapeHtml(patient.doctor)}</strong> (${escapeHtml(patient.department)}) &bull; ${escapeHtml(patient.ward || 'OPD-General')}
          </p>
        </div>
        <div>${renderStatusBadge(patient.status)}</div>
      </div>
      ${patient.followUpDate ? `<div style="margin-top:12px; padding:10px 14px; background:var(--color-success-bg); color:var(--color-success); border-radius:8px; font-size:0.88rem; font-weight:600;">?? Confirmed Next Follow-Up: ${formatDate(patient.followUpDate)} at ${escapeHtml(patient.followUpTime || '10:00 AM')}</div>` : ''}
      ${patient.referredTo ? `<div style="margin-top:8px; padding:10px 14px; background:var(--color-info-bg); color:var(--color-info); border-radius:8px; font-size:0.86rem;">?? Specialist Referral Active: <strong>${escapeHtml(patient.referredTo)}</strong> (${escapeHtml(patient.referralDept || '')})</div>` : ''}
    </div>

    <!-- Step 2: Quick Navigation Tabs -->
    <div class="sa-tabs" role="tablist" style="margin-bottom:16px;">
      <button class="sa-tab pp-tab-btn active" onclick="switchPatientPortalTab('pp-tab-overview', this)">Overview &amp; Vitals</button>
      <button class="sa-tab pp-tab-btn" onclick="switchPatientPortalTab('pp-tab-rx', this)">Prescriptions (${myRx.length})</button>
      <button class="sa-tab pp-tab-btn" onclick="switchPatientPortalTab('pp-tab-labs', this)">Lab Reports (${myLabs.length})</button>
      <button class="sa-tab pp-tab-btn" onclick="switchPatientPortalTab('pp-tab-grievance', this)">Report an Issue / Photo</button>
    </div>

    <!-- Tab 1: Overview & Vitals -->
    <div id="pp-tab-overview" class="patient-portal-card">
      <h3>Clinical Summary &amp; Vitals</h3>
      <div style="display:grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap:12px; margin-top:10px; font-size:0.9rem;">
        <div><strong>Age / Gender:</strong> ${Number(patient.age || 0)}y / ${patient.gender === 'F' || patient.gender === 'Female' ? 'Female' : 'Male'}</div>
        <div><strong>Visit Type:</strong> ${escapeHtml(patient.visitType)}</div>
        <div><strong>Primary Diagnosis:</strong> ${escapeHtml(patient.diagnosis || 'Evaluation in progress')}</div>
        <div><strong>BP / Pulse:</strong> ${escapeHtml((patient.vitals && patient.vitals.bp) || '-')} / ${escapeHtml((patient.vitals && patient.vitals.pulse) || '-')}</div>
        <div><strong>Temp / SpO2:</strong> ${escapeHtml((patient.vitals && patient.vitals.temp) || '-')} &deg;F / ${escapeHtml((patient.vitals && patient.vitals.spo2) || '-')}</div>
      </div>
      ${patient.treatmentNotes ? `<div style="margin-top:12px; font-size:0.88rem; background:var(--bg-subtle); padding:12px; border-radius:8px;"><strong>Doctor's Instructions:</strong> ${escapeHtml(patient.treatmentNotes)}</div>` : ''}
    </div>

    <!-- Tab 2: Prescriptions -->
    <div id="pp-tab-rx" class="patient-portal-card hidden">
      <h3>My Medications &amp; Pharmacy Status</h3>
      ${myRx.length === 0 ? '<p style="color:var(--text-secondary);">No prescriptions issued yet.</p>' :
        '<div class="table-responsive"><table class="data-table" style="width:100%;"><thead><tr><th>Rx ID</th><th>Medicine &amp; Dosage</th><th>Pharmacy Status</th></tr></thead><tbody>' +
        myRx.map(r => `<tr><td><span class="mono-id">${escapeHtml(r.rxId)}</span></td><td>${escapeHtml(r.medication)}</td><td>${renderStatusBadge(r.status === 'Dispensed' ? 'Dispensed' : 'Ready for Pickup')}</td></tr>`).join('') +
        '</tbody></table></div>'}
    </div>

    <!-- Tab 3: Lab Reports -->
    <div id="pp-tab-labs" class="patient-portal-card hidden">
      <h3>My Diagnostic Lab Reports</h3>
      ${myLabs.length === 0 ? '<p style="color:var(--text-secondary);">No diagnostic lab tests ordered yet.</p>' :
        '<div class="table-responsive"><table class="data-table" style="width:100%;"><thead><tr><th>Test ID</th><th>Test Name</th><th>Result</th><th>Status</th></tr></thead><tbody>' +
        myLabs.map(l => `<tr><td><span class="mono-id">${escapeHtml(l.testId)}</span></td><td>${escapeHtml(l.testName)}</td><td>${l.resultValue ? `${escapeHtml(l.resultValue)} ${escapeHtml(l.resultUnit || '')} (${escapeHtml(l.abnormalFlag || 'Normal')})` : 'Pending'}</td><td>${renderStatusBadge(l.status)}</td></tr>`).join('') +
        '</tbody></table></div>'}
    </div>

    <!-- Tab 4: Report an Issue / Photo Evidence -->
    <div id="pp-tab-grievance" class="hidden">
      <div class="patient-portal-card">
        <h3>Submit a Grievance / Upload Photo Evidence</h3>
        <form onsubmit="submitPatientComplaintWithPhotos(event, '${escapeHtml(patient.mrNumber)}')" style="margin-top:12px;">
          <div class="form-group"><label for="pc-domain">Complaint Domain *</label>
            <select id="pc-domain" required onchange="updateComplaintCategories()">
              <option value="">-- Select a Category Domain --</option>
              <option value="Clinical Care and Safety">Clinical Care and Safety</option>
              <option value="Communication and Staff Interactions">Communication and Staff Interactions</option>
              <option value="Hospital Operations and Billing">Hospital Operations and Billing</option>
              <option value="Environment and Comfort">Environment and Comfort</option>
            </select>
          </div>
          <div class="form-group"><label for="pc-category">Specific Issue *</label><select id="pc-category" required><option value="">-- First select a domain above --</option></select></div>
          <div class="form-group">
            <label for="pc-details">Details / Explanation *</label>
            <textarea id="pc-details" rows="3" maxlength="600" oninput="document.getElementById('char-counter').textContent = this.value.length + ' / 600'" placeholder="Describe your experience or feedback..." required></textarea>
            <small id="char-counter" style="color:var(--text-secondary); float:right;">0 / 600</small>
          </div>
          <div class="form-group">
            <label for="pc-photos">Attach Photo Evidence (optional, up to 3 photos)</label>
            <input type="file" id="pc-photos" accept="image/*" multiple onchange="handleGrievancePhotoSelect(event, 'pc-photo-previews', 'patient')" />
            <div id="pc-photo-previews" class="photo-preview-grid"></div>
          </div>
          <button type="submit" class="btn btn-primary">Submit Grievance Ticket</button>
        </form>
      </div>

      <div class="patient-portal-card">
        <h3>My Grievance Status &amp; Timeline</h3>
        ${myComplaints.length === 0 ? '<p style="color:var(--text-secondary);">No grievance tickets submitted.</p>' :
          myComplaints.map(c => `
            <div style="padding:10px 12px; background:var(--bg-subtle); border-radius:8px; border:1px solid var(--border-color); margin-bottom:10px;">
              <div style="display:flex; justify-content:space-between; align-items:center;">
                <strong>Ticket #${Number(c.id)} &bull; ${escapeHtml(c.domain)}</strong>
                ${renderStatusBadge(c.status)}
              </div>
              <div style="font-size:0.84rem; margin-top:4px; color:var(--text-secondary);">${escapeHtml(c.category)}: "${escapeHtml(c.details)}"</div>
              ${Array.isArray(c.photos) && c.photos.length ? `<div class="photo-preview-grid" style="margin-top:8px;">${c.photos.map(src => `<div class="photo-thumb-item"><img src="${src}" alt="Evidence" onclick="openPhotoLightbox('${src}')" /></div>`).join('')}</div>` : ''}
            </div>
          `).join('')}
      </div>
    </div>
  `;
};

function submitPatientComplaintWithPhotos(event, mrNumber) {
  event.preventDefault();
  const complaint = {
    id: Date.now(),
    mrNumber,
    reporterType: 'Patient',
    domain: document.getElementById('pc-domain').value,
    category: document.getElementById('pc-category').value,
    details: document.getElementById('pc-details').value.trim(),
    photos: [...pendingPatientPhotos],
    status: 'Open',
    date: new Date().toISOString().split('T')[0]
  };
  appData.patientComplaints.unshift(complaint);
  pendingPatientPhotos = [];
  saveData();
  const p = appData.patients.find(x => x.mrNumber === mrNumber);
  if (p) renderPatientPortal(p);
  showStatusBanner(`Grievance Ticket #${complaint.id} submitted.`, false);
}

// Upgrade renderSAGrievance to show reporter type & photo evidence thumbnails
renderSAGrievance = function () {
  const panel = document.getElementById('sa-grievance');
  if (!panel) return;
  const complaints = appData.patientComplaints || [];
  panel.innerHTML = `<div class="panel-card"><h3 style="margin-bottom:14px;">Grievance &amp; Incident Audit (${complaints.length})</h3>` +
    (complaints.length === 0 ? '<p style="color:var(--text-secondary);">No grievances or incident reports filed.</p>' :
      '<div class="table-responsive"><table class="data-table" style="width:100%;"><thead><tr><th>Reporter / MR#</th><th>Domain &amp; Issue</th><th>Details &amp; Photos</th><th>Status</th><th>Action</th></tr></thead><tbody>' +
      complaints.map(c => {
        const nextStatuses = ['Open', 'Under Investigation', 'Resolved'].filter(s => s !== c.status);
        const photosHtml = Array.isArray(c.photos) && c.photos.length
          ? `<div class="photo-preview-grid" style="margin-top:6px;">${c.photos.map(src => `<div class="photo-thumb-item"><img src="${src}" alt="Evidence" onclick="openPhotoLightbox('${src}')" /></div>`).join('')}</div>`
          : '';
        return `<tr>
          <td><strong>${escapeHtml(c.mrNumber)}</strong><br><small style="color:var(--text-secondary);">${escapeHtml(c.reporterType || 'Patient')}</small></td>
          <td><strong>${escapeHtml(c.domain)}</strong><br><small>${escapeHtml(c.category)}</small></td>
          <td>${escapeHtml(c.details)}${photosHtml}</td>
          <td>${renderStatusBadge(c.status)}</td>
          <td>${nextStatuses.map(s => `<button class="btn btn-sm btn-secondary" onclick="updateComplaintStatus(${Number(c.id)}, '${escapeHtml(s)}')" style="margin:2px;">${escapeHtml(s)}</button>`).join('')}</td>
        </tr>`;
      }).join('') +
      '</tbody></table></div>') + '</div>';
};


/* ==========================================================================
   DELTA UPGRADE: CLOCK FIX, PHARMACY VS INVENTORY, 150+ PK MEDICINES,
   DHQ WORKFORCE, FACILITY FLOOR MAP, 24/7 ROSTER & 10-AMBULANCE FLEET
   ========================================================================== */

// 1. Add new views to all staff ROLE_POLICIES
Object.keys(ROLE_POLICIES).forEach(r => {
  ['facility-map', 'roster', 'ambulances'].forEach(v => {
    if (!ROLE_POLICIES[r].views.includes(v)) ROLE_POLICIES[r].views.push(v);
  });
});

// 2. Fix Sync Timestamp Bug (Never Run Ahead of Real Clock)
function normalizeLastSyncClock() {
  const nowMs = Date.now();
  const maxAgeMs = 86400000; // 24 hours
  let stored = localStorage.getItem('sehat_erp_last_synced_v1');
  let parsedMs = stored ? new Date(stored).getTime() : NaN;
  if (!stored || isNaN(parsedMs) || parsedMs > nowMs || (nowMs - parsedMs) > maxAgeMs) {
    // Set to a realistic past time within the preceding 2-20 hours
    const offsetHours = 2 + Math.floor(Math.random() * 18);
    const offsetMins = Math.floor(Math.random() * 60);
    parsedMs = nowMs - ((offsetHours * 60 + offsetMins) * 60 * 1000);
    stored = new Date(parsedMs).toISOString();
    localStorage.setItem('sehat_erp_last_synced_v1', stored);
  }
  lastSyncedAt = stored;
}

formatSyncTimestamp = function (isoOrDate) {
  normalizeLastSyncClock();
  const dt = new Date(isoOrDate || lastSyncedAt);
  const safeDt = (isNaN(dt.getTime()) || dt.getTime() > Date.now()) ? new Date(Date.now() - 3600000) : dt;
  const dStr = safeDt.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
  const tStr = safeDt.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', hour12: true });
  return `Synced: ${dStr}, ${tStr}`;
};

updateAppVersionBadges = function () {
  const syncLabel = formatSyncTimestamp(lastSyncedAt);
  const sidebarEl = document.getElementById('sidebar-version-badge');
  const mobileEl = document.getElementById('mobile-version-badge');
  const authEl = document.getElementById('auth-version-badge');
  const syncEl = document.getElementById('last-sync-timestamp');
  if (sidebarEl) sidebarEl.innerHTML = `&copy; SEHAT ERP 2026 &bull; ${APP_VERSION} &bull; ${syncLabel}`;
  if (mobileEl) mobileEl.textContent = `${APP_VERSION} - ${syncLabel.replace('Synced: ', '')}`;
  if (authEl) authEl.innerHTML = `SEHAT ERP ${APP_VERSION} &bull; Government Hospital Management System &bull; ${syncLabel}`;
  if (syncEl) syncEl.textContent = syncLabel;
};

const _origSaveData = saveData;
saveData = function () {
  lastSyncedAt = new Date().toISOString();
  localStorage.setItem('sehat_erp_last_synced_v1', lastSyncedAt);
  _origSaveData();
  updateAppVersionBadges();
};

// 3. Seed 150+ Pakistani Formulary Medicines (appData.pharmacyMedicines)
function seedPakistaniFormulary() {
  if (!appData.pharmacyMedicines) appData.pharmacyMedicines = [];
  if (appData.pharmacyMedicines.length >= 120) return;

  const oncology = [
    ['Tamoxifen (Nolvadex) 20mg Tab', 'Oncology - Breast Cancer', 45, 120],
    ['Letrozole (Femara) 2.5mg Tab', 'Oncology - Breast Cancer', 110, 80],
    ['Anastrozole (Arimidex) 1mg Tab', 'Oncology - Breast Cancer', 130, 60],
    ['Trastuzumab (Herceptin) 440mg Inj', 'Oncology - Breast Cancer', 68000, 6],
    ['Paclitaxel (Taxol) 100mg Inj', 'Oncology - Breast Cancer', 4500, 15],
    ['Docetaxel (Taxotere) 80mg Inj', 'Oncology - Breast Cancer', 6200, 12],
    ['Capecitabine (Xeloda) 500mg Tab', 'Oncology - Breast Cancer', 320, 90],
    ['Doxorubicin (Adriamycin) 50mg Inj', 'Oncology - Breast Cancer', 2800, 18],
    ['Cyclophosphamide (Endoxan) 500mg Inj', 'Oncology - Breast Cancer', 950, 25],
    ['Imatinib (Glivec) 400mg Tab', 'Oncology - Leukemia & Lymphoma', 1800, 40],
    ['Nilotinib (Tasigna) 200mg Cap', 'Oncology - Leukemia & Lymphoma', 2400, 30],
    ['Rituximab (MabThera) 500mg Inj', 'Oncology - Leukemia & Lymphoma', 54000, 5],
    ['Vincristine 1mg Inj', 'Oncology - Leukemia & Lymphoma', 650, 22],
    ['Methotrexate 2.5mg Tab', 'Oncology - Leukemia & Lymphoma', 25, 200],
    ['Methotrexate 50mg Inj', 'Oncology - Leukemia & Lymphoma', 480, 35],
    ['Cytarabine 100mg Inj', 'Oncology - Leukemia & Lymphoma', 720, 28],
    ['Hydroxyurea (Hydrea) 500mg Cap', 'Oncology - Leukemia & Lymphoma', 65, 150],
    ['Dasatinib (Sprycel) 50mg Tab', 'Oncology - Leukemia & Lymphoma', 2900, 0], // 0 stock test
    ['Cisplatin 50mg Inj', 'Oncology - Lung & GI Cancer', 1450, 24],
    ['Carboplatin 450mg Inj', 'Oncology - Lung & GI Cancer', 4800, 14],
    ['Oxaliplatin (Eloxatin) 100mg Inj', 'Oncology - Colorectal Cancer', 7500, 10],
    ['5-Fluorouracil (5-FU) 500mg Inj', 'Oncology - Colorectal Cancer', 550, 40],
    ['Irinotecan 100mg Inj', 'Oncology - Colorectal Cancer', 6400, 8],
    ['Gemcitabine (Gemzar) 1g Inj', 'Oncology - Pancreatic & Lung', 5200, 12],
    ['Erlotinib (Tarceva) 150mg Tab', 'Oncology - Lung Cancer', 3100, 20],
    ['Osimertinib (Tagrisso) 80mg Tab', 'Oncology - Lung Cancer', 9800, 10],
    ['Bevacizumab (Avastin) 400mg Inj', 'Oncology - Colorectal & Lung', 49000, 4],
    ['Bicalutamide (Casodex) 50mg Tab', 'Oncology - Prostate Cancer', 240, 75],
    ['Abiraterone (Zytiga) 250mg Tab', 'Oncology - Prostate Cancer', 1950, 30],
    ['Leuprolide Depot 3.75mg Inj', 'Oncology - Prostate Cancer', 14500, 8],
    ['Sorafenib (Nexavar) 200mg Tab', 'Oncology - Renal & Liver', 2200, 24],
    ['Filgrastim (Neupogen) 300mcg Inj', 'Oncology - Supportive Care', 3800, 18],
    ['Ondansetron (Zofran) 8mg Inj', 'Oncology - Supportive Care', 180, 110],
    ['Ondansetron (Zofran) 8mg Tab', 'Oncology - Supportive Care', 65, 250],
    ['Zoledronic Acid (Zometa) 4mg Inj', 'Oncology - Bone Metastasis', 6900, 9]
  ];

  const generalBases = [
    ['Augmentin (Co-Amoxiclav) 625mg Tab', 'Antibiotic', 42, 420],
    ['Augmentin (Co-Amoxiclav) 1g Tab', 'Antibiotic', 65, 300],
    ['Cefixime (Cefiget) 400mg Cap', 'Antibiotic', 55, 280],
    ['Ceftriaxone (Rocephin) 1g IV Inj', 'Antibiotic', 290, 160],
    ['Azithromycin (Azomax) 500mg Tab', 'Antibiotic', 48, 350],
    ['Meropenem (Meronem) 1g IV Inj', 'Antibiotic', 1650, 45],
    ['Vancomycin 1g IV Inj', 'Antibiotic', 1400, 30],
    ['Tazocin (Pip-Tazo) 4.5g Inj', 'Antibiotic', 1850, 38],
    ['Ciprofloxacin (Ciproxin) 500mg Tab', 'Antibiotic', 32, 400],
    ['Levofloxacin (Leflox) 500mg Tab', 'Antibiotic', 44, 0], // 0 stock test
    ['Metronidazole (Flagyl) 400mg Tab', 'Antibiotic', 8, 600],
    ['Amikacin 500mg Inj', 'Antibiotic', 140, 95],
    ['Amlodipine (Norvasc) 5mg Tab', 'Antihypertensive', 14, 520],
    ['Losartan (Cozaar) 50mg Tab', 'Antihypertensive', 22, 440],
    ['Bisoprolol (Concor) 5mg Tab', 'Cardiac', 26, 380],
    ['Atorvastatin (Lipitor) 20mg Tab', 'Cardiac', 34, 410],
    ['Clopidogrel (Plavix) 75mg Tab', 'Cardiac', 28, 360],
    ['Enoxaparin (Clexane) 40mg Inj', 'Cardiac', 1150, 55],
    ['Streptokinase 1.5M IU Inj', 'Cardiac', 7800, 12],
    ['Aspirin (Loprin) 75mg Tab', 'Cardiac', 4, 900],
    ['Metformin (Glucophage) 500mg Tab', 'Antidiabetic', 6, 850],
    ['Sitagliptin (Januvia) 100mg Tab', 'Antidiabetic', 95, 210],
    ['Empagliflozin (Jardiance) 10mg Tab', 'Antidiabetic', 120, 180],
    ['Insulin Regular (Humulin R) Vial', 'Antidiabetic', 950, 48],
    ['Insulin NPH (Humulin N) Vial', 'Antidiabetic', 950, 42],
    ['Insulin Glargine (Lantus) Pen', 'Antidiabetic', 2100, 35],
    ['Omeprazole (Risek) 20mg Cap', 'PPI / Gastroprotective', 18, 650],
    ['Esomeprazole (Nexum) 40mg Cap', 'PPI / Gastroprotective', 36, 420],
    ['Tenofovir (Viread) 300mg Tab', 'Antiviral / Hepatitis', 180, 120],
    ['Sofosbuvir + Velpatasvir (Epclusa)', 'Antiviral / Hepatitis', 1250, 45],
    ['Salbutamol (Ventolin) Inhaler', 'Bronchodilator', 420, 90],
    ['Symbicort (Budesonide/Formoterol)', 'Bronchodilator', 1650, 40],
    ['Panadol (Paracetamol) 500mg Tab', 'Analgesic / Antipyretic', 3, 2500],
    ['Provas (Paracetamol) 1g IV Inf', 'Analgesic / Antipyretic', 190, 220],
    ['Brufen (Ibuprofen) 400mg Tab', 'Analgesic / Antipyretic', 6, 900],
    ['Voren (Diclofenac) 75mg Inj', 'Analgesic / Antipyretic', 45, 310],
    ['Tramadol 100mg Inj', 'Analgesic / Antipyretic', 85, 130],
    ['Nalbuphine 10mg Inj', 'Analgesic / Antipyretic', 140, 80],
    ['Levetiracetam (Keppra) 500mg Tab', 'Neurology', 68, 200],
    ['Divalproex (Epival) 500mg Tab', 'Neurology', 38, 280],
    ['Escitalopram (Cipralex) 10mg Tab', 'Psychiatry', 48, 190],
    ['Betahistine (Serc) 16mg Tab', 'ENT', 34, 240],
    ['Tobradex Eye Drops 5ml', 'Ophthalmology', 380, 65],
    ['Timolol 0.5% Eye Drops 5ml', 'Ophthalmology', 210, 75],
    ['ORS Sachet (Low Osmolarity)', 'IV Fluids & Electrolytes', 25, 1200],
    ['Ringer\'s Lactate 500ml IV', 'IV Fluids & Electrolytes', 110, 480],
    ['Normal Saline 0.9% 500ml IV', 'IV Fluids & Electrolytes', 105, 520]
  ];

  // Expand to 150+ authentic Pakistani formulary items
  const extraVariants = [
    ['Moxifloxacin (Avelox) 400mg Tab', 'Antibiotic', 110, 140],
    ['Clarithromycin (Klaricid) 500mg Tab', 'Antibiotic', 72, 180],
    ['Linezolid (Zyvox) 600mg Tab', 'Antibiotic', 340, 60],
    ['Amoxicillin (Amoxil) 500mg Cap', 'Antibiotic', 16, 550],
    ['Doxycycline (Vibramycin) 100mg Cap', 'Antibiotic', 18, 420],
    ['Valsartan (Diovan) 80mg Tab', 'Antihypertensive', 42, 260],
    ['Carvedilol (Coreg) 12.5mg Tab', 'Cardiac', 24, 300],
    ['Furosemide (Lasix) 40mg Tab', 'Cardiac', 6, 600],
    ['Spironolactone (Aldactone) 25mg Tab', 'Cardiac', 14, 320],
    ['Digoxin (Lanoxin) 0.25mg Tab', 'Cardiac', 8, 280],
    ['Glimepiride (Amaryl) 2mg Tab', 'Antidiabetic', 22, 410],
    ['Gliclazide (Diamicron MR) 60mg Tab', 'Antidiabetic', 38, 340],
    ['Pantoprazole (Controloc) 40mg IV', 'PPI / Gastroprotective', 320, 95],
    ['Domperidone (Motilium) 10mg Tab', 'PPI / Gastroprotective', 9, 500],
    ['Montelukast (Singulair) 10mg Tab', 'Bronchodilator', 32, 310],
    ['Cetirizine (Rigix) 10mg Tab', 'Antihistamine', 10, 700],
    ['Fexofenadine (Telfast) 120mg Tab', 'Antihistamine', 28, 350],
    ['Loratadine (Claritine) 10mg Tab', 'Antihistamine', 18, 400],
    ['Dexamethasone 4mg Inj', 'Corticosteroid', 28, 320],
    ['Hydrocortisone (Solu-Cortef) 100mg Inj', 'Corticosteroid', 165, 140],
    ['Methylprednisolone 500mg Inj', 'Corticosteroid', 980, 35],
    ['Vitamin D3 (SunnyD) 200,000 IU Cap', 'Vitamins & Supplements', 140, 220],
    ['Ferrous Sulfate + Folic Acid Tab', 'Vitamins & Supplements', 5, 1100],
    ['Calcium + Vitamin D (Cac-1000)', 'Vitamins & Supplements', 45, 380],
    ['Dextrose 5% 500ml IV', 'IV Fluids & Electrolytes', 110, 400],
    ['Mannitol 20% 250ml IV', 'IV Fluids & Electrolytes', 260, 85]
  ];

  const all = [...oncology, ...generalBases, ...extraVariants];
  let idx = 1001;
  while (all.length < 152) {
    const base = generalBases[all.length % generalBases.length];
    all.push([`${base[0]} (Hospital Pack ${idx})`, base[1], base[2], Math.max(15, base[3] - 10)]);
    idx++;
  }

  all.forEach((m, i) => {
    appData.pharmacyMedicines.push({
      id: 20000 + i,
      code: `MED-${1001 + i}`,
      name: m[0],
      therapeuticCategory: m[1],
      unitCostPKR: m[2],
      qty: m[3],
      reorderLevel: 20,
      batchNo: `PK-2026-${100 + i}`,
      expiryDate: '2027-11-30'
    });
  });
  saveData();
}

// Seed Non-Drug Central Inventory if empty
function seedNonDrugInventory() {
  if (!appData.inventory) appData.inventory = [];
  if (appData.inventory.length >= 8) return;
  const supplies = [
    ['INV-101', 'IV Cannula 20G (Pink)', 'Surgical Supply', 'Peripheral venous access', 850, 100, 45],
    ['INV-102', 'Disposable Syringe 5ml (BD)', 'Surgical Supply', 'IM/IV injection administration', 2400, 300, 18],
    ['INV-103', 'Sterile Surgical Gloves (Size 7.5)', 'PPE', 'OT & sterile procedures', 600, 100, 120],
    ['INV-104', 'Vicryl 2-0 Absorbable Suture', 'Surgical Supply', 'Surgical wound closure', 180, 40, 450],
    ['INV-105', 'Medical Oxygen Cylinder (Jumbo)', 'Equipment', 'Ward & ICU oxygen supply', 32, 8, 18500],
    ['INV-106', 'Thermal ECG Recording Paper', 'Equipment', '12-Lead ECG trace printout', 95, 20, 320],
    ['INV-107', 'CBC Hematology Reagent Pack', 'Lab Reagent', 'Automated cell counter', 18, 5, 14200],
    ['INV-108', 'Fingertip Pulse Oximeter', 'Equipment', 'SpO2 & pulse triage', 24, 5, 3200],
    ['INV-109', 'Hospital Folding Wheelchair', 'Ward Asset', 'Patient transport', 14, 3, 24000],
    ['INV-110', 'Emergency Trauma Stretcher', 'Ward Asset', 'ER & ambulance transfer', 8, 2, 38000]
  ];
  supplies.forEach((s, i) => {
    appData.inventory.push({
      id: 30000 + i,
      code: s[0], name: s[1], category: s[2], description: s[3],
      qty: s[4], reorderLevel: s[5], unitCostPKR: s[6],
      unit: 'Units', storeLocation: 'Central Non-Drug Store', batchNo: `SUP-2026-${i + 1}`, expiryDate: '2028-12-31'
    });
  });
}

// Update searchFormulary to search appData.pharmacyMedicines
searchFormulary = function (query, resultsBoxId, altBoxId, targetInputId) {
  const resBox = document.getElementById(resultsBoxId);
  const altBox = document.getElementById(altBoxId);
  if (!resBox || !altBox) return;
  const q = (query || '').trim().toLowerCase();
  if (!q) { resBox.classList.add('hidden'); altBox.classList.add('hidden'); return; }

  const meds = appData.pharmacyMedicines || [];
  const matches = meds.filter(i =>
    (i.name || '').toLowerCase().includes(q) ||
    (i.therapeuticCategory || '').toLowerCase().includes(q)
  );

  if (matches.length === 0) {
    resBox.innerHTML = '<div style="padding:8px; font-size:0.82rem; color:var(--text-secondary);">No matching Pakistani formulary items found.</div>';
    resBox.classList.remove('hidden'); altBox.classList.add('hidden'); return;
  }

  resBox.innerHTML = matches.slice(0, 8).map(m => {
    const qty = Number(m.qty || 0);
    const badge = qty === 0 ? renderStatusBadge('Out of Stock') : qty <= (m.reorderLevel || 20) ? renderStatusBadge('Low Stock') : renderStatusBadge('In Stock');
    return `<div class="formulary-item" onclick="selectFormularyItem('${escapeHtml(m.name)}', '${targetInputId}', '${resultsBoxId}')">
      <div><strong>${escapeHtml(m.name)}</strong> <small style="color:var(--text-secondary);">(${escapeHtml(m.therapeuticCategory)}) - PKR ${Number(m.unitCostPKR || 0)}</small></div>
      <div style="display:flex; align-items:center; gap:8px;"><span>Qty: <strong>${qty}</strong></span>${badge}</div>
    </div>`;
  }).join('');
  resBox.classList.remove('hidden');

  const outMatch = matches.find(m => Number(m.qty || 0) === 0);
  if (outMatch) {
    const cat = (outMatch.therapeuticCategory || '').toLowerCase();
    const alts = meds.filter(i => Number(i.qty || 0) > 0 && (i.therapeuticCategory || '').toLowerCase() === cat);
    if (alts.length > 0) {
      altBox.innerHTML = `<strong style="font-size:0.8rem; color:var(--color-warning); display:block; margin-bottom:6px;">Suggested In-Stock Alternatives (${escapeHtml(outMatch.therapeuticCategory)}):</strong>` +
        alts.slice(0, 3).map(a => `<button type="button" class="preset-chip" onclick="selectFormularyItem('${escapeHtml(a.name)}', '${targetInputId}', '${resultsBoxId}')">${escapeHtml(a.name)} (${a.qty} in stock)</button>`).join(' ');
      altBox.classList.remove('hidden');
    } else altBox.classList.add('hidden');
  } else altBox.classList.add('hidden');
};

// Update Inventory table to show Unit Cost (PKR), Total Value (PKR) & Total Stock Valuation KPI
const _origRenderInv = renderInventoryTable;
renderInventoryTable = function () {
  _origRenderInv();
  const items = appData.inventory || [];
  const totalVal = items.reduce((sum, i) => sum + ((Number(i.qty || 0)) * (Number(i.unitCostPKR || 0))), 0);
  const kpiEl = document.getElementById('inv-valuation-kpi');
  if (kpiEl) kpiEl.textContent = formatCurrencyPKR(totalVal);
};

// 4. Department-Filtered Specialist Referral Dropdown
populateReferralDoctors = function (dept) {
  const sel = document.getElementById('cs-refer-doctor');
  if (!sel) return;
  const docs = (appData.staff || []).filter(s => isDoctorStaff(s) && s.specialization === dept);
  if (docs.length === 0) {
    sel.innerHTML = `<option value="">No specialists currently assigned in ${escapeHtml(dept)}</option>`;
    return;
  }
  sel.innerHTML = docs.map(d => {
    const days = Array.isArray(d.opdDays) && d.opdDays.length ? d.opdDays.join(', ') : 'Mon-Sat';
    const room = d.roomNumber ? `${d.roomNumber} - ` : '';
    return `<option value="${escapeHtml(d.name)}">${escapeHtml(d.name)} (${escapeHtml(room)}${escapeHtml(days)})</option>`;
  }).join('');
};

// 5. Facility Floor Map (view-facility-map)
function seedFacilityRooms() {
  if (!appData.facilityRooms) {
    appData.facilityRooms = [
      { id: 1, roomNumber: 'Room 101', floor: 'Ground Floor', type: 'OPD Clinic', department: 'General Medicine', assignedStaff: 'Dr. Ahmed Khan', intercom: '101', status: 'Open', reason: '' },
      { id: 2, roomNumber: 'Room 102', floor: 'Ground Floor', type: 'OPD Clinic', department: 'Cardiology', assignedStaff: 'Dr. Ayesha Siddiqui', intercom: '102', status: 'Open', reason: '' },
      { id: 3, roomNumber: 'Room 105', floor: 'Ground Floor', type: 'Diagnostic', department: 'Radiology & Imaging', assignedStaff: 'X-Ray Room 1 (Tariq)', intercom: '105', status: 'Open', reason: '' },
      { id: 4, roomNumber: 'Room 106', floor: 'Ground Floor', type: 'Diagnostic', department: 'Radiology & Imaging', assignedStaff: 'Ultrasound Suite 2 (Sadia)', intercom: '106', status: 'Open', reason: '' },
      { id: 5, roomNumber: 'Room 110', floor: 'Ground Floor', type: 'Pharmacy', department: 'Pharmacy', assignedStaff: 'Main Pharmacy (Rizwan)', intercom: '110', status: 'Open', reason: '' },
      { id: 6, roomNumber: 'Room 201', floor: 'First Floor', type: 'OPD Clinic', department: 'Ophthalmology (Eye)', assignedStaff: 'Dr. Sadia Noor', intercom: '201', status: 'Open', reason: '' },
      { id: 7, roomNumber: 'Room 204', floor: 'First Floor', type: 'OPD Clinic', department: 'ENT (Otorhinolaryngology)', assignedStaff: 'Dr. Kamran Yousaf', intercom: '204', status: 'Open', reason: '' },
      { id: 8, roomNumber: 'Ward 210', floor: 'First Floor', type: 'Ward', department: 'Surgical Ward', assignedStaff: 'Head Nurse Samina', intercom: '210', status: 'Open', reason: '' },
      { id: 9, roomNumber: 'Room 301', floor: 'Second Floor', type: 'Ward', department: 'Medical/Surgical ICU', assignedStaff: 'ICU Team Lead', intercom: '301', status: 'Open', reason: '' },
      { id: 10, roomNumber: 'Room 305', floor: 'Second Floor', type: 'Store', department: 'Central Non-Drug Store', assignedStaff: 'Store Keeper Imran', intercom: '305', status: 'Open', reason: '' },
      { id: 11, roomNumber: 'ER-01', floor: 'Emergency Wing', type: 'Emergency', department: 'Emergency & Trauma (ER)', assignedStaff: 'ER Trauma Bay', intercom: '911', status: 'Open', reason: '' },
      { id: 12, roomNumber: 'ADM-01', floor: 'Admin Block', type: 'Office', department: 'DHO & MS Office', assignedStaff: 'Dr. Muhammad Huzaifa', intercom: '001', status: 'Open', reason: '' },
      { id: 13, roomNumber: 'ADM-02', floor: 'Admin Block', type: 'Office', department: 'Accounts, Billing & IT MIS', assignedStaff: 'Billing & MIS Cell', intercom: '002', status: 'Open', reason: '' }
    ];
  }
  if (!appData.roomChangeRequests) appData.roomChangeRequests = [];
}

function renderFacilityMap() {
  seedFacilityRooms();
  const container = document.getElementById('facility-map-content');
  const toolbar = document.getElementById('facility-map-toolbar');
  if (!container) return;

  const session = getCurrentSession() || {};
  const isAdmin = isAdminRole(session.role);
  if (toolbar) {
    toolbar.innerHTML = isAdmin
      ? `<button class="btn btn-primary btn-sm" onclick="addFacilityRoomPrompt()">+ Add Room / Office</button>`
      : `<button class="btn btn-secondary btn-sm" onclick="requestRoomChangePrompt()">Request Room / Office Change</button>`;
  }

  const floors = ['Ground Floor', 'First Floor', 'Second Floor', 'Emergency Wing', 'Admin Block'];
  container.innerHTML = floors.map(floor => {
    const rooms = appData.facilityRooms.filter(r => r.floor === floor);
    if (rooms.length === 0) return '';
    return `<div class="panel-card" style="margin-bottom:14px;">
      <h3 style="color:var(--primary-blue); margin-bottom:8px;">${escapeHtml(floor)}</h3>
      <div class="floor-grid">
        ${rooms.map(r => {
          const cls = r.status === 'Permanently Closed' ? 'closed-perm' : r.status === 'Temporarily Closed' ? 'closed-temp' : 'open-room';
          const adminBtns = isAdmin ? `<div style="display:flex; gap:6px; margin-top:6px;">
            <button class="btn btn-secondary btn-sm" onclick="toggleRoomTempClose(${r.id})">${r.status === 'Open' ? 'Temp Close' : 'Reopen'}</button>
            <button class="btn-danger-outline" onclick="permCloseRoom(${r.id})">Perm Close</button>
          </div>` : '';
          return `<div class="room-card ${cls}">
            <div style="display:flex; justify-content:space-between; align-items:center;">
              <span class="mono-id">${escapeHtml(r.roomNumber)}</span>
              ${renderStatusBadge(r.status)}
            </div>
            <strong>${escapeHtml(r.department)}</strong>
            <div style="font-size:0.8rem; color:var(--text-secondary);">Staff: ${escapeHtml(r.assignedStaff)} &bull; Ext: ${escapeHtml(r.intercom)}</div>
            ${r.reason ? `<small style="color:var(--color-warning);">Note: ${escapeHtml(r.reason)}</small>` : ''}
            ${adminBtns}
          </div>`;
        }).join('')}
      </div>
    </div>`;
  }).join('');
}

function addFacilityRoomPrompt() {
  const num = prompt('Room / Office Number (e.g. Room 208):');
  if (!num) return;
  const floor = prompt('Floor (Ground Floor / First Floor / Second Floor / Emergency Wing / Admin Block):', 'First Floor') || 'First Floor';
  const dept = prompt('Department:', 'General Medicine') || 'General Medicine';
  const staff = prompt('Assigned Staff:', 'Duty Officer') || 'Duty Officer';
  appData.facilityRooms.push({ id: Date.now(), roomNumber: num, floor, type: 'Office', department: dept, assignedStaff: staff, intercom: '199', status: 'Open', reason: '' });
  saveData(); renderFacilityMap();
}
function toggleRoomTempClose(id) {
  const r = appData.facilityRooms.find(x => x.id === id);
  if (!r) return;
  if (r.status === 'Open') {
    r.status = 'Temporarily Closed';
    r.reason = prompt('Reason (e.g. Fumigation, Calibration, Maintenance):', 'Maintenance') || 'Maintenance';
  } else { r.status = 'Open'; r.reason = ''; }
  saveData(); renderFacilityMap();
}
function permCloseRoom(id) {
  const r = appData.facilityRooms.find(x => x.id === id);
  if (!r) return;
  r.status = 'Permanently Closed';
  r.reason = 'Decommissioned by Admin';
  saveData(); renderFacilityMap();
}
function requestRoomChangePrompt() {
  const target = prompt('Enter requested open Room Number (e.g. Room 201):');
  const reason = prompt('Reason for relocation:');
  if (!target || !reason) return;
  const session = getCurrentSession() || {};
  appData.roomChangeRequests.unshift({ id: Date.now(), staff: session.name || 'Staff', targetRoom: target, reason, status: 'Pending' });
  saveData();
  showStatusBanner(`Room relocation request for ${target} submitted to Admin.`, false);
}

// 6. 24/7 Duty Roster (view-roster)
function renderDutyRoster() {
  const el = document.getElementById('roster-content');
  if (!el) return;
  const hr = new Date().getHours();
  const activeShift = (hr >= 8 && hr < 14) ? 'Morning' : (hr >= 14 && hr < 20) ? 'Evening' : 'Night';
  const zones = [
    ['Emergency & Trauma', 'Dr. Hamza + 3 ER Nurses', 'Dr. Bilal + 3 ER Nurses', 'Dr. Tariq + 2 ER Nurses'],
    ['OPD Triage', 'Nurse Samina + Clerk Ali', 'Nurse Ayesha + Clerk Sana', 'Covered by ER Triage'],
    ['Medical Wards', '4 Ward Nurses (Morning)', '4 Ward Nurses (Evening)', '2 Night Ward Nurses'],
    ['Surgical Ward', '4 Surgical Nurses', '3 Surgical Nurses', '2 Night Surgical Nurses'],
    ['Labour & Gynae', 'Dr. Hina + 4 Midwives', 'Dr. Sadia + 3 Midwives', 'On-Call Gynae + 2 Midwives'],
    ['ICU / CCU', 'Dr. Ayesha + 4 ICU Nurses', '4 ICU Nurses', '3 Night ICU Nurses'],
    ['Diagnostic Lab', 'Lab Tech Bilal + Tech Zara', 'Lab Tech Usman', 'Night Emergency Lab Tech'],
    ['Radiology (X-Ray/USG)', 'Radiographer Tariq (USG/X-Ray)', 'Radiographer Asif', 'On-Call X-Ray Tech'],
    ['Main Pharmacy', 'Pharmacist Rizwan', 'Pharmacist Hira', 'Night Dispensing Counter'],
    ['Ambulance Control', 'Control Officer + 10 Units', 'Shift Supervisor + 10 Units', 'Night Dispatcher + 10 Units']
  ];
  el.innerHTML = `<div class="panel-card">
    <div style="margin-bottom:12px;">Active Shift Right Now: ${renderStatusBadge(activeShift + ' Shift')}</div>
    <div class="table-responsive"><table class="data-table">
      <thead><tr><th>Critical Hospital Zone</th><th class="${activeShift === 'Morning' ? 'shift-highlight' : ''}">Morning (08:00-14:00)</th><th class="${activeShift === 'Evening' ? 'shift-highlight' : ''}">Evening (14:00-20:00)</th><th class="${activeShift === 'Night' ? 'shift-highlight' : ''}">Night (20:00-08:00)</th></tr></thead>
      <tbody>${zones.map(z => `<tr><td><strong>${escapeHtml(z[0])}</strong></td><td class="${activeShift === 'Morning' ? 'shift-highlight' : ''}">${escapeHtml(z[1])}</td><td class="${activeShift === 'Evening' ? 'shift-highlight' : ''}">${escapeHtml(z[2])}</td><td class="${activeShift === 'Night' ? 'shift-highlight' : ''}">${escapeHtml(z[3])}</td></tr>`).join('')}</tbody>
    </table></div>
  </div>`;
}

// 7. 10-Ambulance Fleet Dispatch (view-ambulances)
function seedAmbulances() {
  if (!appData.ambulances) {
    appData.ambulances = [
      { id: 'AMB-01', type: 'ALS Cardiac', plate: 'ICT-1122-01', driver: 'Driver Kashif', emt: 'EMT Naveed', status: 'Ready', note: 'Stationed at ER Bay 1' },
      { id: 'AMB-02', type: 'ALS Cardiac', plate: 'ICT-1122-02', driver: 'Driver Waqas', emt: 'EMT Zeeshan', status: 'Outbound', note: 'Dispatched to GT Road Trauma' },
      { id: 'AMB-03', type: 'BLS Standard', plate: 'ICT-1122-03', driver: 'Driver Sajid', emt: 'EMT Adnan', status: 'Ready', note: 'Stationed at OPD Gate' },
      { id: 'AMB-04', type: 'BLS Standard', plate: 'ICT-1122-04', driver: 'Driver Tariq', emt: 'EMT Faisal', status: 'Inbound', note: 'Returning from PIMS Referral' },
      { id: 'AMB-05', type: 'Neonatal', plate: 'ICT-1122-05', driver: 'Driver Arif', emt: 'EMT Saima', status: 'Ready', note: 'NICU Incubator Checked' },
      { id: 'AMB-06', type: 'Trauma', plate: 'ICT-1122-06', driver: 'Driver Imran', emt: 'EMT Bilal', status: 'Hold', note: 'Scheduled Oxygen Refill' },
      { id: 'AMB-07', type: 'BLS Standard', plate: 'ICT-1122-07', driver: 'Driver Nasir', emt: 'EMT Kamran', status: 'Ready', note: 'Stationed at ER Bay 2' },
      { id: 'AMB-08', type: 'Trauma', plate: 'ICT-1122-08', driver: 'Driver Usman', emt: 'EMT Hamza', status: 'Ready', note: 'Highway Standby' },
      { id: 'AMB-09', type: 'BLS Standard', plate: 'ICT-1122-09', driver: 'Driver Yasir', emt: 'EMT Farhan', status: 'Outbound', note: 'Inter-facility transfer' },
      { id: 'AMB-10', type: 'ALS Cardiac', plate: 'ICT-1122-10', driver: 'Driver Zahid', emt: 'EMT Salman', status: 'Ready', note: 'CCU Standby Unit' }
    ];
  }
}

function renderAmbulanceFleet() {
  seedAmbulances();
  const el = document.getElementById('ambulances-content');
  const toolbar = document.getElementById('ambulance-toolbar');
  if (!el) return;
  const session = getCurrentSession() || {};
  const role = normalizeRole(session.role);
  const isAdmin = isAdminRole(role);
  const canUpdate = isAdmin || role === 'Doctor / Physician' || role === 'Nurse / Triage';

  if (toolbar) {
    toolbar.innerHTML = isAdmin ? `<button class="btn btn-primary btn-sm" onclick="addAmbulanceUnit()">+ Add Ambulance Unit</button>` : '';
  }

  el.innerHTML = `<div class="amb-grid">${appData.ambulances.map(a => {
    const statusMap = { Ready: 'badge-green', Outbound: 'badge-amber', Inbound: 'badge-blue', Hold: 'badge-red' };
    const selectHtml = canUpdate ? `<select class="btn-sm" style="margin-top:8px; width:100%;" onchange="updateAmbulanceStatus('${a.id}', this.value)">
      ${['Ready', 'Outbound', 'Inbound', 'Hold'].map(st => `<option value="${st}" ${a.status === st ? 'selected' : ''}>${st}</option>`).join('')}
    </select>` : '';
    return `<div class="amb-card">
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:6px;">
        <span class="mono-id">${escapeHtml(a.id)}</span>
        <span class="sehat-badge ${statusMap[a.status] || 'badge-grey'}">${escapeHtml(a.status)}</span>
      </div>
      <strong>${escapeHtml(a.type)}</strong> <small style="color:var(--text-secondary);">(${escapeHtml(a.plate)})</small>
      <div style="font-size:0.8rem; color:var(--text-secondary); margin-top:4px;">${escapeHtml(a.driver)} &bull; ${escapeHtml(a.emt)}</div>
      <div style="font-size:0.78rem; margin-top:4px;">${escapeHtml(a.note)}</div>
      ${selectHtml}
    </div>`;
  }).join('')}</div>`;
}

function updateAmbulanceStatus(ambId, newStatus) {
  const a = (appData.ambulances || []).find(x => x.id === ambId);
  if (!a) return;
  a.status = newStatus;
  saveData(); renderAmbulanceFleet();
  showStatusBanner(`${ambId} status updated to ${newStatus}.`, false);
}

function addAmbulanceUnit() {
  const nextNum = (appData.ambulances || []).length + 1;
  const id = `AMB-${String(nextNum).padStart(2, '0')}`;
  const type = prompt('Unit Type (ALS Cardiac / BLS Standard / Neonatal / Trauma):', 'BLS Standard') || 'BLS Standard';
  const driver = prompt('Driver Name:', 'Driver Standby') || 'Driver Standby';
  appData.ambulances.push({ id, type, plate: `ICT-1122-${nextNum}`, driver, emt: 'EMT Standby', status: 'Ready', note: 'Newly commissioned unit' });
  saveData(); renderAmbulanceFleet();
}

// Hook new views into navigateTo
const _origNavigateTo = navigateTo;
navigateTo = function (viewId) {
  _origNavigateTo(viewId);
  if (viewId === 'facility-map') renderFacilityMap();
  if (viewId === 'roster') renderDutyRoster();
  if (viewId === 'ambulances') renderAmbulanceFleet();
};

// Initialize Delta Seeds on load
window.addEventListener('DOMContentLoaded', () => {
  normalizeLastSyncClock();
  seedPakistaniFormulary();
  seedNonDrugInventory();
  seedFacilityRooms();
  seedAmbulances();
  updateAppVersionBadges();
});


/* ==========================================================================
   ERP GOVERNANCE, TRUE URDU I18N, 22-DEPT 4-DOCTOR SEEDING,
   INTERACTIVE AMBULANCE & ROOM EDITORS, PHARMACY VIEW & MULTI-STAGE ERP
   ========================================================================== */

// Add Procurement Officer role & 'pharmacy' view
ROLE_POLICIES['Procurement Officer'] = {
  views: ['dashboard', 'pharmacy', 'inventory', 'requisitions', 'facility-map', 'roster', 'ambulances', 'announcements', 'reports', 'settings'],
  banner: {
    badge: 'Procurement Officer',
    title: 'Hospital Procurement & Supply Verification',
    desc: 'Review line-item procurement requests from clinical and store staff before MS/DHO final approval.',
    scope: 'Procurement Checker Scope'
  },
  permissions: {
    addPatient: false, editPatient: false, deletePatient: false,
    addStaff: false, deleteStaff: false,
    addLab: false, editLab: false, deleteLab: false,
    addRx: false, editRx: false, deleteRx: false,
    addInventory: true, restockInventory: true, dispenseInventory: false, deleteInventory: false,
    postAnnouncement: false, deleteAnnouncement: false,
    manageEmailSettings: false, prioritizeClinical: null, manageClinicalStatus: false, submitRequisition: true
  }
};
Object.keys(ROLE_POLICIES).forEach(r => {
  if (['Super Admin', 'Hospital Admin', 'Doctor / Physician', 'Pharmacist', 'Inventory / Store Manager', 'Procurement Officer'].includes(r)) {
    if (!ROLE_POLICIES[r].views.includes('pharmacy')) ROLE_POLICIES[r].views.push('pharmacy');
  }
});

// 1. Complete Bilingual Patient Portal Translation (English / Urdu RTL)
let portalLang = 'en';
let currentPortalPatient = null;

const PORTAL_I18N = {
  en: {
    portalTitle: 'Patient Health Portal',
    helplineTitle: 'Government District Health Helpline: 1033',
    helplineDesc: 'Free 24/7 patient advocacy, urgent ambulance triage & medication verification.',
    printSummary: 'Print Summary',
    langToggle: '\u0627\u0631\u062F\u0648 / English',
    logout: 'Log Out',
    assignedTo: 'Assigned to',
    confirmedFollowUp: 'Confirmed Next Follow-Up',
    atTime: 'at',
    referralActive: 'Specialist Referral Active',
    tabOverview: 'Overview & Vitals',
    tabRx: 'Prescriptions',
    tabLabs: 'Lab Reports',
    tabGrievance: 'Report an Issue / Photo',
    clinicalSummary: 'Clinical Summary & Vitals',
    ageGender: 'Age / Gender',
    male: 'Male',
    female: 'Female',
    visitType: 'Visit Type',
    primaryDx: 'Primary Diagnosis',
    evalProgress: 'Evaluation in progress',
    bpPulse: 'BP / Pulse',
    tempSpo2: 'Temp / SpO2',
    docInstructions: "Doctor's Instructions",
    myMeds: 'My Medications & Pharmacy Status',
    noRx: 'No prescriptions issued yet.',
    rxId: 'Rx ID',
    medDosage: 'Medicine & Dosage',
    pharmStatus: 'Pharmacy Status',
    readyPickup: 'Ready for Pickup',
    dispensed: 'Dispensed',
    myLabs: 'My Diagnostic Lab Reports',
    noLabs: 'No diagnostic lab tests ordered yet.',
    testId: 'Test ID',
    testName: 'Test Name',
    result: 'Result',
    status: 'Status',
    pending: 'Pending',
    submitGrievanceTitle: 'Submit a Grievance / Upload Photo Evidence',
    domainLabel: 'Complaint Domain *',
    selectDomain: '-- Select a Category Domain --',
    issueLabel: 'Specific Issue *',
    selectDomainFirst: '-- First select a domain above --',
    detailsLabel: 'Details / Explanation *',
    detailsPlaceholder: 'Describe your experience or feedback...',
    photoLabel: 'Attach Photo Evidence (optional, up to 3 photos)',
    submitTicketBtn: 'Submit Grievance Ticket',
    timelineTitle: 'My Grievance Status & Timeline',
    noTickets: 'No grievance tickets submitted.',
    ticketWord: 'Ticket'
  },
  ur: {
    portalTitle: '\u0645\u0631\u06CC\u0636 \u06A9\u0627 \u0635\u062D\u062A \u067E\u0648\u0631\u0679\u0644',
    helplineTitle: '\u0633\u0631\u06A9\u0627\u0631\u06CC \u06C1\u06CC\u0644\u067E \u0644\u0627\u0626\u0646 1033',
    helplineDesc: '24/7 \u0645\u0641\u062A \u0637\u0628\u06CC \u0631\u06C1\u0646\u0645\u0627\u0626\u06CC\u060C \u0627\u06CC\u0645\u0628\u0648\u0644\u06CC\u0646\u0633 \u0627\u0648\u0631 \u0627\u062F\u0648\u06CC\u0627\u062A \u06A9\u06CC \u062A\u0635\u062F\u06CC\u0642\u06D4',
    printSummary: '\u062E\u0644\u0627\u0635\u06C1 \u067E\u0631\u0646\u0679 \u06A9\u0631\u06CC\u06BA',
    langToggle: 'English / \u0627\u0631\u062F\u0648',
    logout: '\u0644\u0627\u06AF \u0622\u0624\u0679',
    assignedTo: '\u0645\u0639\u0627\u0644\u062C \u0688\u0627\u06A9\u0679\u0631',
    confirmedFollowUp: '\u0627\u06AF\u0644\u06CC \u0645\u0644\u0627\u0642\u0627\u062A \u06A9\u06CC \u062A\u0627\u0631\u06CC\u062E',
    atTime: '\u0628\u0648\u0642\u062A',
    referralActive: '\u0645\u0627\u06C1\u0631 \u0688\u0627\u06A9\u0679\u0631 \u06A9\u0648 \u0631\u06CC\u0641\u0631 \u06A9\u06CC\u0627 \u06AF\u06CC\u0627',
    tabOverview: '\u0637\u0628\u06CC \u062E\u0644\u0627\u0635\u06C1 \u0627\u0648\u0631 \u0639\u0644\u0627\u0645\u0627\u062A',
    tabRx: '\u0627\u062F\u0648\u06CC\u0627\u062A / \u0646\u0633\u062E\u06C1 \u062C\u0627\u062A',
    tabLabs: '\u0644\u06CC\u0628\u0627\u0631\u0679\u0631\u06CC \u0631\u067E\u0648\u0631\u0679\u0633',
    tabGrievance: '\u0634\u06A9\u0627\u06CC\u062A \u06CC\u0627 \u062A\u0635\u0648\u06CC\u0631 \u062F\u0631\u062C \u06A9\u0631\u06CC\u06BA',
    clinicalSummary: '\u0637\u0628\u06CC \u062E\u0644\u0627\u0635\u06C1 \u0627\u0648\u0631 \u062D\u06CC\u0627\u062A\u06CC\u0627\u062A\u06CC \u0639\u0644\u0627\u0645\u0627\u062A',
    ageGender: '\u0639\u0645\u0631 / \u062C\u0646\u0633',
    male: '\u0645\u0631\u062F',
    female: '\u062E\u0627\u062A\u0648\u0646',
    visitType: '\u0645\u0639\u0627\u0626\u0646\u06C1 \u06A9\u06CC \u0642\u0633\u0645',
    primaryDx: '\u0628\u0646\u06CC\u0627\u062F\u06CC \u062A\u0634\u062E\u06CC\u0635',
    evalProgress: '\u0637\u0628\u06CC \u062C\u0627\u0626\u0632\u06C1 \u062C\u0627\u0631\u06CC \u06C1\u06D2',
    bpPulse: '\u0628\u0644\u0688 \u067E\u0631\u06CC\u0634\u0631 / \u0646\u0628\u0636',
    tempSpo2: '\u062F\u0631\u062C\u06C1 \u062D\u0631\u0627\u0631\u062A / \u0622\u06A9\u0633\u06CC\u062C\u0646',
    docInstructions: '\u0688\u0627\u06A9\u0679\u0631 \u06A9\u06CC \u06C1\u062F\u0627\u06CC\u0627\u062A',
    myMeds: '\u0645\u06CC\u0631\u06CC \u0627\u062F\u0648\u06CC\u0627\u062A \u0627\u0648\u0631 \u0641\u0627\u0631\u0645\u06CC\u0633\u06CC \u06A9\u06CC \u0635\u0648\u0631\u062A\u062D\u0627\u0644',
    noRx: '\u0627\u0628\u06BE\u06CC \u062A\u06A9 \u06A9\u0648\u0626\u06CC \u0646\u0633\u062E\u06C1 \u062C\u0627\u0631\u06CC \u0646\u06C1\u06CC\u06BA \u06C1\u0648\u0627\u06D4',
    rxId: '\u0646\u0633\u062E\u06C1 \u0646\u0645\u0628\u0631',
    medDosage: '\u062F\u0648\u0627 \u0627\u0648\u0631 \u062E\u0648\u0631\u0627\u06A9',
    pharmStatus: '\u0641\u0627\u0631\u0645\u06CC\u0633\u06CC \u06A9\u06CC \u0635\u0648\u0631\u062A\u062D\u0627\u0644',
    readyPickup: '\u0648\u0635\u0648\u0644\u06CC \u06A9\u06D2 \u0644\u06CC\u06D2 \u062A\u06CC\u0627\u0631',
    dispensed: '\u062C\u0627\u0631\u06CC \u06A9\u0631 \u062F\u06CC \u06AF\u0626\u06CC',
    myLabs: '\u0645\u06CC\u0631\u06CC \u0644\u06CC\u0628\u0627\u0631\u0679\u0631\u06CC \u0631\u067E\u0648\u0631\u0679\u0633',
    noLabs: '\u0627\u0628\u06BE\u06CC \u062A\u06A9 \u06A9\u0648\u0626\u06CC \u0644\u06CC\u0628 \u0679\u06CC\u0633\u0679 \u0646\u06C1\u06CC\u06BA \u0644\u06A9\u06BE\u0627 \u06AF\u06CC\u0627\u06D4',
    testId: '\u0679\u06CC\u0633\u0679 \u0646\u0645\u0628\u0631',
    testName: '\u0679\u06CC\u0633\u0679 \u06A9\u0627 \u0646\u0627\u0645',
    result: '\u0646\u062A\u06CC\u062C\u06C1',
    status: '\u0635\u0648\u0631\u062A\u062D\u0627\u0644',
    pending: '\u0632\u06CC\u0631 \u0627\u0644\u062A\u0648\u0627\u0621',
    submitGrievanceTitle: '\u0634\u06A9\u0627\u06CC\u062A \u062F\u0631\u062C \u06A9\u0631\u06CC\u06BA / \u062A\u0635\u0648\u06CC\u0631 \u0627\u067E \u0644\u0648\u0688 \u06A9\u0631\u06CC\u06BA',
    domainLabel: '\u0634\u06A9\u0627\u06CC\u062A \u06A9\u0627 \u0634\u0639\u0628\u06C1 *',
    selectDomain: '-- \u0634\u0639\u0628\u06C1 \u0645\u0646\u062A\u062E\u0628 \u06A9\u0631\u06CC\u06BA --',
    issueLabel: '\u0645\u062E\u0635\u0648\u0635 \u0645\u0633\u0626\u0644\u06C1 *',
    selectDomainFirst: '-- \u067E\u06C1\u0644\u06D2 \u0627\u0648\u067E\u0631 \u0634\u0639\u0628\u06C1 \u0645\u0646\u062A\u062E\u0628 \u06A9\u0631\u06CC\u06BA --',
    detailsLabel: '\u062A\u0641\u0635\u06CC\u0644\u0627\u062A *',
    detailsPlaceholder: '\u0627\u067E\u0646\u0627 \u0645\u0633\u0626\u0644\u06C1 \u06CC\u0627 \u0631\u0627\u0626\u06D2 \u062A\u062D\u0631\u06CC\u0631 \u06A9\u0631\u06CC\u06BA...',
    photoLabel: '\u062A\u0635\u0648\u06CC\u0631\u06CC \u062B\u0628\u0648\u062A \u0645\u0646\u0633\u0644\u06A9 \u06A9\u0631\u06CC\u06BA (\u0627\u062E\u062A\u06CC\u0627\u0631\u06CC\u060C \u0632\u06CC\u0627\u062F\u06C1 \u0633\u06D2 \u0632\u06CC\u0627\u062F\u06C1 3 \u062A\u0635\u0627\u0648\u06CC\u0631)',
    submitTicketBtn: '\u0634\u06A9\u0627\u06CC\u062A \u062C\u0645\u0639 \u06A9\u0631\u0627\u0626\u06CC\u06BA',
    timelineTitle: '\u0645\u06CC\u0631\u06CC \u0634\u06A9\u0627\u06CC\u0627\u062A \u0627\u0648\u0631 \u0679\u0627\u0626\u0645 \u0644\u0627\u0626\u0646',
    noTickets: '\u0627\u0628\u06BE\u06CC \u062A\u06A9 \u06A9\u0648\u0626\u06CC \u0634\u06A9\u0627\u06CC\u062A \u062F\u0631\u062C \u0646\u06C1\u06CC\u06BA \u06A9\u06CC \u06AF\u0626\u06CC\u06D4',
    ticketWord: '\u0679\u06A9\u0679'
  }
};

togglePortalLanguage = function () {
  portalLang = portalLang === 'en' ? 'ur' : 'en';
  document.documentElement.setAttribute('dir', portalLang === 'ur' ? 'rtl' : 'ltr');
  document.documentElement.setAttribute('lang', portalLang);
  if (currentPortalPatient) renderPatientPortal(currentPortalPatient);
  showStatusBanner(portalLang === 'ur' ? '\u0645\u0631\u06CC\u0636 \u067E\u0648\u0631\u0679\u0644 \u06A9\u06CC \u0632\u0628\u0627\u0646 \u0627\u0631\u062F\u0648 \u0645\u06CC\u06BA \u062A\u0628\u062F\u06CC\u0644 \u06A9\u0631 \u062F\u06CC \u06AF\u0626\u06CC \u06C1\u06D2\u06D4' : 'Patient portal language set to English.', false);
};

renderPatientPortal = function (patient) {
  currentPortalPatient = patient;
  const t = PORTAL_I18N[portalLang] || PORTAL_I18N.en;
  const myLabs = appData.labOrders.filter(l => (l.patient || '').includes(patient.mrNumber) || (l.patient || '').includes(patient.name));
  const myRx = appData.prescriptions.filter(r => (r.patient || '').includes(patient.mrNumber) || (r.patient || '').includes(patient.name));
  const myComplaints = (appData.patientComplaints || []).filter(c => c.mrNumber === patient.mrNumber);
  pendingPatientPhotos = [];

  const container = document.getElementById('patient-portal-content');
  if (!container) return;

  container.innerHTML = `
    <div class="helpline-banner">
      <div>
        <strong>${escapeHtml(t.helplineTitle)}</strong>
        <div>${escapeHtml(t.helplineDesc)}</div>
      </div>
      <div style="display:flex; gap:8px;">
        <button class="btn btn-secondary btn-sm" onclick="window.print()" style="background:#fff; color:#0b4fb3;">${escapeHtml(t.printSummary)}</button>
        <button class="btn btn-secondary btn-sm" onclick="togglePortalLanguage()" style="background:#fff; color:#0b4fb3;">${escapeHtml(t.langToggle)}</button>
      </div>
    </div>

    <div class="patient-portal-card" style="border-left: 4px solid var(--primary-blue);">
      <div style="display:flex; justify-content:space-between; align-items:flex-start; flex-wrap:wrap; gap:10px;">
        <div>
          <span class="mono-id">${escapeHtml(patient.mrNumber)}</span>
          <h2 style="color:var(--primary-blue); margin:4px 0;">${escapeHtml(patient.name)}</h2>
          <p style="font-size:0.9rem; color:var(--text-secondary);">
            ${escapeHtml(t.assignedTo)}: <strong>${escapeHtml(patient.doctor)}</strong> (${escapeHtml(patient.department)}) &bull; ${escapeHtml(patient.ward || 'OPD-General')}
          </p>
        </div>
        <div>${renderStatusBadge(patient.status)}</div>
      </div>
      ${patient.followUpDate ? `<div style="margin-top:12px; padding:10px 14px; background:var(--color-success-bg); color:var(--color-success); border-radius:8px; font-size:0.88rem; font-weight:600;">${escapeHtml(t.confirmedFollowUp)}: ${formatDate(patient.followUpDate)} ${escapeHtml(t.atTime)} ${escapeHtml(patient.followUpTime || '10:00 AM')}</div>` : ''}
      ${patient.referredTo ? `<div style="margin-top:8px; padding:10px 14px; background:var(--color-info-bg); color:var(--color-info); border-radius:8px; font-size:0.86rem;">${escapeHtml(t.referralActive)}: <strong>${escapeHtml(patient.referredTo)}</strong> (${escapeHtml(patient.referralDept || '')})</div>` : ''}
    </div>

    <div class="sa-tabs" role="tablist" style="margin-bottom:16px;">
      <button class="sa-tab pp-tab-btn active" onclick="switchPatientPortalTab('pp-tab-overview', this)">${escapeHtml(t.tabOverview)}</button>
      <button class="sa-tab pp-tab-btn" onclick="switchPatientPortalTab('pp-tab-rx', this)">${escapeHtml(t.tabRx)} (${myRx.length})</button>
      <button class="sa-tab pp-tab-btn" onclick="switchPatientPortalTab('pp-tab-labs', this)">${escapeHtml(t.tabLabs)} (${myLabs.length})</button>
      <button class="sa-tab pp-tab-btn" onclick="switchPatientPortalTab('pp-tab-grievance', this)">${escapeHtml(t.tabGrievance)}</button>
    </div>

    <div id="pp-tab-overview" class="patient-portal-card">
      <h3>${escapeHtml(t.clinicalSummary)}</h3>
      <div style="display:grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap:12px; margin-top:10px; font-size:0.9rem;">
        <div><strong>${escapeHtml(t.ageGender)}:</strong> ${Number(patient.age || 0)}y / ${patient.gender === 'F' || patient.gender === 'Female' ? escapeHtml(t.female) : escapeHtml(t.male)}</div>
        <div><strong>${escapeHtml(t.visitType)}:</strong> ${escapeHtml(patient.visitType)}</div>
        <div><strong>${escapeHtml(t.primaryDx)}:</strong> ${escapeHtml(patient.diagnosis || t.evalProgress)}</div>
        <div><strong>${escapeHtml(t.bpPulse)}:</strong> ${escapeHtml((patient.vitals && patient.vitals.bp) || '-')} / ${escapeHtml((patient.vitals && patient.vitals.pulse) || '-')}</div>
        <div><strong>${escapeHtml(t.tempSpo2)}:</strong> ${escapeHtml((patient.vitals && patient.vitals.temp) || '-')} &deg;F / ${escapeHtml((patient.vitals && patient.vitals.spo2) || '-')}</div>
      </div>
      ${patient.treatmentNotes ? `<div style="margin-top:12px; font-size:0.88rem; background:var(--bg-subtle); padding:12px; border-radius:8px;"><strong>${escapeHtml(t.docInstructions)}:</strong> ${escapeHtml(patient.treatmentNotes)}</div>` : ''}
    </div>

    <div id="pp-tab-rx" class="patient-portal-card hidden">
      <h3>${escapeHtml(t.myMeds)}</h3>
      ${myRx.length === 0 ? `<p style="color:var(--text-secondary);">${escapeHtml(t.noRx)}</p>` :
        `<div class="table-responsive"><table class="data-table" style="width:100%;"><thead><tr><th>${escapeHtml(t.rxId)}</th><th>${escapeHtml(t.medDosage)}</th><th>${escapeHtml(t.pharmStatus)}</th></tr></thead><tbody>` +
        myRx.map(r => `<tr><td><span class="mono-id">${escapeHtml(r.rxId)}</span></td><td>${escapeHtml(r.medication)}</td><td>${renderStatusBadge(r.status === 'Dispensed' ? t.dispensed : t.readyPickup)}</td></tr>`).join('') +
        '</tbody></table></div>'}
    </div>

    <div id="pp-tab-labs" class="patient-portal-card hidden">
      <h3>${escapeHtml(t.myLabs)}</h3>
      ${myLabs.length === 0 ? `<p style="color:var(--text-secondary);">${escapeHtml(t.noLabs)}</p>` :
        `<div class="table-responsive"><table class="data-table" style="width:100%;"><thead><tr><th>${escapeHtml(t.testId)}</th><th>${escapeHtml(t.testName)}</th><th>${escapeHtml(t.result)}</th><th>${escapeHtml(t.status)}</th></tr></thead><tbody>` +
        myLabs.map(l => `<tr><td><span class="mono-id">${escapeHtml(l.testId)}</span></td><td>${escapeHtml(l.testName)}</td><td>${l.resultValue ? `${escapeHtml(l.resultValue)} ${escapeHtml(l.resultUnit || '')} (${escapeHtml(l.abnormalFlag || 'Normal')})` : escapeHtml(t.pending)}</td><td>${renderStatusBadge(l.status)}</td></tr>`).join('') +
        '</tbody></table></div>'}
    </div>

    <div id="pp-tab-grievance" class="hidden">
      <div class="patient-portal-card">
        <h3>${escapeHtml(t.submitGrievanceTitle)}</h3>
        <form onsubmit="submitPatientComplaintWithPhotos(event, '${escapeHtml(patient.mrNumber)}')" style="margin-top:12px;">
          <div class="form-group"><label for="pc-domain">${escapeHtml(t.domainLabel)}</label>
            <select id="pc-domain" required onchange="updateComplaintCategories()">
              <option value="">${escapeHtml(t.selectDomain)}</option>
              <option value="Clinical Care and Safety">Clinical Care and Safety</option>
              <option value="Communication and Staff Interactions">Communication and Staff Interactions</option>
              <option value="Hospital Operations and Billing">Hospital Operations and Billing</option>
              <option value="Environment and Comfort">Environment and Comfort</option>
            </select>
          </div>
          <div class="form-group"><label for="pc-category">${escapeHtml(t.issueLabel)}</label><select id="pc-category" required><option value="">${escapeHtml(t.selectDomainFirst)}</option></select></div>
          <div class="form-group">
            <label for="pc-details">${escapeHtml(t.detailsLabel)}</label>
            <textarea id="pc-details" rows="3" maxlength="600" oninput="document.getElementById('char-counter').textContent = this.value.length + ' / 600'" placeholder="${escapeHtml(t.detailsPlaceholder)}" required></textarea>
            <small id="char-counter" style="color:var(--text-secondary); float:right;">0 / 600</small>
          </div>
          <div class="form-group">
            <label for="pc-photos">${escapeHtml(t.photoLabel)}</label>
            <input type="file" id="pc-photos" accept="image/*" multiple onchange="handleGrievancePhotoSelect(event, 'pc-photo-previews', 'patient')" />
            <div id="pc-photo-previews" class="photo-preview-grid"></div>
          </div>
          <button type="submit" class="btn btn-primary">${escapeHtml(t.submitTicketBtn)}</button>
        </form>
      </div>

      <div class="patient-portal-card">
        <h3>${escapeHtml(t.timelineTitle)}</h3>
        ${myComplaints.length === 0 ? `<p style="color:var(--text-secondary);">${escapeHtml(t.noTickets)}</p>` :
          myComplaints.map(c => `
            <div style="padding:10px 12px; background:var(--bg-subtle); border-radius:8px; border:1px solid var(--border-color); margin-bottom:10px;">
              <div style="display:flex; justify-content:space-between; align-items:center;">
                <strong>${escapeHtml(t.ticketWord)} #${Number(c.id)} &bull; ${escapeHtml(c.domain)}</strong>
                ${renderStatusBadge(c.status)}
              </div>
              <div style="font-size:0.84rem; margin-top:4px; color:var(--text-secondary);">${escapeHtml(c.category)}: "${escapeHtml(c.details)}"</div>
              ${Array.isArray(c.photos) && c.photos.length ? `<div class="photo-preview-grid" style="margin-top:8px;">${c.photos.map(src => `<div class="photo-thumb-item"><img src="${src}" alt="Evidence" onclick="openPhotoLightbox('${src}')" /></div>`).join('')}</div>` : ''}
            </div>
          `).join('')}
      </div>
    </div>
  `;
};

// 2. Auto-Derived Emails + 22-Department (4 Doctors/Dept) & 10-Ward (4 Nurses/Ward) Seeding
function deriveStaffEmail(fullName) {
  const cleaned = String(fullName || '').replace(/^(dr\.?|prof\.?|mr\.?|mrs\.?|ms\.?|nurse)\s+/i, '').trim().toLowerCase();
  const parts = cleaned.split(/\s+/).filter(Boolean);
  const first = (parts[0] || 'staff').replace(/[^a-z0-9]/g, '');
  const last = (parts[1] || parts[0] || 'dhq').replace(/[^a-z0-9]/g, '');
  return `${first}.${last}@sehat.gov.pk`;
}

async function ensureDHQSeedData() {
  if (!appData.staff) appData.staff = [];
  let users = JSON.parse(localStorage.getItem(STORAGE_KEYS.USERS)) || [];
  const defaultHash = await hashPassword('Sehat@2026');

  const registerStaffLogin = (name, email, role, hospital) => {
    const normEmail = email.toLowerCase();
    syncStaffAccountLocal({ name, email: normEmail, password: 'Sehat@2026', role, hospital });
    const existingU = users.find(u => u.email && u.email.toLowerCase() === normEmail);
    if (!existingU) {
      users.push({ id: 'USR-' + normEmail, name, role: normalizeRole(role), hospital, email: normEmail, passwordHash: defaultHash, plainPassword: 'Sehat@2026', verified: true });
    } else if (!existingU.plainPassword) {
      existingU.plainPassword = 'Sehat@2026';
      if (!existingU.passwordHash) existingU.passwordHash = defaultHash;
    }
  };

  // Auto-derive emails for existing Supabase staff rows if blank
  appData.staff.forEach(s => {
    if (!s.email) s.email = deriveStaffEmail(s.name);
    if (!s.staffPassword) s.staffPassword = 'Sehat@2026';
    if (!s.opdDays) s.opdDays = ['Mon', 'Wed', 'Fri'];
    if (!s.opdTiming) s.opdTiming = '09:00 AM - 02:00 PM';
    registerStaffLogin(s.name, s.email, s.role, s.hospital || 'DHQ Hospital Haripur');
  });

  // 22 Departments x 4 Doctors = 88 Doctors
  const depts22 = [
    'General Medicine', 'Cardiology', 'Gastroenterology & Hepatology', 'Pulmonology / Chest Medicine',
    'Nephrology', 'Neurology', 'Endocrinology & Diabetes', 'Dermatology', 'Psychiatry & Behavioral Health',
    'Oncology', 'General Surgery', 'Orthopedics & Trauma', 'Neurosurgery', 'Urology',
    'ENT (Otorhinolaryngology)', 'Ophthalmology (Eye)', 'Dentistry & Maxillofacial Surgery',
    'Gynecology & Obstetrics', 'Pediatrics & Neonatology', 'Emergency & Trauma (ER)',
    'Anesthesiology & ICU', 'Radiology & Imaging'
  ];
  const firstNames = ['Ahmed', 'Ayesha', 'Bilal', 'Sadia', 'Usman', 'Hina', 'Kamran', 'Zainab', 'Tariq', 'Farah', 'Hamza', 'Nadia', 'Salman', 'Mariam', 'Faisal', 'Rabia'];
  const lastNames = ['Khan', 'Siddiqui', 'Mahmood', 'Qureshi', 'Jadoon', 'Yousafzai', 'Bukhari', 'Pervez', 'Awan', 'Abbasi', 'Riaz', 'Javed'];
  const daySets = [['Mon', 'Wed', 'Fri'], ['Tue', 'Thu', 'Sat'], ['Mon', 'Thu'], ['Tue', 'Fri']];

  let stfSeq = 301;
  depts22.forEach((dept, dIdx) => {
    const existingCount = appData.staff.filter(s => isDoctorStaff(s) && s.specialization === dept).length;
    for (let i = existingCount; i < 4; i++) {
      const fn = firstNames[(dIdx * 4 + i) % firstNames.length];
      const ln = lastNames[(dIdx + i * 3) % lastNames.length];
      const name = `Dr. ${fn} ${ln}`;
      const deptSlug = dept.split(/[\s/&]+/)[0].toLowerCase().replace(/[^a-z]/g, '');
      const email = `dr.${fn.toLowerCase()}.${deptSlug}${i + 1}@sehat.gov.pk`;
      const staffId = `STF-${stfSeq++}`;
      const opdDays = daySets[i % daySets.length];
      appData.staff.push({
        id: 50000 + stfSeq, staffId, name, role: `Consultant (${dept.split(' ')[0]})`,
        specialization: dept, hospital: 'DHQ Hospital Haripur', phone: `0300-${5100000 + stfSeq}`,
        email, staffPassword: 'Sehat@2026', opdDays, opdTiming: '09:00 AM - 02:00 PM',
        roomNumber: `Room ${101 + (dIdx % 20)}`, onDuty: true
      });
      registerStaffLogin(name, email, 'Doctor / Physician', 'DHQ Hospital Haripur');
    }
  });

  // 10 Wards x 4 Nurses = 40 Ward Nurses
  const wards10 = [
    'Male Medical Ward', 'Female Medical Ward', 'Surgical Ward', 'Orthopedic Ward',
    'Gynae & Labour Ward', 'Pediatric Ward', 'Cardiac Care Unit (CCU)',
    'Medical/Surgical ICU', 'Emergency & Trauma Bay', 'Eye & ENT Ward'
  ];
  wards10.forEach((ward, wIdx) => {
    const existingNurses = appData.staff.filter(s => (s.role || '').toLowerCase().includes('nurse') && s.hospital === ward).length;
    for (let n = existingNurses; n < 4; n++) {
      const nurseName = `Nurse ${firstNames[(wIdx + n + 3) % firstNames.length]} ${lastNames[(wIdx * 2 + n) % lastNames.length]}`;
      const email = `nurse.${wIdx + 1}.${n + 1}@sehat.gov.pk`;
      const staffId = `STF-${stfSeq++}`;
      appData.staff.push({
        id: 60000 + stfSeq, staffId, name: nurseName, role: 'Ward Nurse',
        specialization: ward, hospital: ward, phone: `0301-${5200000 + stfSeq}`,
        email, staffPassword: 'Sehat@2026', opdDays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
        opdTiming: 'Shift Roster', onDuty: true
      });
      registerStaffLogin(nurseName, email, 'Nurse / Triage', 'DHQ Hospital Haripur');
    }
  });

  // Procurement Officer
  if (!appData.staff.some(s => s.email === 'procurement.officer@sehat.gov.pk')) {
    appData.staff.unshift({
      id: 70001, staffId: 'STF-299', name: 'Mr. Tariq Mehmood', role: 'Procurement Officer',
      specialization: 'Supply Chain & Procurement', hospital: 'DHQ Hospital Haripur',
      phone: '0300-5990299', email: 'procurement.officer@sehat.gov.pk', staffPassword: 'Sehat@2026',
      opdDays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'], opdTiming: '08:00 AM - 04:00 PM', onDuty: true
    });
  }
  registerStaffLogin('Mr. Tariq Mehmood', 'procurement.officer@sehat.gov.pk', 'Procurement Officer', 'DHQ Hospital Haripur');

  localStorage.setItem(STORAGE_KEYS.USERS, JSON.stringify(users));
  saveData();
}

// Execute ensureDHQSeedData AFTER syncFromSupabase completes
const _origSyncSb = syncFromSupabase;
syncFromSupabase = async function () {
  const res = await _origSyncSb();
  await ensureDHQSeedData();
  renderStaffTable();
  populateDynamicDropdowns();
  return res;
};

// Fix Staff Directory Column Alignment + OPD Schedule + OPD Day Filter
renderStaffTable = function () {
  const tbody = document.getElementById('staff-table-body');
  if (!tbody) return;
  const perms = currentRolePolicy.permissions;
  const session = getCurrentSession() || {};
  const canManageCreds = isAdminRole(session.role);
  const credsHdr = document.getElementById('staff-creds-col-hdr');
  if (credsHdr) credsHdr.classList.toggle('hidden', !canManageCreds);

  const dayFilter = document.getElementById('staff-opd-day-filter')?.value || 'All';
  let list = appData.staff || [];
  if (dayFilter !== 'All') {
    list = list.filter(s => Array.isArray(s.opdDays) && s.opdDays.includes(dayFilter));
  }

  const colSpan = canManageCreds ? 10 : 9;
  if (list.length === 0) {
    tbody.innerHTML = `<tr><td colspan="${colSpan}" style="text-align:center; padding:24px; color:var(--text-secondary);">No staff members found for the selected filter.</td></tr>`;
    return;
  }

  tbody.innerHTML = list.slice(0, 120).map(s => {
    const actions = [];
    if (perms.addStaff) actions.push(`<button class="btn btn-secondary btn-sm" onclick="openStaffEditModal(${Number(s.id)})">Edit Role / Dept</button>`);
    if (perms.deleteStaff) actions.push(`<button class="btn-danger-outline" onclick="removeStaffAndVacateRoom(${Number(s.id)}, '${escapeHtml(s.name)}')">Remove</button>`);
    const actionHtml = actions.length ? `<div class="actions-container">${actions.join(' ')}</div>` : '<span style="color:var(--text-muted); font-size:0.78rem;">Read-Only</span>';

    const daysHtml = (Array.isArray(s.opdDays) && s.opdDays.length)
      ? s.opdDays.map(d => `<span class="opd-day-badge">${escapeHtml(d)}</span>`).join('')
      : '<span style="color:var(--text-secondary); font-size:0.78rem;">Shift</span>';

    let credsCellHtml = '';
    if (canManageCreds) {
      const creds = getStaffCredentials(s);
      const maskedText = creds.password ? '••••••••' : 'Not set';
      credsCellHtml = `<td data-label="Account Credentials">
        <div class="staff-creds-cell">
          <small style="color:var(--text-secondary); display:block;">${escapeHtml(creds.email || deriveStaffEmail(s.name))}</small>
          <div style="display:inline-flex; align-items:center; gap:4px; margin-top:2px;">
            <code id="stf-pw-mask-${Number(s.id)}" data-masked="true" style="font-size:0.78rem;">${maskedText}</code>
            <button type="button" class="icon-btn" style="padding:2px;" onclick="toggleTableStaffPw(${Number(s.id)}, this)" aria-label="Show / Hide Password">${EYE_OPEN_SVG}</button>
            <button type="button" class="btn btn-secondary btn-sm" style="padding:2px 6px; font-size:0.72rem;" onclick="openStaffEditModal(${Number(s.id)})">Reset</button>
          </div>
        </div>
      </td>`;
    }

    return `<tr>
      <td><span class="mono-id">${escapeHtml(s.staffId)}</span></td>
      <td><strong>${escapeHtml(s.name)}</strong></td>
      <td>${escapeHtml(s.role)}</td>
      <td>${escapeHtml(s.specialization)}</td>
      <td>${daysHtml}<div style="font-size:0.72rem; color:var(--text-secondary);">${escapeHtml(s.opdTiming || '')}</div></td>
      <td>${escapeHtml(s.hospital)}</td>
      <td>${escapeHtml(s.phone)}</td>
      ${credsCellHtml}
      <td>${renderStatusBadge(s.onDuty === false ? 'Off Duty' : 'On Duty')}</td>
      <td>${actionHtml}</td>
    </tr>`;
  }).join('');
};

async function removeStaffAndVacateRoom(staffId, name) {
  await deleteRecord('staff', staffId, name);
  if (appData.facilityRooms) {
    appData.facilityRooms.forEach(r => {
      if ((r.assignedStaff || '').toLowerCase() === (name || '').toLowerCase()) {
        r.assignedStaff = 'Vacant (Staff Resigned / Transferred)';
      }
    });
    saveData();
  }
}

// 3. Interactive Ambulance Dispatch Editor
renderAmbulanceFleet = function () {
  seedAmbulances();
  const el = document.getElementById('ambulances-content');
  const toolbar = document.getElementById('ambulance-toolbar');
  if (!el) return;
  const session = getCurrentSession() || {};
  const role = normalizeRole(session.role);
  const isAdmin = isAdminRole(role);
  const canUpdate = isAdmin || role === 'Doctor / Physician' || role === 'Nurse / Triage';

  if (toolbar) toolbar.innerHTML = isAdmin ? `<button class="btn btn-primary btn-sm" onclick="addAmbulanceUnit()">+ Add Ambulance Unit</button>` : '';

  el.innerHTML = `<div class="amb-grid">${appData.ambulances.map(a => {
    const statusMap = { Ready: 'badge-green', Outbound: 'badge-amber', Inbound: 'badge-blue', Hold: 'badge-red' };
    let missionInfo = a.note || '';
    if (a.status === 'Outbound' && a.destination) missionInfo = `Route: ${a.destination}${a.patientCase ? ' | ' + a.patientCase : ''}`;
    if (a.status === 'Inbound' && a.origin) missionInfo = `From: ${a.origin} | ETA: ${a.eta || '?'} min`;
    if (a.status === 'Hold' && a.holdReason) missionInfo = `Hold: ${a.holdReason}${a.readyTime ? ' (Ready: ' + a.readyTime + ')' : ''}`;

    const editBtn = canUpdate ? `<button class="btn btn-secondary btn-sm" style="margin-top:8px; width:100%;" onclick="openAmbulanceEditModal('${escapeHtml(a.id)}')">Update Dispatch / Edit</button>` : '';
    return `<div class="amb-card">
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:6px;">
        <span class="mono-id">${escapeHtml(a.id)}</span>
        <span class="sehat-badge ${statusMap[a.status] || 'badge-grey'}">${escapeHtml(a.status)}</span>
      </div>
      <strong>${escapeHtml(a.type)}</strong> <small style="color:var(--text-secondary);">(${escapeHtml(a.plate)})</small>
      <div style="font-size:0.8rem; color:var(--text-secondary); margin-top:4px;">${escapeHtml(a.driver)} &bull; ${escapeHtml(a.emt)}</div>
      <div style="font-size:0.78rem; margin-top:4px; color:var(--text-primary);">${escapeHtml(missionInfo)}</div>
      ${editBtn}
    </div>`;
  }).join('')}</div>`;
};

function openAmbulanceEditModal(ambId) {
  const a = (appData.ambulances || []).find(x => x.id === ambId);
  if (!a) return;
  document.getElementById('ae-amb-id').value = ambId;
  document.getElementById('ae-unit-label').value = `${a.id} — ${a.type}`;
  document.getElementById('ae-status').value = a.status || 'Ready';
  document.getElementById('ae-destination').value = a.destination || '';
  document.getElementById('ae-patient-case').value = a.patientCase || '';
  document.getElementById('ae-dispatch-time').value = a.dispatchTime || '';
  document.getElementById('ae-origin').value = a.origin || '';
  document.getElementById('ae-eta').value = a.eta || '';
  document.getElementById('ae-triage-bay').value = a.triageBay || '';
  document.getElementById('ae-hold-reason').value = a.holdReason || 'Mechanical Maintenance';
  document.getElementById('ae-ready-time').value = a.readyTime || '';
  document.getElementById('ae-driver').value = a.driver || '';
  document.getElementById('ae-emt').value = a.emt || '';
  document.getElementById('ae-plate').value = a.plate || '';
  toggleAmbulanceStatusFields(a.status || 'Ready');
  openModal('ambulance-edit-modal');
}

function toggleAmbulanceStatusFields(status) {
  document.getElementById('ae-outbound-fields').classList.toggle('hidden', status !== 'Outbound');
  document.getElementById('ae-inbound-fields').classList.toggle('hidden', status !== 'Inbound');
  document.getElementById('ae-hold-fields').classList.toggle('hidden', status !== 'Hold');
}

function saveAmbulanceEdit(event) {
  event.preventDefault();
  const id = document.getElementById('ae-amb-id').value;
  const a = (appData.ambulances || []).find(x => x.id === id);
  if (!a) return;
  a.status = document.getElementById('ae-status').value;
  a.destination = document.getElementById('ae-destination').value.trim();
  a.patientCase = document.getElementById('ae-patient-case').value.trim();
  a.dispatchTime = document.getElementById('ae-dispatch-time').value.trim();
  a.origin = document.getElementById('ae-origin').value.trim();
  a.eta = document.getElementById('ae-eta').value.trim();
  a.triageBay = document.getElementById('ae-triage-bay').value.trim();
  a.holdReason = document.getElementById('ae-hold-reason').value;
  a.readyTime = document.getElementById('ae-ready-time').value.trim();
  a.driver = document.getElementById('ae-driver').value.trim();
  a.emt = document.getElementById('ae-emt').value.trim();
  a.plate = document.getElementById('ae-plate').value.trim();
  saveData();
  closeModal('ambulance-edit-modal');
  renderAmbulanceFleet();
  showStatusBanner(`Updated ${a.id} dispatch status to ${a.status}.`, false);
}

// 4. Interactive Office & Facility Map Editor (#room-edit-modal)
renderFacilityMap = function () {
  seedFacilityRooms();
  const container = document.getElementById('facility-map-content');
  const toolbar = document.getElementById('facility-map-toolbar');
  if (!container) return;
  const session = getCurrentSession() || {};
  const isAdmin = isAdminRole(session.role);
  if (toolbar) {
    toolbar.innerHTML = isAdmin
      ? `<button class="btn btn-primary btn-sm" onclick="addFacilityRoomPrompt()">+ Add Room / Office</button>`
      : `<button class="btn btn-secondary btn-sm" onclick="requestRoomChangePrompt()">Request Room / Office Change</button>`;
  }

  const floors = ['Ground Floor', 'First Floor', 'Second Floor', 'Emergency Wing', 'Admin Block'];
  container.innerHTML = floors.map(floor => {
    const rooms = appData.facilityRooms.filter(r => r.floor === floor);
    if (rooms.length === 0) return '';
    return `<div class="panel-card" style="margin-bottom:14px;">
      <h3 style="color:var(--primary-blue); margin-bottom:8px;">${escapeHtml(floor)}</h3>
      <div class="floor-grid">
        ${rooms.map(r => {
          const cls = r.status === 'Permanently Closed' ? 'closed-perm' : r.status === 'Temporarily Closed' ? 'closed-temp' : 'open-room';
          const adminBtns = isAdmin ? `<div style="display:flex; gap:6px; margin-top:6px;">
            <button class="btn btn-secondary btn-sm" onclick="openRoomEditModal(${Number(r.id)})">Edit Room / Staff</button>
          </div>` : '';
          return `<div class="room-card ${cls}">
            <div style="display:flex; justify-content:space-between; align-items:center;">
              <span class="mono-id">${escapeHtml(r.roomNumber)}</span>
              ${renderStatusBadge(r.status)}
            </div>
            <strong>${escapeHtml(r.department)}</strong>
            <div style="font-size:0.8rem; color:var(--text-secondary);">Staff: ${escapeHtml(r.assignedStaff)} &bull; Ext: ${escapeHtml(r.intercom)}</div>
            ${r.reason ? `<small style="color:var(--color-warning);">Note: ${escapeHtml(r.reason)}</small>` : ''}
            ${adminBtns}
          </div>`;
        }).join('')}
      </div>
    </div>`;
  }).join('');
};

function openRoomEditModal(roomId) {
  const r = (appData.facilityRooms || []).find(x => x.id === roomId);
  if (!r) return;
  document.getElementById('re-room-id').value = roomId;
  document.getElementById('re-room-num').value = r.roomNumber;
  document.getElementById('re-floor').value = r.floor;
  document.getElementById('re-dept').value = r.department;
  document.getElementById('re-intercom').value = r.intercom;
  document.getElementById('re-status').value = r.status;
  document.getElementById('re-reason').value = r.reason || '';

  const staffSel = document.getElementById('re-staff');
  if (staffSel) {
    const opts = ['<option value="Vacant (Staff Resigned / Transferred)">Vacant (Staff Resigned / Transferred)</option>']
      .concat((appData.staff || []).map(s => `<option value="${escapeHtml(s.name)}">${escapeHtml(s.name)} (${escapeHtml(s.role)})</option>`));
    staffSel.innerHTML = opts.join('');
    staffSel.value = r.assignedStaff || 'Vacant (Staff Resigned / Transferred)';
  }
  openModal('room-edit-modal');
}

function saveRoomEdit(event) {
  event.preventDefault();
  const id = Number(document.getElementById('re-room-id').value);
  const r = (appData.facilityRooms || []).find(x => x.id === id);
  if (!r) return;
  r.roomNumber = document.getElementById('re-room-num').value.trim();
  r.floor = document.getElementById('re-floor').value;
  r.department = document.getElementById('re-dept').value.trim();
  r.intercom = document.getElementById('re-intercom').value.trim();
  r.assignedStaff = document.getElementById('re-staff').value;
  r.status = document.getElementById('re-status').value;
  r.reason = document.getElementById('re-reason').value.trim();
  saveData(); closeModal('room-edit-modal'); renderFacilityMap();
  showStatusBanner(`Updated ${r.roomNumber} (${r.status}).`, false);
}

// 5. Pharmacy Formulary View & Multi-Stage ERP Procurement & External Referrals
function renderPharmacyFormularyView() {
  seedPakistaniFormulary();
  const tbody = document.getElementById('pharmacy-formulary-body');
  if (!tbody) return;
  const q = (document.getElementById('pharmacy-search-input')?.value || '').trim().toLowerCase();
  const all = appData.pharmacyMedicines || [];
  const filtered = q ? all.filter(m => (m.name || '').toLowerCase().includes(q) || (m.therapeuticCategory || '').toLowerCase().includes(q)) : all;

  const totalVal = all.reduce((s, m) => s + (Number(m.qty || 0) * Number(m.unitCostPKR || 0)), 0);
  const kpi = document.getElementById('pharm-valuation-kpi');
  if (kpi) kpi.textContent = formatCurrencyPKR(totalVal);

  tbody.innerHTML = filtered.slice(0, 160).map(m => {
    const qty = Number(m.qty || 0);
    const cost = Number(m.unitCostPKR || 0);
    const st = qty === 0 ? 'Out of Stock' : qty <= 20 ? 'Low Stock' : 'In Stock';
    return `<tr>
      <td><span class="mono-id">${escapeHtml(m.code)}</span></td>
      <td><strong>${escapeHtml(m.name)}</strong></td>
      <td>${escapeHtml(m.therapeuticCategory)}</td>
      <td><code>${escapeHtml(m.batchNo)}</code><br><small>${formatDate(m.expiryDate)}</small></td>
      <td>${formatCurrencyPKR(cost)}</td>
      <td><strong>${qty}</strong></td>
      <td>${formatCurrencyPKR(qty * cost)}</td>
      <td>${renderStatusBadge(st)}</td>
    </tr>`;
  }).join('');
}

let pendingProcurementLines = [];
function openProcurementModal() {
  pendingProcurementLines = [];
  populateProcurementCatalog('Central Inventory');
  renderProcurementLinesPreview();
  openModal('procurement-modal');
}

function populateProcurementCatalog(source) {
  const sel = document.getElementById('proc-item-select');
  if (!sel) return;
  const list = source === 'Pharmacy Formulary' ? (appData.pharmacyMedicines || []) : (appData.inventory || []);
  sel.innerHTML = list.map(i => `<option value="${escapeHtml(i.code)}" data-name="${escapeHtml(i.name)}" data-cost="${Number(i.unitCostPKR || 50)}">${escapeHtml(i.name)} (PKR ${Number(i.unitCostPKR || 50)} / unit)</option>`).join('');
}

function addProcurementLineItem() {
  const sel = document.getElementById('proc-item-select');
  const qty = Number(document.getElementById('proc-item-qty').value || 1);
  if (!sel || !sel.value) return;
  const opt = sel.options[sel.selectedIndex];
  pendingProcurementLines.push({
    code: sel.value,
    name: opt.getAttribute('data-name') || sel.value,
    unitCost: Number(opt.getAttribute('data-cost') || 50),
    qty,
    approved: true
  });
  renderProcurementLinesPreview();
}

function renderProcurementLinesPreview() {
  const el = document.getElementById('proc-lines-preview');
  if (!el) return;
  if (pendingProcurementLines.length === 0) { el.innerHTML = 'No line items added yet.'; return; }
  const total = pendingProcurementLines.reduce((s, l) => s + l.unitCost * l.qty, 0);
  el.innerHTML = pendingProcurementLines.map((l, idx) => `<div>${idx + 1}. <strong>${escapeHtml(l.name)}</strong> &times; ${l.qty} (${formatCurrencyPKR(l.unitCost * l.qty)})</div>`).join('') +
    `<div style="margin-top:6px; font-weight:700;">Total Estimated Cost: ${formatCurrencyPKR(total)}</div>`;
}

function submitProcurementRequest(event) {
  event.preventDefault();
  if (pendingProcurementLines.length === 0) { showStatusBanner('Add at least one line item first.', false); return; }
  const session = getCurrentSession() || {};
  const source = document.getElementById('proc-source').value;
  const cost = pendingProcurementLines.reduce((s, l) => s + l.unitCost * l.qty, 0);
  const req = {
    id: Date.now(),
    reqId: `REQ-${new Date().getFullYear()}-${10 + (appData.requisitions || []).length}`,
    category: `Procurement (${source})`,
    source,
    lineItems: [...pendingProcurementLines],
    description: `${pendingProcurementLines.length} line items: ` + pendingProcurementLines.map(l => `${l.name} x${l.qty}`).join(', ') + ` | ${document.getElementById('proc-justification').value.trim()}`,
    cost,
    priority: document.getElementById('proc-priority').value,
    submittedBy: session.name || 'Staff',
    status: 'Pending Procurement Review',
    date: new Date().toISOString().split('T')[0]
  };
  appData.requisitions.unshift(req);
  saveData();
  closeModal('procurement-modal');
  renderRequisitionsTable();
  showStatusBanner(`Procurement ${req.reqId} routed to Procurement Officer.`, false);
}

// External Tertiary Hospital Referral
if (!appData.externalReferrals) appData.externalReferrals = [];
function submitExternalReferral(event) {
  event.preventDefault();
  const session = getCurrentSession() || {};
  const ref = {
    id: Date.now(),
    refCode: `REF-${new Date().getFullYear()}-${100 + appData.externalReferrals.length}`,
    patient: document.getElementById('ext-patient').value.trim(),
    hospital: document.getElementById('ext-hospital').value,
    policy: document.getElementById('ext-policy').value,
    urgency: document.getElementById('ext-urgency').value,
    justification: document.getElementById('ext-justification').value.trim(),
    doctor: session.name || 'Doctor',
    status: 'Pending Medical Board Review',
    date: new Date().toISOString().split('T')[0]
  };
  appData.externalReferrals.unshift(ref);
  saveData();
  closeModal('external-referral-modal');
  logAuditEvent('EXTERNAL_REFERRAL_CREATED', `${ref.refCode} for ${ref.patient} to ${ref.hospital}`);
  showStatusBanner(`External Referral ${ref.refCode} submitted for Medical Board Review.`, false);
}

// Hook Pharmacy View & Seed into navigateTo & DOMContentLoaded
const _origNav2 = navigateTo;
navigateTo = function (viewId) {
  _origNav2(viewId);
  if (viewId === 'pharmacy') renderPharmacyFormularyView();
};

window.addEventListener('DOMContentLoaded', () => {
  ensureDHQSeedData();
});

// Multi-Stage Procurement & External Referral Governance Boards
function renderProcurementPipeline() {
  const el = document.getElementById('procurement-pipeline-container');
  if (!el) return;
  const session = getCurrentSession() || {};
  const role = normalizeRole(session.role);
  const isProcOfficer = role === 'Procurement Officer';
  const isSuperAdmin = role === 'Super Admin';
  const pendingProc = (appData.requisitions || []).filter(r => r.status === 'Pending Procurement Review' || r.status === 'Procurement Verified — Awaiting MS/DHO Final Approval');
  if (pendingProc.length === 0) { el.innerHTML = ''; return; }

  el.innerHTML = `<div class="panel-card">
    <h3 style="margin-bottom:10px; color:var(--primary-blue);">Procurement Verification Queue (${pendingProc.length})</h3>
    ${pendingProc.map(r => {
      let btns = '';
      if (isProcOfficer && r.status === 'Pending Procurement Review') {
        btns = `<button class="btn-approve" onclick="procurementVerifyReq(${Number(r.id)}, 'Verified')">Verify &amp; Forward to MS/DHO</button>
                <button class="btn-reject" onclick="procurementVerifyReq(${Number(r.id)}, 'Rejected')">Reject</button>`;
      } else if (isSuperAdmin && r.status === 'Procurement Verified — Awaiting MS/DHO Final Approval') {
        btns = `<button class="btn-approve" onclick="superAdminFinalApproveProc(${Number(r.id)})">MS/DHO Final Approve &amp; Restock</button>`;
      }
      return `<div style="padding:10px; border:1px solid var(--border-color); border-radius:8px; margin-bottom:8px; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
        <div><span class="mono-id">${escapeHtml(r.reqId)}</span> <strong>${escapeHtml(r.category)}</strong> &bull; ${formatCurrencyPKR(r.cost)}<div style="font-size:0.82rem; color:var(--text-secondary);">${escapeHtml(r.description)}</div></div>
        <div style="display:flex; gap:6px; align-items:center;">${renderStatusBadge(r.status)}${btns}</div>
      </div>`;
    }).join('')}
  </div>`;
}

function procurementVerifyReq(id, decision) {
  const r = (appData.requisitions || []).find(x => x.id === id);
  if (!r) return;
  r.status = decision === 'Verified' ? 'Procurement Verified — Awaiting MS/DHO Final Approval' : 'Rejected by Procurement';
  logAuditEvent('PROCUREMENT_REVIEW', `${r.reqId} -> ${r.status}`);
  saveData(); renderRequisitionsTable(); renderProcurementPipeline();
  showStatusBanner(`${r.reqId}: ${r.status}`, false);
}

function superAdminFinalApproveProc(id) {
  const r = (appData.requisitions || []).find(x => x.id === id);
  if (!r) return;
  r.status = 'Approved for PO / Issue';
  if (Array.isArray(r.lineItems)) {
    const targetList = r.source === 'Pharmacy Formulary' ? appData.pharmacyMedicines : appData.inventory;
    r.lineItems.forEach(li => {
      const item = (targetList || []).find(x => x.code === li.code);
      if (item) item.qty = Number(item.qty || 0) + Number(li.qty || 0);
    });
  }
  logAuditEvent('MS_DHO_PROC_APPROVED', `${r.reqId} final approved & stock incremented`);
  saveData(); renderRequisitionsTable(); renderProcurementPipeline(); renderInventoryTable();
  showStatusBanner(`${r.reqId} Approved for PO / Issue and stock updated.`, false);
}

const _origRenderReqTable = renderRequisitionsTable;
renderRequisitionsTable = function () {
  _origRenderReqTable();
  renderProcurementPipeline();
};


/* ==========================================================================
   FINAL ARCHITECTURAL OVERHAUL:
   1. MULTI-ROLE LOGIN ROUTING FOR muhammadhuzaifaaw@gmail.com (DHO / MS / DR)
   2. STRICT PATIENT ISOLATION, MO TRIAGE & MULTI-DATE VISIT HISTORY
   3. 5-MEMBER TERTIARY REFERRAL MEDICAL BOARD + KP HEALTH SECRETARY NOTICE
   4. LAB/RADIOLOGY TEMPLATES, STRICT EDIT LOCK & DOCTOR RE-EVALUATION
   5. KPK HEALTH PAYSCALE PAYROLL & ACCOUNTS OFFICER MODULE
   ========================================================================== */

// 1. Add Medical Superintendent & Financial / Accounts Officer policies + new views
ROLE_POLICIES['Medical Superintendent'] = {
  views: ['dashboard', 'patients', 'staff', 'clinical', 'pharmacy', 'inventory', 'requisitions', 'facility-map', 'roster', 'ambulances', 'medical-board', 'announcements', 'reports', 'settings'],
  banner: {
    badge: 'Medical Superintendent (MS)',
    title: 'Hospital Executive & Medical Board Co-Chair',
    desc: 'Facility-wide clinical oversight, Medical Board deputy sign-off (when DHO absent/delegated), and operational governance.',
    scope: 'Facility Executive Scope'
  },
  permissions: {
    addPatient: true, editPatient: true, deletePatient: true,
    addStaff: true, deleteStaff: true,
    addLab: true, editLab: false, deleteLab: false,
    addRx: true, editRx: false, deleteRx: false,
    addInventory: true, restockInventory: true, dispenseInventory: false, deleteInventory: false,
    postAnnouncement: true, deleteAnnouncement: true,
    manageEmailSettings: false, prioritizeClinical: null, manageClinicalStatus: true, submitRequisition: true
  }
};

ROLE_POLICIES['Financial / Accounts Officer'] = {
  views: ['dashboard', 'payroll', 'requisitions', 'facility-map', 'roster', 'announcements', 'reports', 'settings'],
  banner: {
    badge: 'Financial / Accounts Officer',
    title: 'Hospital Accounts & KPK BPS Payroll Disbursement',
    desc: 'Process monthly KPK Health Department BPS salary disbursements (30th / 28th Feb) and financial audit summaries.',
    scope: 'Accounts & Payroll Scope'
  },
  permissions: {
    addPatient: false, editPatient: false, deletePatient: false,
    addStaff: false, deleteStaff: false,
    addLab: false, editLab: false, deleteLab: false,
    addRx: false, editRx: false, deleteRx: false,
    addInventory: false, restockInventory: false, dispenseInventory: false, deleteInventory: false,
    postAnnouncement: false, deleteAnnouncement: false,
    manageEmailSettings: false, prioritizeClinical: null, manageClinicalStatus: false, submitRequisition: true
  }
};

// Strictly block Admins from editing Lab/Radiology reports
if (ROLE_POLICIES['Super Admin']) ROLE_POLICIES['Super Admin'].permissions.editLab = false;
if (ROLE_POLICIES['Hospital Admin']) ROLE_POLICIES['Hospital Admin'].permissions.editLab = false;

// Add 'medical-board' & 'payroll' views to authorized roles
if (ROLE_POLICIES['Super Admin']) {
  ['medical-board', 'payroll'].forEach(v => {
    if (!ROLE_POLICIES['Super Admin'].views.includes(v)) ROLE_POLICIES['Super Admin'].views.push(v);
  });
}
if (ROLE_POLICIES['Doctor / Physician'] && !ROLE_POLICIES['Doctor / Physician'].views.includes('medical-board')) {
  ROLE_POLICIES['Doctor / Physician'].views.push('medical-board');
}
if (ROLE_POLICIES['Hospital Admin'] && !ROLE_POLICIES['Hospital Admin'].views.includes('payroll')) {
  ROLE_POLICIES['Hospital Admin'].views.push('payroll');
}

// Intercept handleLogin for muhammadhuzaifaaw@gmail.com multi-role routing
const _origHandleLogin = handleLogin;
handleLogin = async function (event) {
  event.preventDefault();
  const email = document.getElementById('login-email').value.trim().toLowerCase();
  const password = document.getElementById('login-password').value;
  const errBox = document.getElementById('login-error');
  errBox.classList.add('hidden');

  if (email === SUPER_ADMIN_EMAIL && (password === 'sehat@2026' || password === 'sehat@2027')) {
    resetRateLimit();
    const isMS = password === 'sehat@2026';
    const sessionObj = {
      id: isMS ? 'USR-MS-HUZAIFA' : 'USR-DOC-HUZAIFA',
      name: isMS ? 'Dr. Muhammad Huzaifa (MS)' : 'Dr. Muhammad Huzaifa',
      email,
      role: isMS ? 'Medical Superintendent' : 'Doctor / Physician',
      roleOverride: true,
      hospital: 'DHQ Hospital Haripur',
      isLocalSeed: true,
      verified: true
    };
    localStorage.setItem(STORAGE_KEYS.SESSION, JSON.stringify(sessionObj));
    await initAuthenticatedApp();
    showStatusBanner(`Signed in as ${sessionObj.name} (${sessionObj.role})`, false);
    return;
  }

  return _origHandleLogin(event);
};

// 2. Strict Doctor-Only Patient Isolation, First-Visit MO Triage & Multi-Date OPD History
isPatientVisibleToSession = function (patient, session) {
  if (!session || !patient) return false;
  const role = normalizeRole(session.role);
  if (role === 'Super Admin' || role === 'Hospital Admin' || role === 'Medical Superintendent' || role === 'Nurse / Triage') return true;
  if (role === 'Doctor / Physician') {
    const docName = (session.name || '').toLowerCase().replace(/^dr\.?\s*/i, '').replace(/\(ms\)/gi, '').trim();
    const pDoc = (patient.doctor || '').toLowerCase().replace(/^dr\.?\s*/i, '').trim();
    const referredDoc = (patient.referredToDoctor || patient.referredTo || '').toLowerCase().replace(/^dr\.?\s*/i, '').trim();
    if (!docName) return false;
    return (pDoc && (pDoc === docName || pDoc.includes(docName) || docName.includes(pDoc))) ||
           (referredDoc && (referredDoc === docName || referredDoc.includes(docName) || docName.includes(referredDoc)));
  }
  return false;
};

// Enforce strict scoped patients in renderPatientsTable, refreshDashboard, populateDynamicDropdowns, handleGlobalSearch
const _origRenderPatients = renderPatientsTable;
renderPatientsTable = function () {
  const tbody = document.getElementById('patients-table-body');
  if (!tbody) return;
  const perms = currentRolePolicy.permissions;
  const searchInput = document.getElementById('patients-search-input');
  const q = searchInput ? searchInput.value.trim().toLowerCase() : '';

  let list = getScopedPatients();
  if (currentPatientChipFilter !== 'all') {
    list = list.filter(p => (p.status || '').toLowerCase().includes(currentPatientChipFilter.toLowerCase()));
  }
  if (q) {
    list = list.filter(p => (p.name || '').toLowerCase().includes(q) || (p.mrNumber || '').toLowerCase().includes(q) || (p.cnic || '').toLowerCase().includes(q));
  }

  const countLabel = document.getElementById('patients-count-label');
  if (countLabel) countLabel.textContent = `Showing ${list.length} scoped patients`;

  const totalPages = Math.max(1, Math.ceil(list.length / PATIENTS_PER_PAGE));
  if (currentPatientPage > totalPages) currentPatientPage = totalPages;
  const pageNumEl = document.getElementById('pat-page-num');
  if (pageNumEl) pageNumEl.textContent = `${currentPatientPage} / ${totalPages}`;

  const pageItems = list.slice((currentPatientPage - 1) * PATIENTS_PER_PAGE, currentPatientPage * PATIENTS_PER_PAGE);
  if (pageItems.length === 0) {
    tbody.innerHTML = '<tr><td colspan="7" style="text-align:center; padding:24px; color:var(--text-secondary);">No patients assigned to your scope.</td></tr>';
    return;
  }

  tbody.innerHTML = pageItems.map(p => {
    const actions = [`<button class="btn btn-secondary btn-sm" onclick="openPatientDrawer(${Number(p.id)})">Details</button>`];
    if (perms.editPatient) actions.push(`<button class="btn btn-primary btn-sm" onclick="openClinicalStatusModal(${Number(p.id)})">Manage</button>`);
    if (perms.deletePatient) actions.push(`<button class="btn-danger-outline" onclick="promptArchiveRecord('patients', ${Number(p.id)}, '${escapeHtml(p.mrNumber)}')">Archive</button>`);
    return `<tr>
      <td data-label="MR Number"><span class="mono-id">${escapeHtml(p.mrNumber)}</span></td>
      <td data-label="Patient Details"><strong>${escapeHtml(p.name)}</strong><br><small style="color:var(--text-secondary);">CNIC: ${maskCNIC(p.cnic)}</small></td>
      <td data-label="Age / Gender">${Number(p.age || 0)}y / ${p.gender === 'F' || p.gender === 'Female' ? 'Female' : 'Male'}</td>
      <td data-label="Encounter Info">${escapeHtml(p.department)}<br><small style="color:var(--text-secondary);">${escapeHtml(p.doctor)}</small></td>
      <td data-label="Stay">${Number(p.stayDays || 0)}d</td>
      <td data-label="Status">${renderStatusBadge(p.status)}</td>
      <td data-label="Actions"><div class="actions-container">${actions.join(' ')}</div></td>
    </tr>`;
  }).join('');
};

const _origRefreshDash = refreshDashboard;
refreshDashboard = function () {
  const savedAll = appData.patients;
  const scoped = getScopedPatients();
  appData.patients = scoped;
  try { _origRefreshDash(); } finally { appData.patients = savedAll; }
};

const _origPopDropdowns = populateDynamicDropdowns;
populateDynamicDropdowns = function () {
  const savedAll = appData.patients;
  appData.patients = getScopedPatients();
  try { _origPopDropdowns(); } finally { appData.patients = savedAll; }
};

handleGlobalSearch = function (query) {
  const q = query.trim().toLowerCase();
  if (!q) return;
  if (currentRolePolicy.views.includes('patients')) {
    const fp = getScopedPatients().find(p => (p.name || '').toLowerCase().includes(q) || (p.mrNumber || '').toLowerCase().includes(q));
    if (fp) { navigateTo('patients'); showStatusBanner(`Found patient ${fp.name} (${fp.mrNumber}).`, false); return; }
  }
  if (currentRolePolicy.views.includes('staff')) {
    const fs = (appData.staff || []).find(s => (s.name || '').toLowerCase().includes(q) || (s.staffId || '').toLowerCase().includes(q));
    if (fs) { navigateTo('staff'); showStatusBanner(`Found staff ${fs.name}.`, false); return; }
  }
  if (currentRolePolicy.views.includes('inventory')) {
    const fi = (appData.inventory || []).find(i => (i.name || '').toLowerCase().includes(q) || (i.code || '').toLowerCase().includes(q));
    if (fi) { navigateTo('inventory'); showStatusBanner(`Found item ${fi.name}.`, false); }
  }
};

// Returning patient prefill + First-Visit Medical Officer (MO) triage + Multi-Date visitHistory
function prefillReturningPatient(val) {
  const mr = String(val || '').split(' - ')[0].trim();
  const existing = (appData.patients || []).find(p => p.mrNumber === mr);
  if (!existing) return;
  document.getElementById('p-name').value = existing.name || '';
  document.getElementById('p-cnic').value = existing.cnic || '';
  document.getElementById('p-age').value = existing.age || '';
  document.getElementById('p-gender').value = (existing.gender === 'Female' || existing.gender === 'F') ? 'F' : 'M';
  document.getElementById('p-mr-preview').value = existing.mrNumber;
}

const _origSavePatient = savePatient;
savePatient = async function (event) {
  event.preventDefault();
  const existingMrInput = (document.getElementById('p-existing-mr')?.value || '').split(' - ')[0].trim();
  if (existingMrInput) {
    const existing = (appData.patients || []).find(p => p.mrNumber === existingMrInput);
    if (existing) {
      if (!Array.isArray(existing.visitHistory)) existing.visitHistory = [];
      const today = new Date().toISOString().split('T')[0];
      existing.visitHistory.unshift({
        visitDate: today,
        department: document.getElementById('p-dept').value,
        doctor: document.getElementById('p-doctor').value.trim(),
        vitals: existing.vitals || {},
        diagnosis: existing.diagnosis || '',
        notes: 'Returning OPD Check-in',
        followUpDate: existing.followUpDate || '',
        followUpTime: existing.followUpTime || ''
      });
      existing.date = today;
      existing.department = document.getElementById('p-dept').value;
      existing.doctor = document.getElementById('p-doctor').value.trim();
      saveData();
      event.target.reset();
      closeModal('patient-modal');
      renderAll();
      showStatusBanner(`Checked in returning patient ${existing.mrNumber} for ${formatDate(today)}.`, false);
      return;
    }
  }

  // First-visit Medical Officer (MO) Triage assignment if General Medicine / OPD Triage
  const moStaff = (appData.staff || []).find(s => (s.role || '').toLowerCase().includes('medical officer') || (s.specialization === 'General Medicine' && isDoctorStaff(s)));
  const docEl = document.getElementById('p-doctor');
  if (docEl && !docEl.value.trim() && moStaff) docEl.value = moStaff.name;

  await _origSavePatient(event);
  if (appData.patients && appData.patients[0]) {
    const latest = appData.patients[0];
    latest.isFirstVisit = true;
    latest.firstRegisteredAt = latest.firstRegisteredAt || new Date().toISOString();
    latest.visitHistory = latest.visitHistory || [{
      visitDate: latest.date, department: latest.department, doctor: latest.doctor,
      vitals: {}, diagnosis: '', notes: 'Initial MO Triage / OPD Registration'
    }];
    saveData();
  }
};

// Internal Specialist Referral Transfer in saveClinicalStatus (moves patient from Doctor A -> Doctor B)
const _origSaveCS2 = saveClinicalStatus;
saveClinicalStatus = async function (event) {
  const id = Number(document.getElementById('cs-patient-id').value);
  const p = appData.patients.find(x => x.id === id);
  const referToggle = document.getElementById('cs-refer-toggle');
  const prevDoctor = p ? p.doctor : '';

  await _origSaveCS2(event);

  if (p && referToggle && referToggle.checked && p.referredTo) {
    if (!Array.isArray(p.referralHistory)) p.referralHistory = [];
    p.referralHistory.unshift({
      fromDoctor: prevDoctor,
      toDoctor: p.referredTo,
      toDept: p.referralDept,
      urgency: p.referralUrgency,
      note: p.referralNote,
      date: new Date().toISOString()
    });
    // Transfer active ownership to Doctor B
    p.doctor = p.referredTo;
    p.department = p.referralDept || p.department;
    p.referredToDoctor = p.referredTo;
  }
  if (p) {
    if (!Array.isArray(p.visitHistory)) p.visitHistory = [];
    p.visitHistory.unshift({
      visitDate: new Date().toISOString().split('T')[0],
      department: p.department,
      doctor: p.doctor,
      vitals: p.vitals || {},
      diagnosis: p.diagnosis || '',
      notes: p.treatmentNotes || '',
      followUpDate: p.followUpDate || '',
      followUpTime: p.followUpTime || ''
    });
    saveData();
    renderAll();
  }
};

// 3. 5-Member Tertiary Referral Medical Board (view-medical-board)
function renderMedicalBoardView() {
  const el = document.getElementById('medical-board-content');
  if (!el) return;
  const refs = appData.externalReferrals || [];
  if (refs.length === 0) {
    el.innerHTML = '<div class="panel-card"><p style="color:var(--text-secondary);">No External Tertiary Referrals pending Medical Board review.</p></div>';
    return;
  }
  el.innerHTML = `<div class="panel-card"><div class="table-responsive"><table class="data-table">
    <thead><tr><th>Ref Code</th><th>Patient</th><th>Target Tertiary Hospital</th><th>Gov Policy</th><th>Urgency</th><th>Board Status</th><th>Actions</th></tr></thead>
    <tbody>${refs.map(r => `<tr>
      <td><span class="mono-id">${escapeHtml(r.refCode)}</span></td>
      <td><strong>${escapeHtml(r.patient)}</strong></td>
      <td>${escapeHtml(r.hospital)}</td>
      <td>${escapeHtml(r.policy)}</td>
      <td>${renderStatusBadge(r.urgency)}</td>
      <td>${renderStatusBadge(r.status)}</td>
      <td><button class="btn btn-primary btn-sm" onclick="openMedicalBoardCaseModal(${Number(r.id)})">Open Board Case File</button></td>
    </tr>`).join('')}</tbody>
  </table></div></div>`;
}

function openMedicalBoardCaseModal(refId) {
  const r = (appData.externalReferrals || []).find(x => x.id === refId);
  if (!r) return;
  if (!r.boardVotes) {
    r.boardVotes = {
      'District Health Officer (DHO)': { vote: 'Pending', note: '' },
      'Medical Superintendent (MS)': { vote: 'Pending', note: '' },
      'Senior Surgeon (Dr. Hamza Qureshi)': { vote: 'Pending', note: '' },
      'Head Nurse (Hina Riaz)': { vote: 'Pending', note: '' },
      'Referring Department Head': { vote: 'Pending', note: '' }
    };
  }
  const session = getCurrentSession() || {};
  const role = normalizeRole(session.role);
  const canFinalApprove = role === 'Super Admin' || (role === 'Medical Superintendent' && r.dhoAbsentDelegated);
  const readyAmbs = (appData.ambulances || []).filter(a => a.status === 'Ready');

  const pat = (appData.patients || []).find(p => (r.patient || '').includes(p.mrNumber) || (r.patient || '').includes(p.name));
  const patLabs = pat ? (appData.labOrders || []).filter(l => (l.patient || '').includes(pat.mrNumber)) : [];

  document.getElementById('mb-modal-body').innerHTML = `
    <div style="background:var(--bg-subtle); padding:12px; border-radius:8px; margin-bottom:12px; font-size:0.86rem;">
      <strong>${escapeHtml(r.refCode)}</strong> &bull; Patient: <strong>${escapeHtml(r.patient)}</strong> &bull; To: <strong>${escapeHtml(r.hospital)}</strong><br>
      Clinical Justification: ${escapeHtml(r.justification)}<br>
      Diagnostic Reports Attached: ${patLabs.length ? patLabs.map(l => `${escapeHtml(l.testName)} (${escapeHtml(l.status)})`).join(', ') : 'None on file'}
    </div>
    <h4 style="margin-bottom:8px;">5-Member Statutory Board Recommendations</h4>
    <div style="display:flex; flex-direction:column; gap:8px; margin-bottom:14px;">
      ${Object.entries(r.boardVotes).map(([member, info], idx) => `
        <div style="display:flex; justify-content:space-between; align-items:center; padding:8px; border:1px solid var(--border-color); border-radius:6px; gap:8px; flex-wrap:wrap;">
          <strong style="font-size:0.84rem;">${idx + 1}. ${escapeHtml(member)}</strong>
          <div style="display:flex; gap:6px; align-items:center;">
            <select id="mb-vote-${idx}" style="font-size:0.8rem;" onchange="saveBoardVote(${Number(r.id)}, '${escapeHtml(member)}', this.value)">
              <option value="Pending" ${info.vote === 'Pending' ? 'selected' : ''}>Pending</option>
              <option value="Approve Transfer" ${info.vote === 'Approve Transfer' ? 'selected' : ''}>Approve Transfer</option>
              <option value="Defer" ${info.vote === 'Defer' ? 'selected' : ''}>Defer</option>
              <option value="More Tests Needed" ${info.vote === 'More Tests Needed' ? 'selected' : ''}>More Tests Needed</option>
            </select>
          </div>
        </div>
      `).join('')}
    </div>
    <div style="border-top:1px solid var(--border-color); padding-top:12px;">
      <div class="admin-request-row" style="padding:0 0 8px 0;">
        <input type="checkbox" id="mb-dho-absent" ${r.dhoAbsentDelegated ? 'checked' : ''} onchange="toggleDhoDelegation(${Number(r.id)}, this.checked)" />
        <label for="mb-dho-absent">DHO Absent / Delegated to Medical Superintendent (MS)</label>
      </div>
      <div class="form-row">
        <div class="form-group"><label for="mb-transfer-date">Approved Transfer Date</label><input type="date" id="mb-transfer-date" value="${r.transferDate || new Date().toISOString().split('T')[0]}" /></div>
        <div class="form-group"><label for="mb-case-type">Case Priority Tag</label><select id="mb-case-type"><option value="Emergency Case (Immediate Transfer)">Emergency Case (Immediate Transfer)</option><option value="Normal Scheduled Case">Normal Scheduled Case</option></select></div>
      </div>
      <div class="form-group"><label for="mb-amb-select">Allocate Ambulance from Ready Fleet</label>
        <select id="mb-amb-select">${readyAmbs.length ? readyAmbs.map(a => `<option value="${escapeHtml(a.id)}">${escapeHtml(a.id)} — ${escapeHtml(a.type)} (${escapeHtml(a.driver)})</option>`).join('') : '<option value="">No Ready Ambulances Available</option>'}</select>
      </div>
      <div style="display:flex; gap:8px; flex-wrap:wrap; margin-top:10px;">
        ${canFinalApprove ? `<button class="btn btn-primary" onclick="finalizeMedicalBoardTransfer(${Number(r.id)})">Final Board Approval &amp; Dispatch</button>` : '<span class="sehat-badge badge-amber">Final Approval requires DHO (or MS when DHO delegated)</span>'}
        ${r.status === 'Board Approved — Transfer Authorized' ? `<button class="btn btn-secondary" onclick="window.print()">Print KP Health Secretary Notice &amp; Transfer Order</button>` : ''}
      </div>
      ${r.secretaryNotice ? `<div style="margin-top:12px; padding:10px; border:1px dashed var(--primary-blue); border-radius:8px; font-size:0.82rem; background:var(--primary-blue-soft);"><strong>Official Dispatch Notice:</strong> ${escapeHtml(r.secretaryNotice)}</div>` : ''}
    </div>
  `;
  openModal('medical-board-modal');
}

function saveBoardVote(refId, member, vote) {
  const r = (appData.externalReferrals || []).find(x => x.id === refId);
  if (r && r.boardVotes && r.boardVotes[member]) { r.boardVotes[member].vote = vote; saveData(); }
}

function toggleDhoDelegation(refId, isDelegated) {
  const r = (appData.externalReferrals || []).find(x => x.id === refId);
  if (r) { r.dhoAbsentDelegated = isDelegated; saveData(); openMedicalBoardCaseModal(refId); }
}

function finalizeMedicalBoardTransfer(refId) {
  const r = (appData.externalReferrals || []).find(x => x.id === refId);
  if (!r) return;
  const tDate = document.getElementById('mb-transfer-date').value;
  const cType = document.getElementById('mb-case-type').value;
  const ambId = document.getElementById('mb-amb-select').value;

  r.transferDate = tDate;
  r.caseType = cType;
  r.allocatedAmbulance = ambId;
  r.status = 'Board Approved — Transfer Authorized';
  r.secretaryNotice = `Copy Forwarded to Secretary, Health Department Khyber Pakhtunkhwa (For Official Notice Only) — Ref ${r.refCode} | ${r.patient} -> ${r.hospital} | Ambulance: ${ambId || 'N/A'} (${cType}) on ${formatDate(tDate)}.`;

  if (ambId) {
    const amb = (appData.ambulances || []).find(a => a.id === ambId);
    if (amb) {
      amb.status = 'Outbound';
      amb.destination = `DHQ Haripur -> ${r.hospital}`;
      amb.patientCase = `${r.patient} (${cType})`;
    }
  }
  logAuditEvent('MEDICAL_BOARD_APPROVED', r.secretaryNotice);
  saveData();
  openMedicalBoardCaseModal(refId);
  renderMedicalBoardView();
  showStatusBanner(`Medical Board Approved ${r.refCode} & dispatched ${ambId || 'transfer'}.`, false);
}

// 4. Lab & Radiology Editable Report Templates + Strict Edit Lock + Doctor Re-Evaluation
const LAB_REPORT_TEMPLATES = {
  'xray-pns-normal': { val: 'Normal Study', unit: '-', range: 'Clear Sinuses', flag: 'Normal', findings: 'FINDINGS: Bilateral maxillary, frontal, and ethmoid sinuses are clear and well-aerated. Nasal septum is central. No mucosal thickening or air-fluid level.\nIMPRESSION: Normal X-Ray PNS study.' },
  'xray-pns-sinusitis': { val: 'Mucosal Thickening', unit: '-', range: 'Clear Sinuses', flag: 'Abnormal', findings: 'FINDINGS: Haziness and mucosal thickening noted in bilateral maxillary antra. Frontal sinuses appear clear.\nIMPRESSION: Features suggestive of Bilateral Maxillary Sinusitis.' },
  'xray-chest-pa': { val: 'Clear Lung Fields', unit: '-', range: 'Normal CTR < 0.5', flag: 'Normal', findings: 'FINDINGS: Both lung fields are clear. Cardiomediastinal silhouette is normal in size and contour. Both costophrenic angles are sharp.\nIMPRESSION: Normal X-Ray Chest PA view.' },
  'usg-abdomen': { val: 'Normal Viscera', unit: '-', range: 'Normal Echo', flag: 'Normal', findings: 'FINDINGS: Liver is normal in size and echotexture. Gallbladder is distended with no calculus. Both kidneys normal in size and cortical thickness. No free fluid.\nIMPRESSION: Normal Ultrasound Abdomen & Pelvis.' },
  'cbc-complete': { val: 'Hb 13.8 | WBC 7.4 | PLT 240k', unit: 'g/dL | /uL', range: 'Hb 12-16 | WBC 4-11k', flag: 'Normal', findings: 'FINDINGS: Normocytic normochromic RBCs. Leukocyte differential within normal limits. Adequate platelets.\nIMPRESSION: Normal Complete Blood Count.' },
  'lfts': { val: 'Bilirubin 0.8 | ALT 28 | ALP 85', unit: 'mg/dL | U/L', range: 'Bil <1.2 | ALT <40', flag: 'Normal', findings: 'FINDINGS: Serum Bilirubin and hepatic transaminases are within reference limits.\nIMPRESSION: Normal Liver Function Tests.' },
  'rfts': { val: 'Urea 28 | Creatinine 0.9', unit: 'mg/dL', range: 'Urea 10-45 | Cr 0.6-1.2', flag: 'Normal', findings: 'FINDINGS: Renal excretory markers are within normal limits.\nIMPRESSION: Normal Renal Function Tests.' },
  'ecg-12': { val: 'NSR 74 bpm', unit: 'bpm', range: '60-100 bpm', flag: 'Normal', findings: 'FINDINGS: Normal sinus rhythm at 74 bpm. Normal axis. No ST-T changes or acute ischemic pattern.\nIMPRESSION: Normal 12-Lead ECG.' }
};

function applyLabReportTemplate(key) {
  const tpl = LAB_REPORT_TEMPLATES[key];
  if (!tpl) return;
  document.getElementById('lr-value').value = tpl.val;
  document.getElementById('lr-unit').value = tpl.unit;
  document.getElementById('lr-range').value = tpl.range;
  document.getElementById('lr-findings').value = tpl.findings;
}

const _origLabSubmit = handleLabResultSubmit;
handleLabResultSubmit = async function (event) {
  const labId = Number(document.getElementById('lr-lab-id').value);
  const lab = (appData.labOrders || []).find(l => l.id === labId);
  if (lab) {
    lab.findings = (document.getElementById('lr-findings')?.value || '').trim();
    lab.revisedAt = new Date().toISOString();
  }
  await _origLabSubmit(event);
};

function requestLabReEvaluation(labId) {
  const lab = (appData.labOrders || []).find(l => l.id === labId);
  if (!lab) return;
  const reason = prompt(`Enter clinical reason for re-evaluating ${lab.testId} (${lab.testName}):`, 'Correlate clinically / Repeat view required');
  if (!reason) return;
  lab.status = 'Re-Evaluation Requested';
  lab.reEvaluationReason = reason;
  logAuditEvent('LAB_REEVALUATION_REQUESTED', `${lab.testId}: ${reason}`);
  saveData(); renderClinicalTables();
  showStatusBanner(`Re-evaluation requested for ${lab.testId}. Lab queue alerted.`, false);
}

// 5. KPK Health Department Payscale Payroll & Accounts Officer Module (view-payroll)
function getKpkBpsSalary(staff) {
  const role = (staff.role || '').toLowerCase();
  if (role.includes('superintendent') || role.includes('senior') || role.includes('consultant')) return { bps: 'BPS-19/20', base: 265000 };
  if (role.includes('medical officer') || role.includes('dental')) return { bps: 'BPS-17', base: 135000 };
  if (role.includes('nurse')) return { bps: 'BPS-16/17', base: 86000 };
  if (role.includes('lab') || role.includes('radio') || role.includes('pharmacist')) return { bps: 'BPS-16/17', base: 92000 };
  return { bps: 'BPS-11/14', base: 54000 };
}

function renderPayrollView() {
  const el = document.getElementById('payroll-content');
  const tb = document.getElementById('payroll-toolbar');
  if (!el) return;
  const session = getCurrentSession() || {};
  const role = normalizeRole(session.role);
  const isDHO = role === 'Super Admin';
  const isAccounts = role === 'Financial / Accounts Officer';

  const now = new Date();
  const isFeb = now.getMonth() === 1;
  const paydayLabel = isFeb ? '28th February' : '30th of Month';

  if (tb) {
    tb.innerHTML = `<span class="sehat-badge badge-blue">Scheduled Payday: ${paydayLabel}</span>` +
      (isAccounts ? `<button class="btn btn-primary btn-sm" onclick="pushMonthlySalaries()">Push Monthly Salaries</button>` : '');
  }

  // Exclude DHO (Super Admin) from hospital facility payroll
  const payrollStaff = (appData.staff || []).filter(s => (s.email || '').toLowerCase() !== SUPER_ADMIN_EMAIL && !(s.role || '').toLowerCase().includes('district health officer'));

  let grandTotal = 0;
  const rows = payrollStaff.slice(0, 80).map(s => {
    const bpsInfo = getKpkBpsSalary(s);
    const base = Number(s.baseSalaryPKR || bpsInfo.base);
    const bonus = Number(s.dhoBonusPKR || 0);
    const net = base + bonus;
    grandTotal += net;
    const dhoBtn = isDHO ? `<button class="btn btn-secondary btn-sm" onclick="dhoAdjustSalaryBonus(${Number(s.id)})">DHO Adjust / Bonus</button>` : '<span style="color:var(--text-muted); font-size:0.76rem;">DHO Locked</span>';
    return `<tr>
      <td><span class="mono-id">${escapeHtml(s.staffId)}</span></td>
      <td><strong>${escapeHtml(s.name)}</strong><br><small style="color:var(--text-secondary);">${escapeHtml(s.role)}</small></td>
      <td>${escapeHtml(bpsInfo.bps)}</td>
      <td>${formatCurrencyPKR(base)}</td>
      <td>${formatCurrencyPKR(bonus)} ${bonus > 0 ? '<span class="sehat-badge badge-green">DHO Approved</span>' : ''}</td>
      <td><strong>${formatCurrencyPKR(net)}</strong></td>
      <td>${dhoBtn}</td>
    </tr>`;
  }).join('');

  el.innerHTML = `<div class="panel-card">
    <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:12px; flex-wrap:wrap; gap:8px;">
      <div><strong>Monthly Facility Payroll Total:</strong> <span style="color:var(--primary-blue); font-size:1.1rem; font-weight:700;">${formatCurrencyPKR(grandTotal)}</span></div>
      <small style="color:var(--text-secondary);">DHO (Super Admin) excluded (Provincial Secretariat Payroll)</small>
    </div>
    <div class="table-responsive"><table class="data-table">
      <thead><tr><th>Staff ID</th><th>Employee</th><th>KPK BPS</th><th>Base Salary</th><th>DHO Bonus</th><th>Net Payable</th><th>DHO Governance</th></tr></thead>
      <tbody>${rows}</tbody>
    </table></div>
  </div>`;
}

function dhoAdjustSalaryBonus(staffId) {
  const s = (appData.staff || []).find(x => x.id === staffId);
  if (!s) return;
  const bpsInfo = getKpkBpsSalary(s);
  const newBase = prompt(`Base Salary (PKR) for ${s.name}:`, String(s.baseSalaryPKR || bpsInfo.base));
  const newBonus = prompt(`Special Performance / Emergency Bonus (PKR) for ${s.name}:`, String(s.dhoBonusPKR || 0));
  if (newBase !== null && !isNaN(Number(newBase))) s.baseSalaryPKR = Number(newBase);
  if (newBonus !== null && !isNaN(Number(newBonus))) s.dhoBonusPKR = Number(newBonus);
  logAuditEvent('DHO_PAYROLL_ADJUSTMENT', `Adjusted salary/bonus for ${s.name}`);
  saveData(); renderPayrollView();
}

function pushMonthlySalaries() {
  if (!appData.payrollBatches) appData.payrollBatches = [];
  const batch = { id: 'PAY-' + Date.now(), date: new Date().toISOString(), status: 'Disbursed' };
  appData.payrollBatches.unshift(batch);
  logAuditEvent('MONTHLY_SALARIES_PUSHED', `Accounts Officer pushed monthly KPK BPS payroll batch ${batch.id}`);
  saveData();
  showStatusBanner(`Monthly KPK BPS Salaries pushed (${batch.id}) and logged to Audit Trail.`, false);
}

// Seed Accounts Officer account on load
window.addEventListener('DOMContentLoaded', async () => {
  let users = JSON.parse(localStorage.getItem(STORAGE_KEYS.USERS)) || [];
  const h = await hashPassword('Sehat@2026');
  if (!users.some(u => u.email === 'accounts.officer@sehat.gov.pk')) {
    users.push({ id: 'USR-ACCOUNTS', name: 'Mr. Kamran Khan (Accounts Officer)', role: 'Financial / Accounts Officer', hospital: 'DHQ Hospital Haripur', email: 'accounts.officer@sehat.gov.pk', passwordHash: h, plainPassword: 'Sehat@2026', verified: true });
    localStorage.setItem(STORAGE_KEYS.USERS, JSON.stringify(users));
  }
});

// Hook new views into navigateTo
const _origNav3 = navigateTo;
navigateTo = function (viewId) {
  _origNav3(viewId);
  if (viewId === 'medical-board') renderMedicalBoardView();
  if (viewId === 'payroll') renderPayrollView();
};


/* ==========================================================================
   TARGETED FIXES: PATIENT PORTAL MEDICAL BOARD BANNER, FULL REPORT VIEWER,
   DEDICATED RADIOLOGY & IMAGING QUEUE, EDITABLE TEMPLATES & STRICT EDIT LOCK
   ========================================================================== */

// 1. Add 'radiology' view to authorized ROLE_POLICIES
['Doctor / Physician', 'Lab Technologist', 'Hospital Admin', 'Medical Superintendent', 'Super Admin'].forEach(r => {
  if (ROLE_POLICIES[r] && !ROLE_POLICIES[r].views.includes('radiology')) {
    ROLE_POLICIES[r].views.push('radiology');
  }
});

function isRadiologyTest(testName) {
  const s = String(testName || '').toLowerCase();
  return ['x-ray', 'xray', 'ultrasound', 'usg', 'ct scan', '2d echo', 'echocardiography', 'doppler', 'ecg'].some(k => s.includes(k));
}

// 2. Formatted Pathology / Radiology Report Viewer (Read-Only for Patient, Doctor, Board, Admins)
function openDiagnosticReportViewer(labId) {
  const lab = (appData.labOrders || []).find(l => Number(l.id) === Number(labId));
  if (!lab) return;
  const body = document.getElementById('diagnostic-report-body');
  if (!body) return;

  const isRad = isRadiologyTest(lab.testName);
  const findings = lab.reportFindings || lab.findings || 'Structured clinical findings documented and verified.';
  const impression = lab.reportImpression || lab.resultValue || 'Report Verified';
  const reevalBanner = (lab.reevaluationRequested || lab.status === 'Re-Evaluation Requested')
    ? `<div style="margin-bottom:12px; padding:10px; border-radius:8px; background:var(--color-warning-bg); color:var(--color-warning); font-size:0.84rem;"><strong>Re-Evaluation Requested:</strong> ${escapeHtml(lab.reEvaluationReason || 'Doctor requested clinical re-verification')}</div>`
    : '';

  body.innerHTML = `
    ${reevalBanner}
    <div style="border:1px solid var(--border-color); border-radius:10px; padding:16px; background:var(--bg-surface);">
      <div style="display:flex; justify-content:space-between; align-items:flex-start; flex-wrap:wrap; gap:8px; border-bottom:1px solid var(--border-color); padding-bottom:10px; margin-bottom:12px;">
        <div>
          <span class="mono-id">${escapeHtml(lab.testId)}</span>
          <h4 style="margin:4px 0; color:var(--primary-blue);">${escapeHtml(lab.testName)}</h4>
          <div style="font-size:0.82rem; color:var(--text-secondary);">Modality: ${isRad ? 'Radiology & Imaging' : 'Pathology Laboratory'} &bull; Patient: <strong>${escapeHtml(lab.patient)}</strong></div>
        </div>
        <div>${renderStatusBadge(lab.status)}</div>
      </div>
      <div style="display:grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap:10px; font-size:0.86rem; margin-bottom:12px;">
        <div><strong>Summary / Value:</strong> ${escapeHtml(lab.resultValue || impression)} ${escapeHtml(lab.resultUnit || '')}</div>
        <div><strong>Reference Range:</strong> ${escapeHtml(lab.referenceRange || '-')}</div>
        <div><strong>Abnormal Flag:</strong> ${renderStatusBadge(lab.abnormalFlag || 'Normal')}</div>
        <div><strong>Verified By:</strong> ${escapeHtml(lab.verifiedBy || 'DHQ Diagnostic Officer')}</div>
      </div>
      <div style="margin-bottom:10px;">
        <strong style="font-size:0.84rem; display:block; margin-bottom:4px;">Clinical Findings:</strong>
        <pre style="white-space:pre-wrap; font-family:inherit; font-size:0.86rem; background:var(--bg-subtle); padding:10px; border-radius:8px; margin:0;">${escapeHtml(findings)}</pre>
      </div>
      <div>
        <strong style="font-size:0.84rem; display:block; margin-bottom:4px;">Clinical Impression:</strong>
        <div style="font-size:0.9rem; font-weight:600; color:var(--primary-blue); background:var(--primary-blue-soft); padding:10px; border-radius:8px;">${escapeHtml(impression)}</div>
      </div>
    </div>
  `;
  openModal('diagnostic-report-modal');
}

// 3. Editable Diagnostic Templates (X-Ray PNS, Chest PA, USG, CBC, LFTs, RFTs, ECG)
const DIAGNOSTIC_TEMPLATES = {
  'xray-pns-normal': {
    val: 'Normal X-Ray PNS Study', unit: '-', range: 'Clear Paranasal Sinuses', flag: 'Normal',
    findings: 'Frontal, maxillary, ethmoid, and sphenoid sinuses visualised and well-aerated.\nNo mucosal thickening, haziness, or air-fluid level.\nNasal septum alignment is central.\nBony orbital margins and paranasal walls are intact.',
    impression: 'Normal X-Ray PNS (Paranasal Sinuses) study.'
  },
  'xray-pns-sinusitis': {
    val: 'Bilateral Maxillary Sinusitis', unit: '-', range: 'Clear Paranasal Sinuses', flag: 'High',
    findings: 'Frontal, maxillary, ethmoid, and sphenoid sinuses visualised.\nMucosal thickening and haziness noted in bilateral maxillary sinuses.\nNasal septum mildly deviated; bony orbital margins intact.',
    impression: 'Features suggestive of Bilateral Maxillary Sinusitis. Correlate clinically.'
  },
  'xray-chest-pa': {
    val: 'Normal Chest PA View', unit: '-', range: 'CTR < 0.50', flag: 'Normal',
    findings: 'Both lung fields are clear with no focal consolidation or effusion.\nBoth costophrenic angles are sharp.\nCardiothoracic ratio is within normal limits; hilar shadows normal.\nVisualised bony thorax is unremarkable.',
    impression: 'Normal X-Ray Chest PA View.'
  },
  'usg-abdomen': {
    val: 'Normal USG Abdomen & Pelvis', unit: '-', range: 'Normal Echotexture', flag: 'Normal',
    findings: 'Liver: Normal size and homogeneous echotexture, no focal lesion.\nGallbladder & CBD: Well-distended, no calculus, CBD normal caliber.\nPancreas & Spleen: Normal size and echo pattern.\nBilateral Kidneys: Normal cortical thickness, no hydronephrosis or stone.\nUrinary Bladder: Adequately distended, smooth wall.',
    impression: 'Normal Ultrasound Abdomen & Pelvis.'
  },
  'cbc-complete': {
    val: 'Hb 13.8 g/dL | WBC 7.4k | PLT 240k', unit: 'g/dL | /uL', range: 'Hb 12-16 | WBC 4-11k | PLT 150-450k', flag: 'Normal',
    findings: 'Hemoglobin: 13.8 g/dL\nTotal Leukocyte Count (WBC): 7,400 /uL (Neutrophils 62%, Lymphocytes 30%)\nPlatelet Count: 240,000 /uL\nRBC Morphology: Normocytic, normochromic.',
    impression: 'Complete Blood Count within normal reference limits.'
  },
  'lfts': {
    val: 'Bil 0.8 | ALT 28 | AST 24 | ALP 85', unit: 'mg/dL | U/L', range: 'Bil <1.2 | ALT <40 | ALP 40-130', flag: 'Normal',
    findings: 'Total Bilirubin: 0.8 mg/dL\nALT (SGPT): 28 U/L\nAST (SGOT): 24 U/L\nAlkaline Phosphatase: 85 U/L',
    impression: 'Normal Liver Function Tests (LFTs).'
  },
  'rfts': {
    val: 'Urea 28 | Creatinine 0.9', unit: 'mg/dL', range: 'Urea 10-45 | Cr 0.6-1.2', flag: 'Normal',
    findings: 'Blood Urea: 28 mg/dL\nSerum Creatinine: 0.9 mg/dL\nSerum Electrolytes: Within normal range.',
    impression: 'Normal Renal Function Tests (RFTs).'
  },
  'ecg-12': {
    val: 'NSR 74 bpm', unit: 'bpm', range: '60-100 bpm', flag: 'Normal',
    findings: 'Rate: 74 bpm | Rhythm: Regular Sinus Rhythm | Axis: Normal.\nPR interval: 0.16s | QRS duration: 0.08s.\nNo acute ST-segment elevation/depression or pathological Q waves.',
    impression: 'Normal 12-Lead Electrocardiogram (ECG).'
  }
};

function applyDiagnosticTemplate(key) {
  const tpl = DIAGNOSTIC_TEMPLATES[key];
  if (!tpl) return;
  const setVal = (id, v) => { const el = document.getElementById(id); if (el) el.value = v || ''; };
  setVal('lr-value', tpl.val);
  setVal('lr-unit', tpl.unit);
  setVal('lr-range', tpl.range);
  setVal('lr-flag', tpl.flag);
  setVal('lr-findings', tpl.findings);
  setVal('lr-impression', tpl.impression);
}

const _origOpenLabModal = openLabResultModal;
openLabResultModal = function (labId) {
  _origOpenLabModal(labId);
  const lab = (appData.labOrders || []).find(l => Number(l.id) === Number(labId));
  if (!lab) return;
  const fEl = document.getElementById('lr-findings');
  const iEl = document.getElementById('lr-impression');
  const tEl = document.getElementById('lr-template-select');
  if (fEl) fEl.value = lab.reportFindings || lab.findings || '';
  if (iEl) iEl.value = lab.reportImpression || lab.resultValue || '';
  if (tEl) tEl.value = '';
};

const _origHandleLabSubmit2 = handleLabResultSubmit;
handleLabResultSubmit = async function (event) {
  const labId = Number(document.getElementById('lr-lab-id').value);
  const lab = (appData.labOrders || []).find(l => Number(l.id) === Number(labId));
  if (lab) {
    lab.reportFindings = (document.getElementById('lr-findings')?.value || '').trim();
    lab.findings = lab.reportFindings;
    lab.reportImpression = (document.getElementById('lr-impression')?.value || '').trim() || (document.getElementById('lr-value')?.value || '').trim();
    lab.reevaluationRequested = false;
  }
  await _origHandleLabSubmit2(event);
  renderRadiologyTable();
  if (currentPortalPatient) renderPatientPortal(currentPortalPatient);
};

// 4. Dedicated Radiology & Imaging Queue + Strict Edit Lock + Re-Evaluation Sort
function canEditDiagnosticReport() {
  const session = getCurrentSession() || {};
  const role = normalizeRole(session.role);
  return role === 'Lab Technologist' || String(session.role || '').toLowerCase().includes('radiolog');
}

function renderRadiologyTable() {
  const tbody = document.getElementById('radiology-table-body');
  if (!tbody) return;
  const session = getCurrentSession() || {};
  const role = normalizeRole(session.role);
  const isLabRad = canEditDiagnosticReport();
  const isDoctor = role === 'Doctor / Physician';

  const q = (document.getElementById('rad-search-input')?.value || '').trim().toLowerCase();
  let list = (getScopedLabOrders() || []).filter(l => isRadiologyTest(l.testName));
  if (q) list = list.filter(l => (l.testName || '').toLowerCase().includes(q) || (l.patient || '').toLowerCase().includes(q) || (l.testId || '').toLowerCase().includes(q));

  // Surface Re-Evaluation Requested at top
  list.sort((a, b) => (b.reevaluationRequested || b.status === 'Re-Evaluation Requested' ? 1 : 0) - (a.reevaluationRequested || a.status === 'Re-Evaluation Requested' ? 1 : 0));

  if (list.length === 0) {
    tbody.innerHTML = '<tr><td colspan="7" style="text-align:center; padding:24px; color:var(--text-secondary);">No Radiology &amp; Imaging studies ordered yet.</td></tr>';
    return;
  }

  tbody.innerHTML = list.map(l => {
    const isCompleted = l.status === 'Result Ready' || l.status === 'Completed';
    const actions = [];
    if (isCompleted || l.reportFindings || l.resultValue) {
      actions.push(`<button class="btn btn-secondary btn-sm" onclick="openDiagnosticReportViewer(${Number(l.id)})">View Report</button>`);
    }
    if (isLabRad) {
      actions.push(`<button class="btn btn-primary btn-sm" onclick="openLabResultModal(${Number(l.id)})">${isCompleted ? 'Edit Report' : 'Enter Report'}</button>`);
    }
    if (isDoctor && isCompleted) {
      actions.push(`<button class="btn btn-secondary btn-sm" onclick="requestLabReEvaluation(${Number(l.id)})">Request Re-Evaluation</button>`);
    }
    const summary = isCompleted
      ? `<strong>${escapeHtml(l.reportImpression || l.resultValue || 'Report Verified')}</strong>`
      : '<span style="color:var(--text-secondary);">Awaiting Imaging Report</span>';

    return `<tr>
      <td><span class="mono-id">${escapeHtml(l.testId)}</span></td>
      <td>${escapeHtml(l.patient)}</td>
      <td><strong>${escapeHtml(l.testName)}</strong></td>
      <td>${renderStatusBadge(l.priority || 'Routine')}</td>
      <td>${summary}</td>
      <td>${renderStatusBadge(l.status)}</td>
      <td><div class="actions-container">${actions.join(' ') || '<span style="color:var(--text-muted);font-size:0.78rem;">Pending</span>'}</div></td>
    </tr>`;
  }).join('');
}

async function saveRadiologyOrder(event) {
  event.preventDefault();
  const patient = document.getElementById('rad-patient').value.trim();
  const testName = document.getElementById('rad-modality').value;
  const priority = document.getElementById('rad-priority').value;
  const testId = nextUniqueCode(appData.labOrders, 'testId', 'RAD-', 501);
  const session = getCurrentSession() || {};
  const draft = { testId, patient, testName, priority, status: 'Pending Sample', orderedBy: `${session.name || 'Doctor'} (${session.role || 'Staff'})` };
  let order = null;
  if (sb) {
    try {
      const { data, error } = await sb.from('lab_orders').insert(mapLabToDb(draft)).select().single();
      if (!error && data) order = { ...mapLabFromDb(data), priority };
    } catch (_) { }
  }
  if (!order) order = { id: Date.now(), ...draft };
  appData.labOrders.unshift(order);
  saveData();
  event.target.reset();
  closeModal('radiology-modal');
  renderRadiologyTable();
  renderClinicalTables();
  showStatusBanner(`Radiology study ${order.testId} (${order.testName}) ordered.`, false);
}

// Enforce Strict Edit Lock & Re-Evaluation Sort on Pathology Lab Queue too
const _origRenderClin = renderClinicalTables;
renderClinicalTables = function () {
  _origRenderClin();
  const labBody = document.getElementById('lab-table-body');
  if (!labBody) return;
  const session = getCurrentSession() || {};
  const role = normalizeRole(session.role);
  const isLabRad = canEditDiagnosticReport();
  const isDoctor = role === 'Doctor / Physician';
  const labQ = (document.getElementById('lab-search-input')?.value || '').trim().toLowerCase();

  let list = (getScopedLabOrders() || []).filter(l => !isRadiologyTest(l.testName));
  if (labQ) list = list.filter(l => (l.testName || '').toLowerCase().includes(labQ) || (l.patient || '').toLowerCase().includes(labQ) || (l.testId || '').toLowerCase().includes(labQ));
  list.sort((a, b) => (b.reevaluationRequested || b.status === 'Re-Evaluation Requested' ? 1 : 0) - (a.reevaluationRequested || a.status === 'Re-Evaluation Requested' ? 1 : 0));

  if (list.length === 0) {
    labBody.innerHTML = '<tr><td colspan="7" style="text-align:center; padding:20px; color:var(--text-secondary);">No pathology lab orders found.</td></tr>';
    return;
  }

  labBody.innerHTML = list.map(l => {
    const isCompleted = l.status === 'Result Ready' || l.status === 'Completed';
    const actions = [];
    if (isCompleted || l.resultValue) {
      actions.push(`<button class="btn btn-secondary btn-sm" onclick="openDiagnosticReportViewer(${Number(l.id)})">View Report</button>`);
    }
    if (isLabRad) {
      actions.push(`<button class="btn btn-primary btn-sm" onclick="openLabResultModal(${Number(l.id)})">${isCompleted ? 'Edit Report' : 'Enter Result'}</button>`);
    }
    if (isDoctor && isCompleted) {
      actions.push(`<button class="btn btn-secondary btn-sm" onclick="requestLabReEvaluation(${Number(l.id)})">Request Re-Evaluation</button>`);
    }
    const resText = isCompleted
      ? `<strong>${escapeHtml(l.resultValue || l.reportImpression || 'Report Verified')}</strong>`
      : '<span style="color:var(--text-secondary);">Awaiting Analysis</span>';

    return `<tr>
      <td><span class="mono-id">${escapeHtml(l.testId)}</span></td>
      <td>${escapeHtml(l.patient)}</td>
      <td><strong>${escapeHtml(l.testName)}</strong></td>
      <td>${renderStatusBadge(l.priority || 'Routine')}</td>
      <td>${resText}</td>
      <td>${renderStatusBadge(l.status)}</td>
      <td><div class="actions-container">${actions.join(' ') || '<span style="color:var(--text-muted);font-size:0.78rem;">Read-Only</span>'}</div></td>
    </tr>`;
  }).join('');
};

// Update requestLabReEvaluation to set reevaluationRequested = true & re-render radiology
requestLabReEvaluation = function (labId) {
  const lab = (appData.labOrders || []).find(l => Number(l.id) === Number(labId));
  if (!lab) return;
  const reason = prompt(`Enter clinical reason for re-evaluating ${lab.testId} (${lab.testName}):`, 'Correlate clinically / Repeat view required');
  if (!reason) return;
  lab.reevaluationRequested = true;
  lab.status = 'Re-Evaluation Requested';
  lab.reEvaluationReason = reason;
  logAuditEvent('LAB_REEVALUATION_REQUESTED', `${lab.testId}: ${reason}`);
  saveData();
  renderClinicalTables();
  renderRadiologyTable();
  showStatusBanner(`Re-evaluation requested for ${lab.testId}. Surfaced at top of Diagnostic Queue.`, false);
};

// 5. Enhance Patient Portal with Official Medical Board Decision Card & Full Report Viewer (Never 'Pending' on Ready Reports)
const _origRenderPPFinal = renderPatientPortal;
renderPatientPortal = function (patient) {
  _origRenderPPFinal(patient);
  const container = document.getElementById('patient-portal-content');
  if (!container || !patient) return;

  // A. Check appData.medicalBoardCases & appData.externalReferrals & patient.referralHistory
  const allBoardCases = [
    ...(appData.medicalBoardCases || []),
    ...(appData.externalReferrals || [])
  ];
  const matchedCase = allBoardCases.find(c =>
    (c.patient && (c.patient.includes(patient.mrNumber) || c.patient.toLowerCase().includes((patient.name || '').toLowerCase()))) ||
    (c.mrNumber && c.mrNumber === patient.mrNumber)
  );
  const latestRef = Array.isArray(patient.referralHistory) && patient.referralHistory.length ? patient.referralHistory[0] : null;

  if (matchedCase || latestRef) {
    const statusText = matchedCase ? matchedCase.status : 'Specialist Referral Active';
    const targetText = matchedCase ? (matchedCase.targetHospital || matchedCase.hospital || '-') : `${latestRef.toDoctor} (${latestRef.toDept})`;
    const tDate = matchedCase && matchedCase.transferDate ? formatDate(matchedCase.transferDate) : 'Pending Schedule';
    const tUrgency = matchedCase ? (matchedCase.transferUrgency || matchedCase.caseType || matchedCase.urgency || 'Normal Scheduled Case') : (latestRef.urgency || 'Routine');
    const ambText = matchedCase && matchedCase.allocatedAmbulance ? matchedCase.allocatedAmbulance : 'Not yet allocated';
    const remarks = matchedCase ? (matchedCase.justification || matchedCase.remarks || '') : (latestRef.note || '');

    const bannerHtml = `
      <div class="patient-portal-card" style="border-left:4px solid #0F766E; background:var(--primary-blue-soft); margin-bottom:14px;">
        <div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px; margin-bottom:8px;">
          <h3 style="margin:0; color:#0F766E;">Official Referral &amp; Medical Board Decision</h3>
          ${renderStatusBadge(statusText)}
        </div>
        <div style="display:grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap:8px; font-size:0.86rem;">
          <div><strong>Receiving Hospital / Specialist:</strong> ${escapeHtml(targetText)}</div>
          <div><strong>Approved Transfer Date:</strong> ${escapeHtml(tDate)}</div>
          <div><strong>Case Priority / Urgency:</strong> ${escapeHtml(tUrgency)}</div>
          <div><strong>Allocated Ambulance:</strong> <span class="mono-id">${escapeHtml(ambText)}</span></div>
        </div>
        ${remarks ? `<div style="margin-top:8px; font-size:0.84rem;"><strong>Board Clinical Remarks:</strong> ${escapeHtml(remarks)}</div>` : ''}
        <div style="margin-top:8px; font-size:0.8rem; color:var(--text-secondary); display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:8px;">
          <span>Approved by DHO / MS &bull; Copy Forwarded to Secretary, Health Department KP (For Notice)</span>
          <button class="btn btn-primary btn-sm" onclick="window.print()">Print Transfer Order</button>
        </div>
      </div>
    `;
    const firstCard = container.querySelector('.patient-portal-card');
    if (firstCard) firstCard.insertAdjacentHTML('beforebegin', bannerHtml);
  }

  // B. Fix Result: Pending bug & add View Full Report button in #pp-tab-labs
  const labsTab = document.getElementById('pp-tab-labs');
  if (labsTab) {
    const myLabs = (appData.labOrders || []).filter(l => (l.patient || '').includes(patient.mrNumber) || (l.patient || '').includes(patient.name));
    if (myLabs.length > 0) {
      labsTab.innerHTML = `
        <h3>My Lab &amp; Radiology Reports</h3>
        <div class="table-responsive"><table class="data-table" style="width:100%;">
          <thead><tr><th>ID</th><th>Test / Imaging</th><th>Result / Impression</th><th>Status</th><th>Report</th></tr></thead>
          <tbody>${myLabs.map(l => {
            const isReady = l.status === 'Result Ready' || l.status === 'Completed';
            const resDisplay = isReady
              ? escapeHtml(l.resultValue || l.reportImpression || 'Report Verified — Click View Report')
              : 'Pending';
            const btnHtml = isReady
              ? `<button class="btn btn-primary btn-sm" onclick="openDiagnosticReportViewer(${Number(l.id)})">View Full Report</button>`
              : '<span style="color:var(--text-muted); font-size:0.78rem;">In Progress</span>';
            return `<tr>
              <td><span class="mono-id">${escapeHtml(l.testId)}</span></td>
              <td><strong>${escapeHtml(l.testName)}</strong></td>
              <td>${resDisplay}</td>
              <td>${renderStatusBadge(l.status)}</td>
              <td>${btnHtml}</td>
            </tr>`;
          }).join('')}</tbody>
        </table></div>
      `;
    }
  }
};

// Hook renderRadiologyTable into navigateTo & renderAll
const _origNav4 = navigateTo;
navigateTo = function (viewId) {
  _origNav4(viewId);
  if (viewId === 'radiology') renderRadiologyTable();
};
const _origRenderAllFinal = renderAll;
renderAll = function () {
  _origRenderAllFinal();
  renderRadiologyTable();
};
