/* ==========================================================================
   SEHAT ERP — Core Application Logic
   Supports Java REST API + XAMPP MySQL (http://localhost:8081/api)
   with automatic fallback to browser localStorage when offline / on Vercel.
   ========================================================================== */

const API_BASE = 'http://localhost:8081/api';

const STORAGE_KEYS = {
  USERS: 'sehat_erp_users_v1',
  SESSION: 'sehat_erp_session_v1',
  DATA: 'sehat_erp_data_v1',
  EMAIL_CFG: 'sehat_erp_emailjs_v1',
  THEME: 'sehat_erp_theme_v1'
};

const COLLECTION_ENDPOINTS = {
  patients: 'patients',
  staff: 'staff_directory',
  labOrders: 'lab_orders',
  prescriptions: 'prescriptions',
  inventory: 'inventory',
  announcements: 'announcements'
};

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
let isBackendOnline = false;

// SHA-256 Password Hashing using Web Crypto API (with safe fallback if not in secure context)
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

/* ================= JAVA REST API CLIENT & OFFLINE FALLBACK ================= */
async function apiRequest(endpoint, options = {}, timeoutMs = 4000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(`${API_BASE}${endpoint}`, {
      ...options,
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        ...(options.headers || {})
      }
    });
    clearTimeout(timer);

    const text = await response.text();
    const data = text ? JSON.parse(text) : {};

    if (!response.ok) {
      const apiErr = new Error(data.error || `API request failed (${response.status})`);
      apiErr.isApiError = true;
      apiErr.status = response.status;
      throw apiErr;
    }

    isBackendOnline = true;
    return data;
  } catch (err) {
    clearTimeout(timer);
    if (err && err.isApiError) {
      throw err;
    }
    isBackendOnline = false;
    const netErr = new Error('Java backend unreachable — using offline localStorage mode.');
    netErr.isNetworkError = true;
    throw netErr;
  }
}

async function checkBackendHealth() {
  try {
    const health = await apiRequest('/health', { method: 'GET' }, 1500);
    isBackendOnline = health && health.status === 'ok';
    return isBackendOnline;
  } catch (err) {
    isBackendOnline = false;
    return false;
  }
}

async function syncFromBackend() {
  const online = await checkBackendHealth();
  if (!online) return false;

  try {
    const [patients, staff, labOrders, prescriptions, inventory, announcements] = await Promise.all([
      apiRequest('/patients', { method: 'GET' }),
      apiRequest('/staff_directory', { method: 'GET' }),
      apiRequest('/lab_orders', { method: 'GET' }),
      apiRequest('/prescriptions', { method: 'GET' }),
      apiRequest('/inventory', { method: 'GET' }),
      apiRequest('/announcements', { method: 'GET' })
    ]);

    appData = {
      patients: Array.isArray(patients) ? patients : [],
      staff: Array.isArray(staff) ? staff : [],
      labOrders: Array.isArray(labOrders) ? labOrders : [],
      prescriptions: Array.isArray(prescriptions) ? prescriptions : [],
      inventory: Array.isArray(inventory) ? inventory : [],
      announcements: Array.isArray(announcements) ? announcements : []
    };
    saveData();
    return true;
  } catch (err) {
    return false;
  }
}

