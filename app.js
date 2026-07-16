// --- Konfigurasi & Inisialisasi API ---
const GOOGLE_SHEETS_URL = 'https://script.google.com/macros/s/AKfycbwMoNOFO5MBkQpvh-pLU9bSOFeAwKW0C8H1TPgM4bf94SkCXnAZG8bXEye72V4GoTU0CA/exec';

let appData = { mataKuliah: {}, students: {} };
let ipkChartInstance = null; // Variabel instansi grafik

// Mapping Nilai Huruf ke Bobot SKS Akademik
const GRADE_WEIGHTS = {
    'A': 4.00,
    'AB': 3.50,
    'B': 3.00,
    'BC': 2.50,
    'C': 2.00,
    'D': 1.00,
    'E': 0.00
};

// --- Toast Alert Notification ---
function showToast(message, type = 'success') {
    const toastContainer = document.getElementById('toast-container');
    const toastId = 'toast-' + Date.now();
    
    const bgColor = type === 'success' ? 'bg-emerald-950 border-emerald-500 text-emerald-200' : 'bg-red-950 border-red-500 text-red-200';
    const icon = type === 'success' ? 'fa-circle-check text-emerald-400' : 'fa-circle-exclamation text-red-400';
    
    const toastHtml = `
        <div id="${toastId}" class="flex items-center gap-4 p-5 rounded-2xl border ${bgColor} shadow-2xl transition-all duration-300 translate-y-10 opacity-0 max-w-sm pointer-events-auto">
            <i class="fa-solid ${icon} text-xl"></i>
            <p class="text-sm font-semibold">${message}</p>
        </div>
    `;
    
    toastContainer.insertAdjacentHTML('beforeend', toastHtml);
    const toastEl = document.getElementById(toastId);
    
    setTimeout(() => {
        toastEl.classList.remove('translate-y-10', 'opacity-0');
    }, 10);

    setTimeout(() => {
        toastEl.classList.add('translate-y-10', 'opacity-0');
        setTimeout(() => toastEl.remove(), 300);
    }, 4000);
}

// --- Loading Panel Controller ---
function showLoading(status) {
    const overlay = document.getElementById('loading-overlay');
    if (status) {
        overlay.classList.remove('opacity-0', 'pointer-events-none');
    } else {
        overlay.classList.add('opacity-0', 'pointer-events-none');
    }
}

// --- Dynamic GPA Chart (Chart.js Integration) ---
function renderChart() {
    const canvasCtx = document.getElementById('chart-ipk').getContext('2d');
    
    // Klasifikasi IPK Mahasiswa
    let rangeA = 0;  // IPK >= 3.50
    let rangeB = 0;  // IPK 3.00 - 3.49
    let rangeC = 0;  // IPK 2.00 - 2.99
    let rangeD = 0;  // IPK < 2.00

    Object.values(appData.students).forEach(student => {
        const ipk = parseFloat(student.ipk);
        if (ipk >= 3.50) rangeA++;
        else if (ipk >= 3.00) rangeB++;
        else if (ipk >= 2.00) rangeC++;
        else rangeD++;
    });

    if (ipkChartInstance) {
        ipkChartInstance.destroy(); // Hapus grafik lama sebelum rendering ulang
    }

    ipkChartInstance = new Chart(canvasCtx, {
        type: 'bar',
        data: {
            labels: ['Cum Laude (>= 3.5)', 'Sangat Memuaskan (3.0 - 3.49)', 'Memuaskan (2.0 - 2.99)', 'Butuh Perbaikan (< 2.0)'],
            datasets: [{
                label: 'Jumlah Mahasiswa',
                data: [rangeA, rangeB, rangeC, rangeD],
                backgroundColor: [
                    'rgba(16, 185, 129, 0.4)', // Emerald
                    'rgba(99, 102, 241, 0.4)',  // Indigo
                    'rgba(245, 158, 11, 0.4)',  // Amber
                    'rgba(239, 68, 68, 0.4)'    // Red
                ],
                borderColor: [
                    'rgb(16, 185, 129)',
                    'rgb(99, 102, 241)',
                    'rgb(245, 158, 11)',
                    'rgb(239, 68, 68)'
                ],
                borderWidth: 2,
                borderRadius: 8
            }]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: { display: false }
            },
            scales: {
                y: {
                    grid: { color: 'rgba(255, 255, 255, 0.05)' },
                    ticks: { color: '#a1a1aa', font: { family: 'Plus Jakarta Sans', size: 12 }, precision: 0 }
                },
                x: {
                    grid: { display: false },
                    ticks: { color: '#a1a1aa', font: { family: 'Plus Jakarta Sans', size: 11 } }
                }
            }
        }
    });
}

