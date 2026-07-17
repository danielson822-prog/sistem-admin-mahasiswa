// ==========================================
// CONFIGURATION & GLOBAL VARIABLES
// ==========================================
const GOOGLE_SHEETS_URL = 'https://script.google.com/macros/s/AKfycbxt7lf1chYmKcBjdzXMy1U6HwR1GB1rV1FGAUs_Mjhxt4ZiCB8F73cdK6zdLvl4j8VNyw/exec';

let appData = { dosen: {}, students: {}, mataKuliah: {} };
let currentSession = null;
let ipkChartInstance = null;

// Tracking state untuk fitur Edit/Modify Data Master
let editModes = {
    matkul: null,
    dosen: null,
    mahasiswa: null
};

const GRADE_WEIGHTS = { 'A': 4.00, 'AB': 3.50, 'B': 3.00, 'BC': 2.50, 'C': 2.00, 'D': 1.00, 'E': 0.00 };

// ==========================================
// ROLE PERMISSION GUARDS
// ==========================================
// admin      -> kelola Mata Kuliah, Dosen, Mahasiswa (master data)
// dosen      -> hanya input & kirim nilai
// mahasiswa  -> hanya lihat & cetak transkrip nilai
function requireRole(allowedRoles, actionLabel = 'aksi ini') {
    if (!currentSession || !allowedRoles.includes(currentSession.role)) {
        showToast(`Akses ditolak: hanya ${allowedRoles.join(' / ')} yang bisa melakukan ${actionLabel}.`, 'error');
        return false;
    }
    return true;
}
function canManageMaster() { return currentSession && currentSession.role === 'admin'; }
function canInputNilai() { return currentSession && (currentSession.role === 'admin' || currentSession.role === 'dosen'); }

// Data Mockup / Fallback jika koneksi Cloud Apps Script gagal atau masih kosong
const MOCK_DOSEN = {
    '19800101': { nidn: '19800101', nama: 'Dr. Ir. Budi Santoso' },
    '19850202': { nidn: '19850202', nama: 'Prof. Dr. Sri Hartati' }
};
const MOCK_STUDENTS = {
    '2309116045': { nim: '2309116045', nama: 'Ronald Watson', totalSks: 3, ipk: '4.00', nilai: [{ id_mk: 'IF-202', semester: 3, nilai_huruf: 'A' }] },
    '2309116046': { nim: '2309116046', nama: 'Alice Smith', totalSks: 0, ipk: '0.00', nilai: [] }
};
const MOCK_MATAKULIAH = {
    'IF-202': { id: 'IF-202', nama: 'Pemrograman AI', sks: 3, dosenNidn: '19800101' },
    'IF-203': { id: 'IF-203', nama: 'Sistem Operasi', sks: 4, dosenNidn: '19850202' }
};

// ==========================================
// UI UTILITIES & ALERTS
// ==========================================
function showToast(message, type = 'success') {
    const toastContainer = document.getElementById('toast-container');
    if (!toastContainer) return;
    const toastId = 'toast-' + Date.now();
    const bgColor = type === 'success' ? 'bg-emerald-950 border-emerald-500 text-emerald-200' : 'bg-red-950 border-red-500 text-red-200';
    const icon = type === 'success' ? 'fa-circle-check text-emerald-400' : 'fa-circle-exclamation text-red-400';

    const toastHtml = `
        <div id="${toastId}" class="flex items-center gap-4 p-5 rounded-2xl border ${bgColor} shadow-2xl transition-all duration-300 translate-y-10 opacity-0 max-w-sm pointer-events-auto">
            <i class="fa-solid ${icon} text-xl"></i>
            <p class="text-sm font-semibold">${message}</p>
        </div>`;
    toastContainer.insertAdjacentHTML('beforeend', toastHtml);
    const toastEl = document.getElementById(toastId);
    setTimeout(() => toastEl.classList.remove('translate-y-10', 'opacity-0'), 10);
    setTimeout(() => {
        toastEl.classList.add('translate-y-10', 'opacity-0');
        setTimeout(() => toastEl.remove(), 300);
    }, 4000);
}

function showLoading(status) {
    const overlay = document.getElementById('loading-overlay');
    if (!overlay) return;
    status ? overlay.classList.remove('opacity-0', 'pointer-events-none') : overlay.classList.add('opacity-0', 'pointer-events-none');
}

// Halaman yang diizinkan per role. Diberlakukan di sini (bukan cuma sembunyikan tombol)
// supaya tetap tertutup meski dipicu lewat cara lain (mis. console/dev tools).
const ROLE_ALLOWED_SECTIONS = {
    admin: ['dashboard', 'master', 'input', 'view'],
    dosen: ['dashboard', 'input', 'view'],       // dosen: TIDAK boleh lihat Master Templates
    mahasiswa: ['view']                          // mahasiswa: TIDAK boleh lihat Grade Recorder (atau apapun selain transkrip)
};