/* ================= AUTHENTICATION & OTP ACCOUNT VERIFICATION ================= */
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
  const role = document.getElementById('reg-role').value;
  const hospital = document.getElementById('reg-hospital').value.trim();
  const email = document.getElementById('reg-email').value.trim().toLowerCase();
  const password = document.getElementById('reg-password').value;
  const errBox = document.getElementById('register-error');
  errBox.classList.add('hidden');

  let otpCode = null;
  let usedBackend = false;

  try {
    const res = await apiRequest('/register', {
      method: 'POST',
      body: JSON.stringify({ name, role, hospital, email, password })
    });
    otpCode = res.otpCode;
    pendingVerificationUser = {
      ...(res.user || {}),
      name,
      role,
      hospital,
      email,
      otpCode,
      verified: false,
      viaBackend: true
    };
    usedBackend = true;
  } catch (err) {
    if (err.isApiError) {
      errBox.textContent = err.message;
      errBox.classList.remove('hidden');
      return;
    }
  }

  if (!usedBackend) {
    const users = JSON.parse(localStorage.getItem(STORAGE_KEYS.USERS)) || [];
    if (users.some(u => u.email === email && u.verified)) {
      errBox.textContent = 'An active verified account already exists for this email. Please Sign In.';
      errBox.classList.remove('hidden');
      return;
    }

    otpCode = Math.floor(100000 + Math.random() * 900000).toString();
    const passwordHash = await hashPassword(password);

    pendingVerificationUser = {
      id: 'USR-' + Date.now(),
      name,
      role,
      hospital,
      email,
      passwordHash,
      otpCode,
      verified: false,
      viaBackend: false
    };
  }

  // Attempt EmailJS delivery if configured in Settings; otherwise provide instant demo OTP
  const emailCfg = JSON.parse(localStorage.getItem(STORAGE_KEYS.EMAIL_CFG));
  const demoOtpBox = document.getElementById('demo-otp-box');
  document.getElementById('verify-instruction').textContent = `We generated a 6-digit verification code for ${email}.`;

  if (emailCfg && emailCfg.publicKey && emailCfg.serviceId && emailCfg.templateId && window.emailjs) {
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
      demoOtpBox.textContent = `EmailJS fallback — Your Verification Code: ${otpCode}`;
    }
  } else {
    demoOtpBox.textContent = `Demo Verification Code: ${otpCode}`;
  }

  document.getElementById('register-form').classList.add('hidden');
  document.getElementById('verify-form').classList.remove('hidden');
}