// --- Fetch & Synchronization Operations ---
function loadData() {
    showLoading(true);
    fetch(`${GOOGLE_SHEETS_URL}?action=get_data`)
        .then(res => res.json())
        .then(data => {
            appData = data;
            updateStats();
            renderMataKuliah();
            renderStudents();
            updateSelectMataKuliah();
            renderChart(); // Regenerasi chart baru
            showLoading(false);
        })
        .catch(err => {
            console.error("Load failed:", err);
            showToast("Sinkronisasi cloud gagal!", "error");
            showLoading(false);
        });
}

function updateStats() {
    document.getElementById('stat-total-matakuliah').innerText = Object.keys(appData.mataKuliah).length;
    document.getElementById('stat-total-mahasiswa').innerText = Object.keys(appData.students).length;
    
    let totalNilai = 0;
    Object.values(appData.students).forEach(student => {
        totalNilai += student.nilai.length;
    });
    document.getElementById('stat-total-nilai').innerText = totalNilai;
}

// --- Rendering Tables ---
function renderMataKuliah() {
    const tbody = document.getElementById('tb-matakuliah');
    tbody.innerHTML = '';
    
    Object.values(appData.mataKuliah).forEach(mk => {
        const tr = document.createElement('tr');
        tr.className = "hover:bg-zinc-900/40 transition";
        tr.innerHTML = `
            <td class="py-5 px-8 font-semibold text-white font-mono">${mk.id}</td>
            <td class="py-5 px-8 text-zinc-300 font-medium">${mk.nama}</td>
            <td class="py-5 px-8 text-center text-zinc-400 font-mono">${mk.sks} SKS</td>
        `;
        tbody.appendChild(tr);
    });
}

function renderStudents(filteredName = '') {
    const tbody = document.getElementById('tb-student-summary');
    tbody.innerHTML = '';
    
    const searchVal = filteredName.toLowerCase().trim();

    Object.values(appData.students).forEach(st => {
        if (searchVal && !st.nim.includes(searchVal) && !st.nama.toLowerCase().includes(searchVal)) {
            return;
        }

        const tr = document.createElement('tr');
        tr.className = "hover:bg-zinc-900/40 transition";
        tr.innerHTML = `
            <td class="py-5 px-8 font-mono text-zinc-400">${st.nim}</td>
            <td class="py-5 px-8 text-white font-bold">${st.nama}</td>
            <td class="py-5 px-8 text-center font-mono text-zinc-400">${st.totalSks} SKS</td>
            <td class="py-5 px-8 text-center"><span class="px-3 py-1.5 font-mono font-bold rounded-lg ${parseFloat(st.ipk) >= 3.00 ? 'bg-emerald-500/10 text-emerald-400' : 'bg-red-500/10 text-red-400'}">${st.ipk}</span></td>
            <td class="py-5 px-8 text-right">
                <button onclick="showDetail('${st.nim}')" class="py-2 px-4 bg-indigo-600 hover:bg-indigo-500 active:scale-95 transition text-white rounded-lg text-sm font-semibold">
                    <i class="fa-solid fa-folder-open mr-2"></i> Rincian
                </button>
            </td>
        `;
        tbody.appendChild(tr);
    });
}

function updateSelectMataKuliah() {
    const select = document.getElementById('id_mk');
    select.innerHTML = '';
    Object.values(appData.mataKuliah).forEach(mk => {
        const option = document.createElement('option');
        option.value = mk.id;
        option.textContent = `${mk.id} - ${mk.nama} (${mk.sks} SKS)`;
        select.appendChild(option);
    });
}