function updateSectionActive(sectionId) {
    const allowed = currentSession ? ROLE_ALLOWED_SECTIONS[currentSession.role] : null;
    if (allowed && !allowed.includes(sectionId)) {
        showToast('Akses ditolak: halaman ini tidak tersedia untuk role Anda.', 'error');
        sectionId = allowed[0]; // fallback ke halaman pertama yang diizinkan untuk role ini
    }

    const sections = ['dashboard', 'master', 'input', 'view'];
    sections.forEach(sec => {
        const el = document.getElementById(`sec-${sec}`);
        if (el) {
            if (sec === sectionId) el.classList.remove('hidden');
            else el.classList.add('hidden');
        }
    });

    document.querySelectorAll('.nav-btn').forEach(btn => {
        const isCurrent = btn.id.includes(sectionId);
        btn.className = `nav-btn w-full flex items-center gap-4 px-5 py-4 rounded-xl text-base font-semibold transition-all duration-200 ${isCurrent
            ? 'text-indigo-400 bg-indigo-500/10 border-l-4 border-indigo-500'
            : 'text-zinc-400 hover:text-zinc-200 hover:bg-zinc-900/50 border-l-4 border-transparent'
            }`;
    });
    document.querySelectorAll('.mobile-nav-btn').forEach(btn => {
        const isCurrent = btn.id.includes(sectionId);
        btn.className = `mobile-nav-btn w-full flex items-center gap-4 px-5 py-4 rounded-xl text-base font-semibold transition-all duration-200 ${isCurrent
            ? 'text-indigo-400 bg-indigo-500/10 border-l-4 border-indigo-500'
            : 'text-zinc-400 hover:text-zinc-200 hover:bg-zinc-900/50'
            }`;
    });
}

function updateStats() {
    if (document.getElementById('stat-total-matakuliah')) {
        document.getElementById('stat-total-matakuliah').innerText = Object.keys(appData.mataKuliah).length;
    }
    if (document.getElementById('stat-total-mahasiswa')) {
        document.getElementById('stat-total-mahasiswa').innerText = Object.keys(appData.students).length;
    }
    let totalNilai = 0;
    Object.values(appData.students).forEach(st => { if (st.nilai) totalNilai += st.nilai.length; });
    if (document.getElementById('stat-total-nilai')) {
        document.getElementById('stat-total-nilai').innerText = totalNilai;
    }
}

// ==========================================
// CORE DATA ENGINE: LIVE SYNC & FETCH
// ==========================================
function loadData() {
    showLoading(true);
    fetch(`${GOOGLE_SHEETS_URL}?action=get_data`)
        .then(res => res.json())
        .then(data => {
            // 1. Asimilasi Struktur Objek Master Dosen
            appData.dosen = {};
            if (data.dosen) {
                const dosenArr = Array.isArray(data.dosen) ? data.dosen : Object.values(data.dosen);
                dosenArr.forEach(d => {
                    const nidn = d.nidn || d.id;
                    if (nidn) appData.dosen[nidn] = { nidn: nidn, nama: d.nama };
                });
            }
            if (Object.keys(appData.dosen).length === 0) appData.dosen = MOCK_DOSEN;

            // 2. Asimilasi Struktur Objek Master Mata Kuliah
            appData.mataKuliah = {};
            if (data.mataKuliah) {
                const mkArr = Array.isArray(data.mataKuliah) ? data.mataKuliah : Object.values(data.mataKuliah);
                mkArr.forEach(mk => {
                    const id = mk.id || mk.kode || mk.id_mk;
                    if (id) appData.mataKuliah[id] = { id: id, nama: mk.nama || mk.namaMK, sks: parseInt(mk.sks) || 0, dosenNidn: mk.dosenNidn || mk.nidn };
                });
            }
            if (Object.keys(appData.mataKuliah).length === 0) appData.mataKuliah = MOCK_MATAKULIAH;

            // 3. Asimilasi Struktur Objek Master Mahasiswa
            appData.students = {};
            if (data.students) {
                const stArr = Array.isArray(data.students) ? data.students : Object.values(data.students);
                stArr.forEach(st => {
                    const nim = st.nim || st.id;
                    if (nim) {
                        appData.students[nim] = {
                            nim: nim,
                            nama: st.nama,
                            totalSks: parseInt(st.totalSks) || 0,
                            ipk: st.ipk || "0.00",
                            nilai: Array.isArray(st.nilai) ? st.nilai : []
                        };
                    }
                });
            }

            // 4. Integrasi Kolektif Lembar Rekaman Nilai dari Cloud
            if (data.nilai) {
                const nilaiArr = Array.isArray(data.nilai) ? data.nilai : Object.values(data.nilai);
                nilaiArr.forEach(n => {
                    const nim = n.nim || n.id;
                    if (appData.students[nim]) {
                        const idMk = n.id_mk || n.kode_mk || n.kode;
                        const exists = appData.students[nim].nilai.some(x => x.id_mk === idMk);
                        if (!exists && idMk) {
                            appData.students[nim].nilai.push({
                                id_mk: idMk,
                                semester: parseInt(n.semester),
                                nilai_huruf: n.nilai_huruf || n.nilaiHuruf
                            });
                        }
                    }
                });
            }
            if (Object.keys(appData.students).length === 0) appData.students = MOCK_STUDENTS;

            finalizeLoading();
        })
        .catch(err => {
            console.error("Cloud Engine gagal memuat data, memuat data mockup lokal:", err);
            appData = { dosen: MOCK_DOSEN, students: MOCK_STUDENTS, mataKuliah: MOCK_MATAKULIAH };
            finalizeLoading();
        });
}

function finalizeLoading() {
    checkSession(); // pastikan currentSession/role sudah siap sebelum tabel dirender
    updateStats();
    renderMataKuliah();
    renderDosen();
    renderMahasiswa();
    renderStudents();
    updateSelects();
    renderChart();
    showLoading(false);
}