async function handleVerifyOTP(event) {
  event.preventDefault();
  const entered = document.getElementById('otp-input').value.trim();
  const errBox = document.getElementById('verify-error');
  errBox.classList.add('hidden');

  if (!pendingVerificationUser) {
    errBox.textContent = 'No pending registration found. Please register again.';
    errBox.classList.remove('hidden');
    return;
  }

  if (pendingVerificationUser.viaBackend) {
    try {
      const res = await apiRequest('/verify-otp', {
        method: 'POST',
        body: JSON.stringify({ email: pendingVerificationUser.email, otp: entered })
      });
      const verifiedUser = res.user || { ...pendingVerificationUser, verified: true };
      delete verifiedUser.otpCode;
      delete verifiedUser.viaBackend;
      localStorage.setItem(STORAGE_KEYS.SESSION, JSON.stringify(verifiedUser));
      pendingVerificationUser = null;
      await initAuthenticatedApp();
      showStatusBanner('Account verified in MySQL and activated successfully!', false);
      return;
    } catch (err) {
      if (err.isApiError) {
        errBox.textContent = err.message;
        errBox.classList.remove('hidden');
        return;
      }
      // Fall through to local verification if backend went offline mid-flow
    }
  }

  if (entered !== pendingVerificationUser.otpCode) {
    errBox.textContent = 'Invalid 6-digit code. Please check the code and try again.';
    errBox.classList.remove('hidden');
    return;
  }

  pendingVerificationUser.verified = true;
  delete pendingVerificationUser.otpCode;
  delete pendingVerificationUser.viaBackend;

  let users = JSON.parse(localStorage.getItem(STORAGE_KEYS.USERS)) || [];
  users = users.filter(u => u.email !== pendingVerificationUser.email);
  users.push(pendingVerificationUser);
  localStorage.setItem(STORAGE_KEYS.USERS, JSON.stringify(users));
  localStorage.setItem(STORAGE_KEYS.SESSION, JSON.stringify(pendingVerificationUser));

  pendingVerificationUser = null;
  await initAuthenticatedApp();
  showStatusBanner('Account verified and activated successfully!', false);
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

  try {
    const res = await apiRequest('/login', {
      method: 'POST',
      body: JSON.stringify({ email, password })
    });
    const matched = res.user;
    localStorage.setItem(STORAGE_KEYS.SESSION, JSON.stringify(matched));
    await initAuthenticatedApp();
    showStatusBanner(`Signed in as ${matched.name} (${matched.role})`, false);
    return;
  } catch (err) {
    if (err.isApiError) {
      errBox.textContent = err.message;
      errBox.classList.remove('hidden');
      return;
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

  localStorage.setItem(STORAGE_KEYS.SESSION, JSON.stringify(matched));
  await initAuthenticatedApp();
  showStatusBanner(`Signed in as ${matched.name} (${matched.role})`, false);
}

function handleLogout() {
  localStorage.removeItem(STORAGE_KEYS.SESSION);
  document.getElementById('app-shell').classList.add('hidden');
  document.getElementById('status-bar').classList.add('hidden');
  document.getElementById('auth-screen').classList.remove('hidden');
}

/* ================= ROLE-BASED ACCESS CONTROL (NORMAN'S CONSTRAINTS) ================= */
function applyRoleConstraints(user) {
  const role = user.role;
  const btnPatient = document.getElementById('btn-open-patient-modal');
  const btnStaff = document.getElementById('btn-open-staff-modal');
  const btnLab = document.getElementById('btn-open-lab-modal');
  const btnRx = document.getElementById('btn-open-rx-modal');
  const btnInv = document.getElementById('btn-open-inv-modal');

  // Reset all buttons first
  [btnPatient, btnStaff, btnLab, btnRx, btnInv].forEach(b => { if (b) b.disabled = false; });

  // Apply Norman's Constraint principle: disable actions outside the user's clinical role
  if (role === 'Receptionist') {
    btnStaff.disabled = true;
    btnLab.disabled = true;
    btnRx.disabled = true;
    btnInv.disabled = true;
  } else if (role === 'OPD Doctor') {
    btnStaff.disabled = true;
    btnInv.disabled = true;
  } else if (role === 'Lab Technician') {
    btnPatient.disabled = true;
    btnStaff.disabled = true;
    btnRx.disabled = true;
    btnInv.disabled = true;
  } else if (role === 'Pharmacist') {
    btnPatient.disabled = true;
    btnStaff.disabled = true;
    btnLab.disabled = true;
  }
}

/* ================= APP INITIALIZATION & NAVIGATION ================= */
async function initAuthenticatedApp() {
  const session = JSON.parse(localStorage.getItem(STORAGE_KEYS.SESSION));
  if (!session) return;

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

  const emailCfg = JSON.parse(localStorage.getItem(STORAGE_KEYS.EMAIL_CFG));
  if (emailCfg) {
    document.getElementById('ejs-public-key').value = emailCfg.publicKey || '';
    document.getElementById('ejs-service-id').value = emailCfg.serviceId || '';
    document.getElementById('ejs-template-id').value = emailCfg.templateId || '';
  }

  applyRoleConstraints(session);

  const synced = await syncFromBackend();
  renderAll();
  showStatusBanner(
    synced
      ? 'Connected to XAMPP MySQL via Java API (localhost:8081).'
      : 'Offline mode active — data saved locally in browser storage.',
    false
  );
}

function navigateTo(viewId) {
  document.querySelectorAll('.view-section').forEach(sec => sec.classList.add('hidden'));
  document.getElementById(`view-${viewId}`).classList.remove('hidden');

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
  refreshDashboard();
}

/* ================= MODALS & STATUS FEEDBACK (NIELSEN HEURISTIC 1 & 3) ================= */
function openModal(id) {
  document.getElementById(id).classList.remove('hidden');
}

function closeModal(id) {
  document.getElementById(id).classList.add('hidden');
}

function openHCIModal() {
  openModal('hci-modal');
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
  const modeLabel = isBackendOnline ? 'MySQL Sync' : 'Local Mode';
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

  if (lastDeletedRecord) {
    const { collection, endpoint, item } = lastDeletedRecord;
    try {
      const restored = await apiRequest(`/${endpoint}`, {
        method: 'POST',
        body: JSON.stringify(item)
      });
      appData[collection].unshift(restored);
      lastDeletedRecord = null;
      lastDeletedSnapshot = null;
      saveData();
      renderAll();
      showStatusBanner('Previous record restored to MySQL via Undo.', false);
      return;
    } catch (err) {
      if (err.isApiError) {
        showStatusBanner(`Undo failed: ${err.message}`, false);
        return;
      }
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

/* ================= CRUD OPERATIONS (MYSQL API + LOCAL FALLBACK) ================= */
async function savePatient(event) {
  event.preventDefault();
  const form = event.target;
  const payload = {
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
  try {
    newPatient = await apiRequest('/patients', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
  } catch (err) {
    if (err.isApiError) {
      showStatusBanner(`Error saving patient: ${err.message}`, false);
      return;
    }
    newPatient = {
      id: Date.now(),
      mrNumber: 'MR-' + String(appData.patients.length + 1001),
      ...payload
    };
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
  const p = appData.patients.find(item => item.id === id);
  if (!p) return;
  const nextStatus = p.status === 'Active' ? 'Discharged' : 'Active';

  try {
    const updated = await apiRequest(`/patients/${id}`, {
      method: 'PUT',
      body: JSON.stringify({ status: nextStatus })
    });
    Object.assign(p, updated);
  } catch (err) {
    if (err.isApiError) {
      showStatusBanner(`Error updating patient: ${err.message}`, false);
      return;
    }
    p.status = nextStatus;
  }

  saveData();
  renderAll();
  showStatusBanner(`Updated ${p.mrNumber} status to ${p.status}.`, false);
}

async function deleteRecord(collection, id, label) {
  const snapshotBefore = JSON.stringify(appData);
  const removedItem = appData[collection].find(item => item.id === id);
  const endpoint = COLLECTION_ENDPOINTS[collection];

  if (endpoint) {
    try {
      await apiRequest(`/${endpoint}/${id}`, { method: 'DELETE' });
    } catch (err) {
      if (err.isApiError && err.status !== 404) {
        showStatusBanner(`Error removing ${label}: ${err.message}`, false);
        return;
      }
    }
  }

  lastDeletedSnapshot = snapshotBefore;
  lastDeletedRecord = removedItem && endpoint ? { collection, endpoint, item: removedItem } : null;
  appData[collection] = appData[collection].filter(item => item.id !== id);
  saveData();
  renderAll();
  showStatusBanner(`Removed ${label}. Click Undo to restore.`, true);
}

async function saveStaff(event) {
  event.preventDefault();
  const form = event.target;
  const payload = {
    name: document.getElementById('s-name').value.trim(),
    role: document.getElementById('s-role').value,
    specialization: document.getElementById('s-spec').value,
    hospital: document.getElementById('s-hospital').value.trim(),
    phone: document.getElementById('s-phone').value.trim(),
    onDuty: true
  };

  let staffMember = null;
  try {
    staffMember = await apiRequest('/staff_directory', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
  } catch (err) {
    if (err.isApiError) {
      showStatusBanner(`Error adding staff: ${err.message}`, false);
      return;
    }
    staffMember = {
      id: Date.now(),
      staffId: 'STF-' + String(appData.staff.length + 101),
      ...payload
    };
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
  const form = event.target;
  const payload = {
    patient: document.getElementById('l-patient').value.trim(),
    testName: document.getElementById('l-test').value.trim(),
    status: 'Pending Sample'
  };

  let order = null;
  try {
    order = await apiRequest('/lab_orders', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
  } catch (err) {
    if (err.isApiError) {
      showStatusBanner(`Error creating lab order: ${err.message}`, false);
      return;
    }
    order = {
      id: Date.now(),
      testId: 'LAB-' + String(appData.labOrders.length + 501),
      ...payload
    };
  }

  appData.labOrders.unshift(order);
  saveData();
  form.reset();
  closeModal('lab-modal');
  renderAll();
  showStatusBanner(`Lab order ${order.testId} created.`, false);
}

async function advanceLabStatus(id) {
  const item = appData.labOrders.find(x => x.id === id);
  if (!item) return;
  const nextStatus = item.status === 'Pending Sample' ? 'Result Ready' : 'Pending Sample';

  try {
    const updated = await apiRequest(`/lab_orders/${id}`, {
      method: 'PUT',
      body: JSON.stringify({ status: nextStatus })
    });
    Object.assign(item, updated);
  } catch (err) {
    if (err.isApiError) {
      showStatusBanner(`Error updating lab order: ${err.message}`, false);
      return;
    }
    item.status = nextStatus;
  }

  saveData();
  renderAll();
  showStatusBanner(`Lab test ${item.testId} marked as ${item.status}.`, false);
}

async function savePrescription(event) {
  event.preventDefault();
  const form = event.target;
  const payload = {
    patient: document.getElementById('rx-patient').value.trim(),
    medication: document.getElementById('rx-med').value.trim(),
    status: 'Queued'
  };

  let rx = null;
  try {
    rx = await apiRequest('/prescriptions', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
  } catch (err) {
    if (err.isApiError) {
      showStatusBanner(`Error issuing prescription: ${err.message}`, false);
      return;
    }
    rx = {
      id: Date.now(),
      rxId: 'RX-' + String(appData.prescriptions.length + 301),
      ...payload
    };
  }

  appData.prescriptions.unshift(rx);
  saveData();
  form.reset();
  closeModal('rx-modal');
  renderAll();
  showStatusBanner(`Prescription ${rx.rxId} queued for pharmacy.`, false);
}

async function dispensePrescription(id) {
  const item = appData.prescriptions.find(x => x.id === id);
  if (!item) return;
  const nextStatus = item.status === 'Queued' ? 'Dispensed' : 'Queued';

  try {
    const updated = await apiRequest(`/prescriptions/${id}`, {
      method: 'PUT',
      body: JSON.stringify({ status: nextStatus })
    });
    Object.assign(item, updated);
  } catch (err) {
    if (err.isApiError) {
      showStatusBanner(`Error updating prescription: ${err.message}`, false);
      return;
    }
    item.status = nextStatus;
  }

  saveData();
  renderAll();
  showStatusBanner(`Prescription ${item.rxId} updated to ${item.status}.`, false);
}

async function saveInventory(event) {
  event.preventDefault();
  const form = event.target;
  const payload = {
    name: document.getElementById('i-name').value.trim(),
    category: document.getElementById('i-cat').value,
    qty: Number(document.getElementById('i-qty').value),
    reorderLevel: Number(document.getElementById('i-reorder').value)
  };

  let item = null;
  try {
    item = await apiRequest('/inventory', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
  } catch (err) {
    if (err.isApiError) {
      showStatusBanner(`Error adding inventory: ${err.message}`, false);
      return;
    }
    item = {
      id: Date.now(),
      code: 'INV-' + String(appData.inventory.length + 201),
      ...payload
    };
  }

  appData.inventory.unshift(item);
  saveData();
  form.reset();
  closeModal('inv-modal');
  renderAll();
  showStatusBanner(`Added ${item.name} to inventory.`, false);
}

async function adjustStock(id, delta) {
  const item = appData.inventory.find(x => x.id === id);
  if (!item) return;
  const nextQty = Math.max(0, item.qty + delta);

  try {
    const updated = await apiRequest(`/inventory/${id}`, {
      method: 'PUT',
      body: JSON.stringify({ qty: nextQty })
    });
    Object.assign(item, updated);
  } catch (err) {
    if (err.isApiError) {
      showStatusBanner(`Error updating stock: ${err.message}`, false);
      return;
    }
    item.qty = nextQty;
  }

  saveData();
  renderAll();
  showStatusBanner(`Updated ${item.name} stock to ${item.qty}.`, false);
}

async function saveAnnouncement(event) {
  event.preventDefault();
  const form = event.target;
  const session = JSON.parse(localStorage.getItem(STORAGE_KEYS.SESSION));
  const payload = {
    title: document.getElementById('a-title').value.trim(),
    body: document.getElementById('a-body').value.trim(),
    author: session ? `${session.name} (${session.role})` : 'Hospital Admin'
  };

  let notice = null;
  try {
    notice = await apiRequest('/announcements', {
      method: 'POST',
      body: JSON.stringify(payload)
    });
  } catch (err) {
    if (err.isApiError) {
      showStatusBanner(`Error posting announcement: ${err.message}`, false);
      return;
    }
    notice = {
      id: Date.now(),
      ...payload,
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
  // Populate Hospital & Doctor filter dropdowns from user-entered records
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

  // Update 4 KPI Cards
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

  // Render Upcoming OPD Appointments list on Dashboard
  const apptList = document.getElementById('dashboard-appointments-list');
  if (filteredPatients.length === 0) {
    apptList.innerHTML = `
      <div class="empty-state">
        <p>No appointments scheduled yet.</p>
        <span>Go to <strong>Patients &amp; OPD</strong> to register your first patient.</span>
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

  // Render Specialization Horizontal Breakdown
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

  // Age Group Donut Chart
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

  // Visit Type Smooth Line Chart grouped by Date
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
  if (appData.patients.length === 0) {
    tbody.innerHTML = '<tr><td colspan="9" style="text-align:center; padding:24px; color:var(--text-secondary);">No patient records yet. Click <strong>+ Register New Patient</strong> to add records.</td></tr>';
    return;
  }
  tbody.innerHTML = appData.patients.map(p => `
    <tr>
      <td><strong>${p.mrNumber}</strong></td>
      <td>${p.name}</td>
      <td>${p.age}y / ${p.gender}</td>
      <td>${p.visitType}</td>
      <td>${p.department}</td>
      <td>${p.doctor}</td>
      <td>${p.stayDays}</td>
      <td><span class="status-pill ${p.status === 'Active' ? 'status-info' : 'status-ok'}">${p.status}</span></td>
      <td>
        <button class="btn btn-secondary btn-sm" onclick="togglePatientStatus(${p.id})">Toggle Status</button>
        <button class="btn-danger-outline" onclick="deleteRecord('patients', ${p.id}, '${p.mrNumber}')">Delete</button>
      </td>
    </tr>
  `).join('');
}

function renderStaffTable() {
  const tbody = document.getElementById('staff-table-body');
  if (appData.staff.length === 0) {
    tbody.innerHTML = '<tr><td colspan="8" style="text-align:center; padding:24px; color:var(--text-secondary);">No staff members added yet. Click <strong>+ Add Staff Member</strong> to build your directory.</td></tr>';
    return;
  }
  tbody.innerHTML = appData.staff.map(s => `
    <tr>
      <td><strong>${s.staffId}</strong></td>
      <td>${s.name}</td>
      <td>${s.role}</td>
      <td>${s.specialization}</td>
      <td>${s.hospital}</td>
      <td>${s.phone}</td>
      <td><span class="status-pill ${s.onDuty === false ? 'status-warn' : 'status-ok'}">${s.onDuty === false ? 'Off Duty' : 'On Duty'}</span></td>
      <td>
        <button class="btn-danger-outline" onclick="deleteRecord('staff', ${s.id}, '${s.name}')">Remove</button>
      </td>
    </tr>
  `).join('');
}

function renderClinicalTables() {
  const labBody = document.getElementById('lab-table-body');
  if (appData.labOrders.length === 0) {
    labBody.innerHTML = '<tr><td colspan="5" style="text-align:center; padding:20px; color:var(--text-secondary);">No lab tests ordered yet.</td></tr>';
  } else {
    labBody.innerHTML = appData.labOrders.map(l => `
      <tr>
        <td><strong>${l.testId}</strong></td>
        <td>${l.patient}</td>
        <td>${l.testName}</td>
        <td><span class="status-pill ${l.status === 'Result Ready' ? 'status-ok' : 'status-warn'}">${l.status}</span></td>
        <td>
          <button class="btn btn-secondary btn-sm" onclick="advanceLabStatus(${l.id})">Update</button>
          <button class="btn-danger-outline" onclick="deleteRecord('labOrders', ${l.id}, '${l.testId}')">&times;</button>
        </td>
      </tr>
    `).join('');
  }

  const rxBody = document.getElementById('rx-table-body');
  if (appData.prescriptions.length === 0) {
    rxBody.innerHTML = '<tr><td colspan="5" style="text-align:center; padding:20px; color:var(--text-secondary);">No prescriptions issued yet.</td></tr>';
  } else {
    rxBody.innerHTML = appData.prescriptions.map(r => `
      <tr>
        <td><strong>${r.rxId}</strong></td>
        <td>${r.patient}</td>
        <td>${r.medication}</td>
        <td><span class="status-pill ${r.status === 'Dispensed' ? 'status-ok' : 'status-info'}">${r.status}</span></td>
        <td>
          <button class="btn btn-secondary btn-sm" onclick="dispensePrescription(${r.id})">Dispense</button>
          <button class="btn-danger-outline" onclick="deleteRecord('prescriptions', ${r.id}, '${r.rxId}')">&times;</button>
        </td>
      </tr>
    `).join('');
  }
}

function renderInventoryTable() {
  const tbody = document.getElementById('inventory-table-body');
  if (appData.inventory.length === 0) {
    tbody.innerHTML = '<tr><td colspan="7" style="text-align:center; padding:24px; color:var(--text-secondary);">Inventory is currently empty. Click <strong>+ Add Inventory Item</strong> to add medicines or supplies.</td></tr>';
    return;
  }
  tbody.innerHTML = appData.inventory.map(item => {
    const isLow = item.qty <= item.reorderLevel;
    return `
      <tr>
        <td><strong>${item.code}</strong></td>
        <td>${item.name}</td>
        <td>${item.category}</td>
        <td><strong>${item.qty}</strong></td>
        <td>${item.reorderLevel}</td>
        <td><span class="status-pill ${isLow ? 'status-danger' : 'status-ok'}">${isLow ? 'Low Stock' : 'In Stock'}</span></td>
        <td>
          <button class="btn btn-secondary btn-sm" onclick="adjustStock(${item.id}, 10)">+10</button>
          <button class="btn btn-secondary btn-sm" onclick="adjustStock(${item.id}, -1)">-1</button>
          <button class="btn-danger-outline" onclick="deleteRecord('inventory', ${item.id}, '${item.name}')">Delete</button>
        </td>
      </tr>`;
  }).join('');
}

function renderAnnouncements() {
  const container = document.getElementById('announcements-list');
  const badge = document.getElementById('notif-badge');
  if (appData.announcements.length === 0) {
    badge.classList.add('hidden');
    container.innerHTML = '<div class="panel-card empty-state"><p>No announcements posted.</p><span>Click <strong>+ Post Announcement</strong> to publish hospital circulars.</span></div>';
    return;
  }
  badge.classList.remove('hidden');
  container.innerHTML = appData.announcements.map(a => `
    <div class="notice-card">
      <div style="display:flex; justify-content:space-between; align-items:start;">
        <h3>${a.title}</h3>
        <button class="btn-danger-outline" onclick="deleteRecord('announcements', ${a.id}, 'Notice')">&times;</button>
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
  const foundPatient = appData.patients.find(p => p.name.toLowerCase().includes(q) || p.mrNumber.toLowerCase().includes(q));
  if (foundPatient) {
    navigateTo('patients');
    showStatusBanner(`Found patient ${foundPatient.name} (${foundPatient.mrNumber}).`, false);
    return;
  }
  const foundStaff = appData.staff.find(s => s.name.toLowerCase().includes(q) || s.staffId.toLowerCase().includes(q));
  if (foundStaff) {
    navigateTo('staff');
    showStatusBanner(`Found staff member ${foundStaff.name} (${foundStaff.role}).`, false);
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

        if (await checkBackendHealth()) {
          const syncList = [
            ['patients', appData.patients],
            ['staff_directory', appData.staff],
            ['lab_orders', appData.labOrders],
            ['prescriptions', appData.prescriptions],
            ['inventory', appData.inventory],
            ['announcements', appData.announcements]
          ];
          for (const [endpoint, items] of syncList) {
            for (const item of items) {
              try {
                await apiRequest(`/${endpoint}`, { method: 'POST', body: JSON.stringify(item) });
              } catch (_) {}
            }
          }
          await syncFromBackend();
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
  await checkBackendHealth();
  const session = JSON.parse(localStorage.getItem(STORAGE_KEYS.SESSION));
  if (session && session.verified) {
    await initAuthenticatedApp();
  }
});