// --- Detail & Transcript Management ---
function showDetail(nim) {
    const student = appData.students[nim];
    if (!student) return;

    document.getElementById('detail-nama').innerText = student.nama;
    document.getElementById('detail-nim').innerText = `NIM: ${student.nim}`;
    document.getElementById('detail-ipk').innerText = student.ipk;

    const semestersContainer = document.getElementById('tb-semester-summary');
    semestersContainer.innerHTML = '';

    // Mengelompokkan nilai per Semester
    const grouped = {};
    student.nilai.forEach(n => {
        if (!grouped[n.semester]) {
            grouped[n.semester] = [];
        }
        grouped[n.semester].push(n);
    });

    Object.keys(grouped).sort().forEach(sem => {
        const listNilai = grouped[sem];
        let semSks = 0;
        let semBobotTotal = 0;

        let rowsHtml = '';
        listNilai.forEach(n => {
            const mk = appData.mataKuliah[n.id_mk] || { nama: n.id_mk, sks: 0 };
            const bobot = GRADE_WEIGHTS[n.nilai_huruf] || 0.00;
            const subtotal = bobot * mk.sks;

            semSks += parseInt(mk.sks);
            semBobotTotal += subtotal;

            rowsHtml += `
                <tr class="border-b border-zinc-900 text-sm">
                    <td class="py-3 text-zinc-300 font-medium">${mk.nama}</td>
                    <td class="py-3 text-center text-zinc-500 font-mono">${mk.sks}</td>
                    <td class="py-3 text-center font-bold text-indigo-400 font-mono">${n.nilai_huruf}</td>
                    <td class="py-3 text-center text-zinc-500 font-mono">${bobot.toFixed(2)}</td>
                </tr>
            `;
        });

        const ips = semSks > 0 ? (semBobotTotal / semSks).toFixed(2) : "0.00";

        const semHtml = `
            <div class="p-5 bg-zinc-900/30 border border-zinc-900 rounded-xl space-y-3">
                <div class="flex justify-between items-center border-b border-zinc-900 pb-2">
                    <span class="font-extrabold text-white text-sm">Semester ${sem}</span>
                    <span class="text-xs font-mono text-emerald-400">IPS: ${ips} | SKS: ${semSks}</span>
                </div>
                <table class="w-full text-left text-xs">
                    <thead>
                        <tr class="text-zinc-500 font-bold uppercase tracking-wider border-b border-zinc-900">
                            <th class="pb-2">Mata Kuliah</th>
                            <th class="pb-2 text-center w-12">SKS</th>
                            <th class="pb-2 text-center w-16">Grade</th>
                            <th class="pb-2 text-center w-16">Bobot</th>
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
    detailSection.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function closeDetail() {
    document.getElementById('student-detail-section').classList.add('hidden');
}

// --- Submit Handlers with Safety Validations ---

// Form Mata Kuliah
document.getElementById('form-matakuliah').addEventListener('submit', function(e) {
    e.preventDefault();
    
    // Proteksi Akses Peran
    if (document.getElementById('role-selector').value !== 'admin') {
        showToast("Hanya Admin yang dapat menyimpan kurikulum!", "error");
        return;
    }

    const id = document.getElementById('kode_mk').value.trim();
    const nama = document.getElementById('nama_mk').value.trim();
    const sks = parseInt(document.getElementById('sks').value);

    // Kriteria Keamanan Input (Bebas Bug)
    if (!id || !nama || isNaN(sks)) {
        showToast("Harap isi seluruh formulir dengan valid!", "error");
        return;
    }
    if (sks < 1 || sks > 6) {
        showToast("Bobot SKS harus bernilai antara 1 s/d 6!", "error");
        return;
    }

    const payload = { action: 'master_matkul', kode: id, namaMK: nama, sks: sks };
    showLoading(true);

    // Kirim Transaksi ke Google Sheets & WhatsApp
    sendToGoogleSheets(payload);
    sendToWhatsApp(payload);

    // Update state lokal instan
    appData.mataKuliah[id] = { id, nama, sks };
    updateStats();
    renderMataKuliah();
    updateSelectMataKuliah();
    
    this.reset();
    showLoading(false);
    showToast("Template kurikulum baru disimpan!");
});

// Form Input Nilai
document.getElementById('form-nilai').addEventListener('submit', function(e) {
    e.preventDefault();

    // Proteksi Akses Peran
    const currentRole = document.getElementById('role-selector').value;
    if (currentRole === 'mahasiswa') {
        showToast("Akses Terlarang untuk Mahasiswa!", "error");
        return;
    }

    const nim = document.getElementById('nim').value.trim();
    const nama = document.getElementById('nama').value.trim();
    const semester = parseInt(document.getElementById('semester').value);
    const id_mk = document.getElementById('id_mk').value;
    const nilai_huruf = document.getElementById('nilai_huruf').value;

    // Kriteria Keamanan Input (Bebas Bug)
    if (!nim || !nama || isNaN(semester) || !id_mk || !nilai_huruf) {
        showToast("Lengkapi semua field evaluasi!", "error");
        return;
    }
    if (!/^\d+$/.test(nim)) {
        showToast("NIM wajib diisi berupa angka saja!", "error");
        return;
    }

    const payload = { action: 'input_nilai', nim, nama, semester, id_mk, nilai_huruf };
    showLoading(true);

    // Hitung local update transkrip untuk mendapatkan visual IPK terbaru saat dikirim ke WA
    if (!appData.students[nim]) {
        appData.students[nim] = { nim, nama, totalSks: 0, ipk: "0.00", nilai: [] };
    }
    
    const student = appData.students[nim];
    student.nilai.push({ semester, id_mk, nilai_huruf });

    // Rekalkulasi IPK & SKS lokal
    let cumulativeSks = 0;
    let cumulativeBobotTotal = 0;
    student.nilai.forEach(n => {
        const mk = appData.mataKuliah[n.id_mk] || { sks: 0 };
        const bobot = GRADE_WEIGHTS[n.nilai_huruf] || 0.00;
        cumulativeSks += parseInt(mk.sks);
        cumulativeBobotTotal += (bobot * mk.sks);
    });

    student.totalSks = cumulativeSks;
    student.ipk = cumulativeSks > 0 ? (cumulativeBobotTotal / cumulativeSks).toFixed(2) : "0.00";
    payload.sks = appData.mataKuliah[id_mk]?.sks || 0;
    payload.matkul = appData.mataKuliah[id_mk]?.nama || id_mk;
    payload.ipk = student.ipk;
    payload.nilaiHuruf = nilai_huruf;

    // Kirim Transaksi
    sendToGoogleSheets(payload);
    sendToWhatsApp(payload);

    updateStats();
    renderStudents();
    renderChart();
    
    this.reset();
    showLoading(false);
    showToast("Data nilai berhasil disubmit ke cloud!");
});

// --- Server Transmission Engine ---
function sendToGoogleSheets(payload) {
    fetch(GOOGLE_SHEETS_URL, {
        method: 'POST',
        mode: 'no-cors',
        headers: { 'Content-Type': 'text/plain' },
        body: JSON.stringify(payload)
    }).then(() => console.log("Google Sheets Synced."))
      .catch(err => console.error("Sync Error:", err));
}

function sendToWhatsApp(payload) {
    fetch('http://localhost:3000/send-wa', {
        method: 'POST',
        mode: 'no-cors',
        headers: { 'Content-Type': 'text/plain' },
        body: JSON.stringify(payload)
    }).then(() => console.log("WhatsApp server notified."))
      .catch(err => console.error("WA Server Error:", err));
}

// --- Live Filtering ---
document.getElementById('search-student').addEventListener('input', function(e) {
    renderStudents(e.target.value);
});

// --- Fitur Ekspor Transkrip ke PDF / Cetak ---
document.getElementById('btn-print-transcript').addEventListener('click', function() {
    window.print();
});

// --- Fitur Multi-user Role Dynamic Switcher ---
document.getElementById('role-selector').addEventListener('change', function(e) {
    const role = e.target.value;
    const masterLock = document.getElementById('master-lock-overlay');
    const masterContent = document.getElementById('master-content');
    const inputLock = document.getElementById('input-lock-overlay');
    const inputContent = document.getElementById('input-content');

    if (role === 'admin') {
        masterLock.classList.add('hidden');
        masterContent.classList.remove('opacity-40', 'pointer-events-none');
        inputLock.classList.add('hidden');
        inputContent.classList.remove('opacity-40', 'pointer-events-none');
        showToast("Mode Administrator Diaktifkan!");
    } else if (role === 'dosen') {
        masterLock.classList.remove('hidden');
        masterContent.classList.add('opacity-40', 'pointer-events-none');
        inputLock.classList.add('hidden');
        inputContent.classList.remove('opacity-40', 'pointer-events-none');
        showToast("Mode Dosen Diaktifkan. Form Master dikunci.");
    } else if (role === 'mahasiswa') {
        masterLock.classList.remove('hidden');
        masterContent.classList.add('opacity-40', 'pointer-events-none');
        inputLock.classList.remove('hidden');
        inputContent.classList.add('opacity-40', 'pointer-events-none');
        showToast("Mode Mahasiswa Diaktifkan. Fitur modifikasi dikunci.");
    }
});

// --- Initialization ---
window.onload = () => {
    loadData();
};