// ==========================================
// DYNAMIC TABLES RENDERING
// ==========================================
function renderMataKuliah() {
    const tbody = document.getElementById('tb-matakuliah');
    if (!tbody) return; tbody.innerHTML = '';
    Object.values(appData.mataKuliah).forEach(mk => {
        const dosenName = appData.dosen[mk.dosenNidn]?.nama || 'Belum Ditentukan';
        const tr = document.createElement('tr');
        tr.className = "hover:bg-zinc-900/40 transition";
        tr.innerHTML = `
            <td class="py-5 px-8 font-semibold text-white font-mono">${mk.id}</td>
            <td class="py-5 px-8 text-zinc-300 font-medium">${mk.nama}</td>
            <td class="py-5 px-8 text-center text-zinc-400 font-mono">${mk.sks} SKS</td>
            <td class="py-5 px-8 text-zinc-300">${dosenName}</td>
            <td class="py-5 px-8 text-right space-x-2">
                ${canManageMaster() ? `
                <button onclick="prepareEditMatkul('${mk.id}')" class="p-2 bg-amber-600/20 hover:bg-amber-600 border border-amber-500/30 text-amber-400 hover:text-white rounded-lg transition text-xs"><i class="fa-solid fa-pen"></i></button>
                <button onclick="deleteMatkul('${mk.id}')" class="p-2 bg-red-600/20 hover:bg-red-600 border border-red-500/30 text-red-400 hover:text-white rounded-lg transition text-xs"><i class="fa-solid fa-trash"></i></button>
                ` : ''}
            </td>
        `;
        tbody.appendChild(tr);
    });
}

function renderDosen() {
    const tbody = document.getElementById('tb-dosen');
    if (!tbody) return; tbody.innerHTML = '';
    Object.values(appData.dosen).forEach(d => {
        const tr = document.createElement('tr');
        tr.className = "hover:bg-zinc-900/40 transition";
        tr.innerHTML = `
            <td class="py-5 px-8 font-semibold text-white font-mono">${d.nidn}</td>
            <td class="py-5 px-8 text-zinc-300 font-medium">${d.nama}</td>
            <td class="py-5 px-8 text-right space-x-2">
                ${canManageMaster() ? `
                <button onclick="prepareEditDosen('${d.nidn}')" class="p-2 bg-amber-600/20 hover:bg-amber-600 border border-amber-500/30 text-amber-400 hover:text-white rounded-lg transition text-xs"><i class="fa-solid fa-pen"></i></button>
                <button onclick="deleteDosen('${d.nidn}')" class="p-2 bg-red-600/20 hover:bg-red-600 border border-red-500/30 text-red-400 hover:text-white rounded-lg transition text-xs"><i class="fa-solid fa-trash"></i></button>
                ` : ''}
            </td>
        `;
        tbody.appendChild(tr);
    });
}

function renderMahasiswa() {
    const tbody = document.getElementById('tb-mahasiswa');
    if (!tbody) return; tbody.innerHTML = '';
    Object.values(appData.students).forEach(s => {
        const tr = document.createElement('tr');
        tr.className = "hover:bg-zinc-900/40 transition";
        tr.innerHTML = `
            <td class="py-5 px-8 font-semibold text-white font-mono">${s.nim}</td>
            <td class="py-5 px-8 text-zinc-300 font-medium">${s.nama}</td>
            <td class="py-5 px-8 text-right space-x-2">
                ${canManageMaster() ? `
                <button onclick="prepareEditMahasiswa('${s.nim}')" class="p-2 bg-amber-600/20 hover:bg-amber-600 border border-amber-500/30 text-amber-400 hover:text-white rounded-lg transition text-xs"><i class="fa-solid fa-pen"></i></button>
                <button onclick="deleteMahasiswa('${s.nim}')" class="p-2 bg-red-600/20 hover:bg-red-600 border border-red-500/30 text-red-400 hover:text-white rounded-lg transition text-xs"><i class="fa-solid fa-trash"></i></button>
                ` : ''}
            </td>
        `;
        tbody.appendChild(tr);
    });
}

function renderStudents(filteredName = '') {
    const tbody = document.getElementById('tb-student-summary');
    if (!tbody) return; tbody.innerHTML = '';
    const searchVal = filteredName.toLowerCase().trim();

    Object.values(appData.students).forEach(st => {
        if (searchVal && !st.nim.includes(searchVal) && !st.nama.toLowerCase().includes(searchVal)) return;
        const tr = document.createElement('tr');
        tr.className = "hover:bg-zinc-900/40 transition";
        tr.innerHTML = `
            <td class="py-5 px-8 font-mono text-zinc-400">${st.nim}</td>
            <td class="py-5 px-8 text-white font-bold">${st.nama}</td>
            <td class="py-5 px-8 text-center font-mono text-zinc-400">${st.totalSks || 0} SKS</td>
            <td class="py-5 px-8 text-center"><span class="px-3 py-1.5 font-mono font-bold rounded-lg ${parseFloat(st.ipk || 0) >= 3.00 ? 'bg-emerald-500/10 text-emerald-400' : 'bg-red-500/10 text-red-400'}">${st.ipk || '0.00'}</span></td>
            <td class="py-5 px-8 text-right">
                <button onclick="showDetail('${st.nim}')" class="py-2 px-4 bg-indigo-600 hover:bg-indigo-500 transition text-white rounded-lg text-sm font-semibold"><i class="fa-solid fa-folder-open mr-2"></i> Rincian</button>
            </td>
        `;
        tbody.appendChild(tr);
    });
}

function updateSelects() {
    const mkDosenSelect = document.getElementById('mk_dosen');
    if (mkDosenSelect) {
        mkDosenSelect.innerHTML = '';
        Object.values(appData.dosen).forEach(d => {
            const opt = document.createElement('option'); opt.value = d.nidn; opt.textContent = d.nama;
            mkDosenSelect.appendChild(opt);
        });
    }
    const nilaiStudentSelect = document.getElementById('nilai_student_select');
    if (nilaiStudentSelect) {
        nilaiStudentSelect.innerHTML = '<option value="">-- Pilih Mahasiswa --</option>';
        Object.values(appData.students).forEach(s => {
            const opt = document.createElement('option'); opt.value = s.nim; opt.textContent = `${s.nim} - ${s.nama}`;
            nilaiStudentSelect.appendChild(opt);
        });
    }
    const selectMk = document.getElementById('id_mk');
    if (selectMk) {
        selectMk.innerHTML = '';
        Object.values(appData.mataKuliah).forEach(mk => {
            const opt = document.createElement('option'); opt.value = mk.id; opt.textContent = `${mk.id} - ${mk.nama} (${mk.sks} SKS)`;
            selectMk.appendChild(opt);
        });
    }
}

// ==========================================
// TRANSCRIPT & DETAILS VIEW PANEL
// ==========================================
function showDetail(nim) {
    const student = appData.students[nim];
    if (!student) return;
    document.getElementById('detail-nama').innerText = student.nama;
    document.getElementById('detail-nim').innerText = `NIM: ${student.nim}`;
    document.getElementById('detail-ipk').innerText = student.ipk || "0.00";

    const semestersContainer = document.getElementById('tb-semester-summary');
    semestersContainer.innerHTML = '';
    if (!student.nilai || student.nilai.length === 0) {
        semestersContainer.innerHTML = `<div class="p-6 bg-zinc-900/20 border border-zinc-900 rounded-xl text-center text-zinc-500 font-medium text-sm">Belum ada data nilai akademik terekam.</div>`;
        document.getElementById('student-detail-section').classList.remove('hidden');
        return;
    }

    const grouped = {};
    student.nilai.forEach(n => {
        if (!grouped[n.semester]) grouped[n.semester] = [];
        grouped[n.semester].push(n);
    });

    Object.keys(grouped).sort().forEach(sem => {
        const listNilai = grouped[sem];
        let semSks = 0, semBobotTotal = 0, rowsHtml = '';

        const canManageNilai = canInputNilai();
        listNilai.forEach(n => {
            const mk = appData.mataKuliah[n.id_mk] || { nama: n.id_mk, sks: 0 };
            const bobot = GRADE_WEIGHTS[n.nilai_huruf] || 0.00;
            semSks += parseInt(mk.sks || 0);
            semBobotTotal += (bobot * mk.sks);

            rowsHtml += `
                <tr class="border-b border-zinc-900 text-sm">
                    <td class="py-3 text-zinc-300 font-medium">${mk.nama}</td>
                    <td class="py-3 text-center text-zinc-500 font-mono">${mk.sks}</td>
                    <td class="py-3 text-center font-bold text-indigo-400 font-mono">${n.nilai_huruf}</td>
                    <td class="py-3 text-center text-zinc-500 font-mono">${bobot.toFixed(2)}</td>
                    <td class="py-3 text-right">
                        ${canManageNilai ? `<button onclick="deleteNilai('${student.nim}', '${n.id_mk}')" class="text-red-500 hover:text-red-400 transition"><i class="fa-solid fa-trash-can"></i></button>` : ''}
                    </td>
                </tr>
            `;
        });

        const ips = semSks > 0 ? (semBobotTotal / semSks).toFixed(2) : "0.00";
        const semHtml = `
            <div class="p-5 bg-zinc-900/30 border border-zinc-900 rounded-xl space-y-3">
                <div class="flex justify-between items-center border-b border-zinc-900 pb-2"><span class="font-extrabold text-white text-sm">Semester ${sem}</span><span class="text-xs font-mono text-emerald-400">IPS: ${ips} | SKS: ${semSks}</span></div>
                <table class="w-full text-left text-xs">
                    <thead>
                        <tr class="text-zinc-500 font-bold uppercase tracking-wider border-b border-zinc-900">
                            <th class="pb-2">Mata Kuliah</th>
                            <th class="pb-2 text-center w-12">SKS</th>
                            <th class="pb-2 text-center w-16">Grade</th>
                            <th class="pb-2 text-center w-16">Bobot</th>
                            <th class="pb-2 text-right w-12">Aksi</th>
                        </tr>
                    </thead>
                    <tbody>${rowsHtml}</tbody>
                </table>
            </div>
        `;
        semestersContainer.insertAdjacentHTML('beforeend', semHtml);
    });

    const detailSection = document.getElementById('student-detail-section');
    detailSection.classList.remove('hidden');
    if (currentSession && currentSession.role !== 'mahasiswa') detailSection.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function closeDetail() { document.getElementById('student-detail-section').classList.add('hidden'); }

// ==========================================
// BACKEND ENGINE: MODIFY (EDIT) & DELETE HANDLERS
// ==========================================
function prepareEditMatkul(id) {
    if (!requireRole(['admin'], 'mengubah Mata Kuliah')) return;
    const mk = appData.mataKuliah[id]; if (!mk) return;
    document.getElementById('kode_mk').value = mk.id;
    document.getElementById('kode_mk').disabled = true;
    document.getElementById('nama_mk').value = mk.nama;
    document.getElementById('sks').value = mk.sks;
    document.getElementById('mk_dosen').value = mk.dosenNidn;
    editModes.matkul = id;
    document.getElementById('title-form-matakuliah').innerHTML = '<i class="fa-solid fa-pen text-amber-500"></i> Edit Template MK';
    document.getElementById('btn-submit-matakuliah').innerHTML = '<i class="fa-solid fa-sync"></i> Update Matakuliah';
}

function deleteMatkul(id) {
    if (!requireRole(['admin'], 'menghapus Mata Kuliah')) return;
    if (!confirm("Hapus mata kuliah ini dari database cloud?")) return;
    showLoading(true);
    sendToGoogleSheets({ action: 'delete_matkul', id: id, kode: id });
    delete appData.mataKuliah[id];
    finalizeLoading();
}

function prepareEditDosen(nidn) {
    if (!requireRole(['admin'], 'mengubah Data Dosen')) return;
    const d = appData.dosen[nidn]; if (!d) return;
    document.getElementById('nidn_dosen').value = d.nidn;
    document.getElementById('nidn_dosen').disabled = true;
    document.getElementById('nama_dosen').value = d.nama;
    editModes.dosen = nidn;
    document.getElementById('title-form-dosen').innerHTML = '<i class="fa-solid fa-pen text-amber-500"></i> Edit Data Dosen';
    document.getElementById('btn-submit-dosen').innerHTML = '<i class="fa-solid fa-sync"></i> Update Dosen';
}

function deleteDosen(nidn) {
    if (!requireRole(['admin'], 'menghapus Data Dosen')) return;
    if (!confirm("Hapus dosen ini dari database cloud?")) return;
    showLoading(true);
    sendToGoogleSheets({ action: 'delete_dosen', id: nidn, nidn: nidn });
    delete appData.dosen[nidn];
    finalizeLoading();
}

function prepareEditMahasiswa(nim) {
    if (!requireRole(['admin'], 'mengubah Data Mahasiswa')) return;
    const s = appData.students[nim]; if (!s) return;
    document.getElementById('nim_mahasiswa').value = s.nim;
    document.getElementById('nim_mahasiswa').disabled = true;
    document.getElementById('nama_mahasiswa').value = s.nama;
    editModes.mahasiswa = nim;
    document.getElementById('title-form-mahasiswa').innerHTML = '<i class="fa-solid fa-pen text-amber-500"></i> Edit Data Mahasiswa';
    document.getElementById('btn-submit-mahasiswa').innerHTML = '<i class="fa-solid fa-sync"></i> Update Mahasiswa';
}

function deleteMahasiswa(nim) {
    if (!requireRole(['admin'], 'menghapus Data Mahasiswa')) return;
    if (!confirm("Hapus mahasiswa ini dari database cloud?")) return;
    showLoading(true);
    sendToGoogleSheets({ action: 'delete_mahasiswa', id: nim, nim: nim });
    delete appData.students[nim];
    finalizeLoading();
}

function deleteNilai(nim, id_mk) {
    if (!requireRole(['admin', 'dosen'], 'menghapus rekaman nilai')) return;
    if (!confirm("Hapus rekaman nilai matakuliah ini?")) return;
    showLoading(true);
    const st = appData.students[nim]; if (!st) return;
    st.nilai = st.nilai.filter(n => n.id_mk !== id_mk);

    let cumulativeSks = 0, cumulativeBobotTotal = 0;
    st.nilai.forEach(n => {
        const mk = appData.mataKuliah[n.id_mk] || { sks: 0 };
        cumulativeSks += parseInt(mk.sks || 0);
        cumulativeBobotTotal += ((GRADE_WEIGHTS[n.nilai_huruf] || 0) * (mk.sks || 0));
    });
    st.totalSks = cumulativeSks;
    st.ipk = cumulativeSks > 0 ? (cumulativeBobotTotal / cumulativeSks).toFixed(2) : "0.00";

    sendToGoogleSheets({ action: 'delete_nilai', id: nim, nim: nim, id_mk: id_mk, kode: id_mk, ipk: st.ipk, totalSks: st.totalSks });
    finalizeLoading();
    showDetail(nim);
}

// ==========================================
// FORMS SUBMISSION ENGINE & BACKEND PAYLOADS
// ==========================================
document.getElementById('form-matakuliah').addEventListener('submit', async function (e) {
    e.preventDefault();
    if (!requireRole(['admin'], 'menambah/mengubah Mata Kuliah')) return;
    const id = document.getElementById('kode_mk').value.trim();
    const nama = document.getElementById('nama_mk').value.trim();
    const sks = parseInt(document.getElementById('sks').value);
    const dosenNidn = document.getElementById('mk_dosen').value;
    const form = this;

    showLoading(true);
    const actionType = editModes.matkul ? 'update_matkul' : 'master_matkul';
    const payload = { action: actionType, id: id, kode: id, namaMK: nama, nama: nama, sks: sks, dosenNidn: dosenNidn };

    const ok = await sendToGoogleSheets(payload);
    if (!ok) { showLoading(false); return; }

    appData.mataKuliah[id] = { id, nama, sks, dosenNidn };

    editModes.matkul = null;
    document.getElementById('kode_mk').disabled = false;
    document.getElementById('title-form-matakuliah').innerHTML = '<i class="fa-solid fa-plus text-indigo-500"></i> Tambah Template MK';
    document.getElementById('btn-submit-matakuliah').innerHTML = '<i class="fa-solid fa-save"></i> Daftarkan Matakuliah';
    form.reset();
    finalizeLoading();
    showToast("Data Kurikulum Berhasil Disinkronkan ke Cloud!");
});

document.getElementById('form-dosen').addEventListener('submit', async function (e) {
    e.preventDefault();
    if (!requireRole(['admin'], 'menambah/mengubah Data Dosen')) return;
    const nidn = document.getElementById('nidn_dosen').value.trim();
    const nama = document.getElementById('nama_dosen').value.trim();
    const form = this;

    showLoading(true);
    const actionType = editModes.dosen ? 'update_dosen' : 'master_dosen';
    const ok = await sendToGoogleSheets({ action: actionType, id: nidn, nidn: nidn, nama: nama });
    if (!ok) { showLoading(false); return; }

    appData.dosen[nidn] = { nidn, nama };

    editModes.dosen = null;
    document.getElementById('nidn_dosen').disabled = false;
    document.getElementById('title-form-dosen').innerHTML = '<i class="fa-solid fa-plus text-indigo-500"></i> Tambah Data Dosen';
    document.getElementById('btn-submit-dosen').innerHTML = '<i class="fa-solid fa-save"></i> Simpan Dosen';
    form.reset();
    finalizeLoading();
    showToast("Data Dosen Berhasil Disinkronkan ke Cloud!");
});

document.getElementById('form-mahasiswa').addEventListener('submit', async function (e) {
    e.preventDefault();
    if (!requireRole(['admin'], 'menambah/mengubah Data Mahasiswa')) return;
    const nim = document.getElementById('nim_mahasiswa').value.trim();
    const nama = document.getElementById('nama_mahasiswa').value.trim();
    const form = this;

    showLoading(true);
    const actionType = editModes.mahasiswa ? 'update_mahasiswa' : 'master_mahasiswa';
    const ok = await sendToGoogleSheets({ action: actionType, id: nim, nim: nim, nama: nama });
    if (!ok) { showLoading(false); return; }

    if (!appData.students[nim]) appData.students[nim] = { nim, nama, totalSks: 0, ipk: "0.00", nilai: [] };
    else appData.students[nim].nama = nama;

    editModes.mahasiswa = null;
    document.getElementById('nim_mahasiswa').disabled = false;
    document.getElementById('title-form-mahasiswa').innerHTML = '<i class="fa-solid fa-plus text-indigo-500"></i> Tambah Data Mahasiswa';
    document.getElementById('btn-submit-mahasiswa').innerHTML = '<i class="fa-solid fa-save"></i> Simpan Mahasiswa';
    form.reset();
    finalizeLoading();
    showToast("Data Mahasiswa Berhasil Disinkronkan ke Cloud!");
});

document.getElementById('form-nilai').addEventListener('submit', async function (e) {
    e.preventDefault();
    const nim = document.getElementById('nilai_student_select').value;
    const semester = parseInt(document.getElementById('semester').value);
    const id_mk = document.getElementById('id_mk').value;
    const nilai_huruf = document.getElementById('nilai_huruf').value;
    const form = this;

    if (!requireRole(['admin', 'dosen'], 'menginput nilai')) return;
    if (!nim) { showToast("Pilih mahasiswa terlebih dahulu!", "error"); return; }

    showLoading(true);
    const student = appData.students[nim];

    // Hitung nilai/IPK sementara (tidak langsung mengubah appData asli)
    const tempNilai = student.nilai ? [...student.nilai] : [];
    const existingIndex = tempNilai.findIndex(n => n.id_mk === id_mk);
    if (existingIndex > -1) tempNilai[existingIndex] = { id_mk, semester, nilai_huruf };
    else tempNilai.push({ id_mk, semester, nilai_huruf });

    let cumulativeSks = 0, cumulativeBobotTotal = 0;
    tempNilai.forEach(n => {
        const mk = appData.mataKuliah[n.id_mk] || { sks: 0 };
        cumulativeSks += parseInt(mk.sks || 0);
        cumulativeBobotTotal += ((GRADE_WEIGHTS[n.nilai_huruf] || 0) * (mk.sks || 0));
    });
    const newTotalSks = cumulativeSks;
    const newIpk = cumulativeSks > 0 ? (cumulativeBobotTotal / cumulativeSks).toFixed(2) : "0.00";

    const payload = {
        action: 'input_nilai',
        id: nim,
        nim: nim,
        nama: student.nama,
        semester: semester,
        id_mk: id_mk,
        kode_mk: id_mk,
        kode: id_mk,
        matkul: appData.mataKuliah[id_mk]?.nama || id_mk,
        sks: appData.mataKuliah[id_mk]?.sks || 0,
        nilai_huruf: nilai_huruf,
        nilaiHuruf: nilai_huruf,
        ipk: newIpk
    };

    const ok = await sendToGoogleSheets(payload);
    if (!ok) { showLoading(false); return; }

    // Baru update state lokal SETELAH konfirmasi sukses dari Google Sheets
    student.nilai = tempNilai;
    student.totalSks = newTotalSks;
    student.ipk = newIpk;

    sendToWhatsApp(payload);
    form.reset();
    finalizeLoading();
    showToast("Evaluasi nilai berhasil disubmit ke cloud!");
});

async function sendToGoogleSheets(data) {
    const scriptUrl = GOOGLE_SHEETS_URL;
    // Sertakan role sesi aktif supaya backend juga bisa memvalidasi otorisasi
    const payloadWithRole = { ...data, role: currentSession ? currentSession.role : null };

    try {
        const response = await fetch(scriptUrl, {
            method: 'POST',
            headers: {
                // Trik kunci: Menggunakan 'text/plain' agar browser mematikan preflight OPTIONS
                'Content-Type': 'text/plain'
            },
            body: JSON.stringify(payloadWithRole) // Mengirim objek data sebagai string JSON
        });

        // Ambil sebagai teks dulu supaya kalau bukan JSON (misalnya Apps Script
        // mengembalikan halaman HTML/redirect login), kita tahu persis isinya
        // lewat console, bukan cuma error "Unexpected token".
        const rawText = await response.text();
        let result;
        try {
            result = JSON.parse(rawText);
        } catch (parseErr) {
            console.error('❌ Respons bukan JSON. Kemungkinan URL Apps Script belum di-deploy ulang, atau akses "Who has access" belum di-set ke "Anyone". Isi respons:', rawText);
            showToast('Gagal menyimpan: respons server tidak valid (cek console & pengaturan deploy Apps Script).', 'error');
            return false;
        }

        if (result.status === 'success') {
            console.log('✔ Sync Berhasil:', result.message);
            return true;
        } else {
            console.error('❌ Sync Gagal:', result.message);
            showToast('Gagal menyimpan: ' + (result.message || 'unknown error'), 'error');
            return false;
        }
    } catch (error) {
        console.error('❌ Error koneksi ke Cloud:', error);
        showToast('Koneksi ke Google Sheets terputus. Data belum tersimpan.', 'error');
        return false;
    }
}
function sendToWhatsApp(payload) {
    fetch('http://localhost:3000/send-wa', { method: 'POST', mode: 'no-cors', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify(payload) })
        .catch(err => console.error("WA Error:", err));
}

// ==========================================
// SECURITY MOCKS & SESSION CONTROL
// ==========================================
function showLoginOverlay(show) {
    const overlay = document.getElementById('login-overlay'); if (!overlay) return;
    show ? (overlay.classList.remove('opacity-0', 'pointer-events-none', 'hidden'), overlay.classList.add('flex')) : overlay.classList.add('opacity-0', 'pointer-events-none');
}
let activeLoginRole = 'admin';
function setupLoginUI() {
    const tabAdmin = document.getElementById('tab-login-admin'), tabDosen = document.getElementById('tab-login-dosen'), tabMahasiswa = document.getElementById('tab-login-mahasiswa');
    const fieldAdmin = document.getElementById('login-field-admin'), fieldDosen = document.getElementById('login-field-dosen'), fieldMahasiswa = document.getElementById('login-field-mahasiswa');
    const errEl = document.getElementById('login-error');

    function switchRole(role, btn, field) {
        activeLoginRole = role; errEl.classList.add('hidden');
        [tabAdmin, tabDosen, tabMahasiswa].forEach(b => { if (b) b.className = "flex-1 py-2.5 rounded-xl text-sm font-bold text-zinc-400 hover:text-white"; });
        [fieldAdmin, fieldDosen, fieldMahasiswa].forEach(f => { if (f) f.classList.add('hidden'); });
        if (btn) btn.className = "flex-1 py-2.5 rounded-xl text-sm font-bold text-white bg-indigo-600";
        if (field) field.classList.remove('hidden');
    }
    if (tabAdmin) tabAdmin.addEventListener('click', () => switchRole('admin', tabAdmin, fieldAdmin));
    if (tabDosen) tabDosen.addEventListener('click', () => switchRole('dosen', tabDosen, fieldDosen));
    if (tabMahasiswa) tabMahasiswa.addEventListener('click', () => switchRole('mahasiswa', tabMahasiswa, fieldMahasiswa));

    document.getElementById('login-form').addEventListener('submit', function (e) {
        e.preventDefault(); errEl.classList.add('hidden'); let session = null;
        if (activeLoginRole === 'admin') {
            if (document.getElementById('login-admin-user').value.trim() === 'admin' && document.getElementById('login-admin-pass').value.trim() === 'admin') session = { role: 'admin', id: 'admin', name: 'Administrator' };
            else errEl.innerText = "Kredensial Admin Salah!";
        } else if (activeLoginRole === 'dosen') {
            const nidn = document.getElementById('login-dosen-nidn').value.trim();
            if (appData.dosen[nidn]) session = { role: 'dosen', id: nidn, name: appData.dosen[nidn].nama };
            else errEl.innerText = "NIDN tidak terdaftar!";
        } else if (activeLoginRole === 'mahasiswa') {
            const nim = document.getElementById('login-student-nim').value.trim();
            if (appData.students[nim]) session = { role: 'mahasiswa', id: nim, name: appData.students[nim].nama };
            else errEl.innerText = "NIM tidak terdaftar!";
        }
        if (session) {
            localStorage.setItem('sistem_nilai_session', JSON.stringify(session));
            currentSession = session; applySession(); showToast("Selamat datang, " + session.name + "!"); this.reset();
        } else { errEl.classList.remove('hidden'); }
    });
    document.getElementById('btn-logout').addEventListener('click', logout);
}

function checkSession() {
    const session = localStorage.getItem('sistem_nilai_session');
    session ? (currentSession = JSON.parse(session), applySession()) : showLoginOverlay(true);
}

function applySession() {
    if (!currentSession) { showLoginOverlay(true); return; } showLoginOverlay(false);
    document.getElementById('logged-in-profile').classList.remove('hidden');
    document.getElementById('user-display-name').textContent = currentSession.name;
    document.getElementById('user-display-role').textContent = currentSession.role === 'admin' ? '🔒 Admin' : (currentSession.role === 'dosen' ? '📝 Dosen' : '🎓 Mahasiswa');

    const elements = ['btn-nav-dashboard', 'btn-nav-master', 'btn-nav-input', 'btn-nav-view', 'btn-mobile-nav-dashboard', 'btn-mobile-nav-master', 'btn-mobile-nav-input', 'btn-mobile-nav-view'];
    elements.forEach(id => { const el = document.getElementById(id); if (el) el.classList.remove('hidden'); });

    if (currentSession.role === 'admin') {
        document.getElementById('master-lock-overlay').classList.add('hidden');
        document.getElementById('master-content').classList.remove('opacity-40', 'pointer-events-none');
        document.getElementById('input-lock-overlay').classList.add('hidden');
        document.getElementById('input-content').classList.remove('opacity-40', 'pointer-events-none');
        updateSectionActive('dashboard');
    } else if (currentSession.role === 'dosen') {
        document.getElementById('btn-nav-master').classList.add('hidden');
        if (document.getElementById('btn-mobile-nav-master')) document.getElementById('btn-mobile-nav-master').classList.add('hidden');
        document.getElementById('master-lock-overlay').classList.remove('hidden');
        document.getElementById('master-content').classList.add('opacity-40', 'pointer-events-none');
        document.getElementById('input-lock-overlay').classList.add('hidden');
        document.getElementById('input-content').classList.remove('opacity-40', 'pointer-events-none');
        updateSectionActive('dashboard');
    } else if (currentSession.role === 'mahasiswa') {
        ['btn-nav-dashboard', 'btn-nav-master', 'btn-nav-input', 'btn-mobile-nav-dashboard', 'btn-mobile-nav-master', 'btn-mobile-nav-input'].forEach(id => { const el = document.getElementById(id); if (el) el.classList.add('hidden'); });
        updateSectionActive('view'); showDetail(currentSession.id);
        document.getElementById('btn-close-detail').classList.add('hidden');
        document.getElementById('search-student').closest('div').classList.add('hidden');
        document.getElementById('tb-student-summary').closest('.glass-panel').classList.add('hidden');
        document.getElementById('student-detail-section').className = "glass-panel p-8 rounded-2xl space-y-8 border-indigo-500/30 xl:col-span-3";
    }
}

function logout() {
    localStorage.removeItem('sistem_nilai_session'); currentSession = null;
    document.getElementById('student-detail-section').className = "glass-panel p-8 rounded-2xl space-y-8 hidden border-indigo-500/30 xl:col-span-1";
    document.getElementById('btn-close-detail').classList.remove('hidden');
    document.getElementById('search-student').closest('div').classList.remove('hidden');
    document.getElementById('tb-student-summary').closest('.glass-panel').classList.remove('hidden');
    document.getElementById('logged-in-profile').classList.add('hidden');
    showLoginOverlay(true); showToast("Berhasil Keluar.");
}

// ==========================================
// SYSTEM INITIALIZATION & EVENT BINDINGS
// ==========================================
function setupMasterTabs() {
    const btnC = document.getElementById('btn-tab-courses'), btnL = document.getElementById('btn-tab-lecturers'), btnS = document.getElementById('btn-tab-students');
    const conC = document.getElementById('container-tab-courses'), conL = document.getElementById('container-tab-lecturers'), conS = document.getElementById('container-tab-students');
    function set(b, c) {
        [btnC, btnL, btnS].forEach(x => { if (x) x.className = "px-5 py-3 rounded-xl text-sm font-bold text-zinc-400 hover:text-white"; });
        [conC, conL, conS].forEach(y => { if (y) y.classList.add('hidden'); });
        if (b) b.className = "px-5 py-3 rounded-xl text-sm font-bold text-indigo-400 bg-indigo-500/10"; if (c) c.classList.remove('hidden');
    }
    if (btnC) btnC.addEventListener('click', () => set(btnC, conC));
    if (btnL) btnL.addEventListener('click', () => set(btnL, conL));
    if (btnS) btnS.addEventListener('click', () => set(btnS, conS));
}

function setupNavigation() {
    const navs = ['dashboard', 'master', 'input', 'view'];
    navs.forEach(sec => {
        const btn = document.getElementById(`btn-nav-${sec}`);
        const btnMobile = document.getElementById(`btn-mobile-nav-${sec}`);
        if (btn) btn.addEventListener('click', () => updateSectionActive(sec));
        if (btnMobile) btnMobile.addEventListener('click', () => updateSectionActive(sec));
    });
}

function renderChart() {
    const canvas = document.getElementById('chart-ipk');
    if (!canvas) return;
    const canvasCtx = canvas.getContext('2d');
    let rA = 0, rB = 0, rC = 0, rD = 0;

    Object.values(appData.students).forEach(st => {
        const ipk = parseFloat(st.ipk || 0);
        if (ipk >= 3.50) rA++; else if (ipk >= 3.00) rB++; else if (ipk >= 2.00) rC++; else rD++;
    });

    if (ipkChartInstance) ipkChartInstance.destroy();
    ipkChartInstance = new Chart(canvasCtx, {
        type: 'bar',
        data: {
            labels: ['Cum Laude (>= 3.5)', 'Sangat Memuaskan (3.0 - 3.49)', 'Memuaskan (2.0 - 2.99)', 'Butuh Perbaikan (< 2.0)'],
            datasets: [{ label: 'Jumlah Mahasiswa', data: [rA, rB, rC, rD], backgroundColor: ['rgba(16,185,129,0.4)', 'rgba(99,102,241,0.4)', 'rgba(245,158,11,0.4)', 'rgba(239,68,68,0.4)'], borderColor: ['rgb(16,185,129)', 'rgb(99,102,241)', 'rgb(245,158,11)', 'rgb(239,68,68)'], borderWidth: 2, borderRadius: 8 }]
        },
        options: { responsive: true, maintainAspectRatio: false, plugins: { legend: { display: false } }, scales: { y: { grid: { color: 'rgba(255,255,255,0.05)' }, ticks: { color: '#a1a1aa', precision: 0 } }, x: { grid: { display: false }, ticks: { color: '#a1a1aa' } } } }
    });
}

document.getElementById('search-student').addEventListener('input', e => renderStudents(e.target.value));
document.getElementById('btn-print-transcript').addEventListener('click', () => window.print());

window.onload = () => {
    loadData();
    setupLoginUI();
    setupMasterTabs();
    setupNavigation();
};