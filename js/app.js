/**
 * Clean & Simple Dashboard Controller for Absensi Karyawan.
 * 3 focused tabs: Ringkasan, Per Karyawan, Perbandingan Bulan.
 */

(() => {
  const SAMPLE_FILES = [
    {
      path: 'data/laporan_rincian_harian_singlesheet_01_10_2026_31_10_2026.xlsx',
      name: 'laporan_rincian_harian_singlesheet_01_10_2026_31_10_2026.xlsx',
    },
    {
      path: 'data/laporan_rincian_harian_singlesheet_01_11_2026_30_11_2026.xlsx',
      name: 'laporan_rincian_harian_singlesheet_01_11_2026_30_11_2026.xlsx',
    },
  ];

  const state = {
    reportsByKey: {},
    activeMonthKey: null,
    report: null,
    activeTab: 'overview',
    // Overview
    ovDept: 'ALL',
    deptMetric: 'avgPct',
    ovEmpMode: 'chart', // 'chart' | 'table'
    ovEmpMetric: 'alpha_only',
    ovTblSearch: '',
    tblSortKey: 'alpha',
    tblSortDir: 'desc',
    // Per Employee
    selectedEmpKey: null,
    empSearch: '',
    empDept: 'ALL',
    empSort: 'alpha_desc',
    empSubTab: 'charts', // 'charts' | 'calendar' | 'daily'
    empSecondChart: 'clock', // 'clock' | 'late'
    hideSundays: true,
    // Monthly Comparison
    moKeyA: null,
    moKeyB: null,
    moDept: 'ALL',
    moDeptMetric: 'avgPct',
    moEmpMode: 'chart', // 'chart' | 'table'
    moDeltaMetric: 'diffPct',
    moDeltaFilter: 'CHANGED',
    moTblSearch: '',
  };

  /* ==================== HELPERS ==================== */

  function getSortedReports() {
    return Object.values(state.reportsByKey).sort((a, b) =>
      String(a.meta.monthKey).localeCompare(String(b.meta.monthKey))
    );
  }

  function empKey(e) {
    return `${e.id}__${e.nama}`;
  }

  function esc(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function initials(name) {
    const p = String(name || '').trim().split(/\s+/).filter(Boolean);
    if (!p.length) return '--';
    return p.length === 1 ? p[0].slice(0, 2).toUpperCase() : (p[0][0] + p[p.length - 1][0]).toUpperCase();
  }

  let toastTimer = null;
  function showToast(msg, type = 'info') {
    const el = document.getElementById('toast');
    if (!el) return;
    el.textContent = msg;
    el.className = `toast show ${type}`;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove('show'), 3200);
  }

  function kpiHtml(label, value, foot, badgeText = '', badgeColor = 'neutral') {
    const badge = badgeText ? `<span class="badge ${badgeColor}">${esc(badgeText)}</span>` : '';
    return `
      <div class="kpi-card">
        <div class="kpi-head">
          <span class="kpi-label">${esc(label)}</span>
          ${badge}
        </div>
        <div class="kpi-val">${esc(value)}</div>
        <div class="kpi-foot">${esc(foot)}</div>
      </div>
    `;
  }

  /* ==================== DATA LOADING ==================== */

  function registerReports(list, activateKey = null, silent = false) {
    list.forEach((rep) => {
      if (rep?.meta?.monthKey) state.reportsByKey[rep.meta.monthKey] = rep;
    });
    const sorted = getSortedReports();
    if (!sorted.length) return;

    if (sorted.length >= 2) {
      if (!state.moKeyA || !state.reportsByKey[state.moKeyA]) state.moKeyA = sorted[sorted.length - 2].meta.monthKey;
      if (!state.moKeyB || !state.reportsByKey[state.moKeyB] || state.moKeyB === state.moKeyA) {
        state.moKeyB = sorted[sorted.length - 1].meta.monthKey;
      }
    } else {
      state.moKeyA = sorted[0].meta.monthKey;
      state.moKeyB = sorted[0].meta.monthKey;
    }

    const targetKey = activateKey && state.reportsByKey[activateKey]
      ? activateKey
      : sorted[sorted.length - 1].meta.monthKey;

    document.getElementById('monthCountBadge').textContent = sorted.length;
    populateMonthSelectors();
    setActiveMonth(targetKey, true);
    renderActiveTab();

    if (!silent) {
      const latest = state.reportsByKey[targetKey];
      showToast(`Berhasil memuat ${latest.meta.monthFullLabel} (${latest.meta.totalEmployees} karyawan)`, 'success');
    }
  }

  function setActiveMonth(monthKey, skipRender = false) {
    const rep = state.reportsByKey[monthKey];
    if (!rep) return;

    const prevEmp = state.report && state.selectedEmpKey
      ? state.report.employees.find((e) => empKey(e) === state.selectedEmpKey)
      : null;

    state.activeMonthKey = monthKey;
    state.report = rep;

    if (prevEmp) {
      const same = rep.employees.find((e) => (prevEmp.id && e.id === prevEmp.id) || e.nama === prevEmp.nama);
      state.selectedEmpKey = same ? empKey(same) : null;
    }
    if (!state.selectedEmpKey) {
      const pick = rep.employees.find((e) => e.rekap.kehadiran > 0) || rep.employees[0];
      state.selectedEmpKey = pick ? empKey(pick) : null;
    }

    document.getElementById('empCountBadge').textContent = rep.meta.totalEmployees;
    document.getElementById('headerSub').textContent =
      `${rep.meta.totalWorkDays} hari kerja Sen–Sab (Minggu tidak dihitung)`;
    document.getElementById('activeMonthSelect').value = monthKey;

    populateDeptDropdowns();
    if (!skipRender) renderActiveTab();
  }

  function populateMonthSelectors() {
    const sorted = getSortedReports();
    const opts = sorted
      .map((r) => `<option value="${esc(r.meta.monthKey)}">${esc(r.meta.monthFullLabel)}</option>`)
      .join('');
    document.getElementById('activeMonthSelect').innerHTML = opts;
    document.getElementById('moSelectA').innerHTML = opts;
    document.getElementById('moSelectB').innerHTML = opts;
    if (state.moKeyA) document.getElementById('moSelectA').value = state.moKeyA;
    if (state.moKeyB) document.getElementById('moSelectB').value = state.moKeyB;
  }

  function populateDeptDropdowns() {
    const depts = state.report.meta.departments;
    const opts = `<option value="ALL">Semua Departemen</option>` +
      depts.map((d) => `<option value="${esc(d)}">${esc(d)}</option>`).join('');
    document.getElementById('ovDeptFilter').innerHTML = opts;
    document.getElementById('ovDeptFilter').value = state.ovDept;

    document.getElementById('empDeptFilter').innerHTML =
      `<option value="ALL">Semua Dept</option>` +
      depts.map((d) => `<option value="${esc(d)}">${esc(d)}</option>`).join('');
    document.getElementById('empDeptFilter').value = state.empDept;

    const allDepts = [...new Set(getSortedReports().flatMap((r) => r.meta.departments))].sort();
    document.getElementById('moDeptFilter').innerHTML =
      `<option value="ALL">Semua Departemen</option>` +
      allDepts.map((d) => `<option value="${esc(d)}">${esc(d)}</option>`).join('');
    document.getElementById('moDeptFilter').value = state.moDept;
  }

  async function loadInitialData() {
    if (window.location.protocol !== 'file:') {
      try {
        const loaded = [];
        for (const sf of SAMPLE_FILES) {
          const res = await fetch(sf.path);
          if (res.ok) {
            const buf = await res.arrayBuffer();
            loaded.push(AttendanceParser.parseArrayBuffer(buf, sf.name));
          }
        }
        if (loaded.length) {
          registerReports(loaded, loaded[loaded.length - 1].meta.monthKey, true);
          return;
        }
      } catch (err) {
        console.warn('Fetch xlsx fallback:', err);
      }
    }
    if (Array.isArray(window.DEFAULT_REPORTS_LIST) && window.DEFAULT_REPORTS_LIST.length) {
      registerReports(
        window.DEFAULT_REPORTS_LIST,
        window.DEFAULT_REPORTS_LIST[window.DEFAULT_REPORTS_LIST.length - 1].meta.monthKey,
        true
      );
    } else if (window.DEFAULT_REPORT_DATA) {
      registerReports([window.DEFAULT_REPORT_DATA], window.DEFAULT_REPORT_DATA.meta.monthKey, true);
    }
  }

  async function handleFilesImport(fileList) {
    const files = Array.from(fileList || []).filter((f) => /\.(xlsx|xls)$/i.test(f.name));
    if (!files.length) {
      showToast('File harus berformat .xlsx atau .xls', 'error');
      return;
    }
    const batch = [];
    for (const file of files) {
      try {
        const buf = await file.arrayBuffer();
        batch.push(AttendanceParser.parseArrayBuffer(buf, file.name));
      } catch (err) {
        showToast(`Gagal membaca ${file.name}: ${err.message}`, 'error');
      }
    }
    if (batch.length) {
      const sortedKeys = [...new Set([...Object.keys(state.reportsByKey), ...batch.map((b) => b.meta.monthKey)])].sort();
      if (sortedKeys.length >= 2) {
        state.moKeyA = sortedKeys[sortedKeys.length - 2];
        state.moKeyB = sortedKeys[sortedKeys.length - 1];
      }
      const latest = batch.sort((a, b) => a.meta.monthKey.localeCompare(b.meta.monthKey))[batch.length - 1];
      registerReports(batch, latest.meta.monthKey, false);
    }
  }

  /* ==================== NAVIGATION ==================== */

  function switchTab(tab) {
    state.activeTab = tab;
    document.querySelectorAll('.nav-btn').forEach((b) => b.classList.toggle('active', b.dataset.tab === tab));
    document.querySelectorAll('.view').forEach((v) => v.classList.toggle('active', v.id === `view-${tab}`));
    renderActiveTab();
  }

  function openEmployee(emp, monthKey = null) {
    if (monthKey && monthKey !== state.activeMonthKey) setActiveMonth(monthKey, true);
    state.selectedEmpKey = empKey(emp);
    switchTab('employee');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function renderActiveTab() {
    if (!state.report) return;
    if (state.activeTab === 'overview') renderOverview();
    else if (state.activeTab === 'employee') renderEmployeeView();
    else if (state.activeTab === 'monthly') renderMonthlyView();
  }

  /* ==================== TAB 1: RINGKASAN ==================== */

  function renderOverview() {
    const rep = state.report;
    const filtered = rep.employees.filter((e) => state.ovDept === 'ALL' || e.departemen === state.ovDept);
    const stats = AttendanceParser.computeAnalytics(filtered, rep.meta.dates);

    document.getElementById('ovTitle').textContent = `Ringkasan ${rep.meta.monthFullLabel}`;
    document.getElementById('ovSub').textContent =
      `Periode ${rep.meta.periode} • ${rep.meta.totalWorkDays} hari kerja Sen–Sab (${rep.meta.totalSundays} hari Minggu tidak dihitung)`;

    // Check previous month for inline KPI delta badge
    const sorted = getSortedReports();
    const curIdx = sorted.findIndex((r) => r.meta.monthKey === rep.meta.monthKey);
    const prevRep = curIdx > 0 ? sorted[curIdx - 1] : null;
    let pctBadge = '', pctColor = 'neutral', alphaBadge = '', alphaColor = 'neutral';
    if (prevRep) {
      const prevStats = AttendanceParser.computeAnalytics(
        prevRep.employees.filter((e) => state.ovDept === 'ALL' || e.departemen === state.ovDept),
        prevRep.meta.dates
      );
      const dPct = +(stats.avgAttendancePct - prevStats.avgAttendancePct).toFixed(1);
      pctBadge = `${dPct > 0 ? '▲ +' : dPct < 0 ? '▼ ' : ''}${dPct}% vs ${prevRep.meta.monthLabel.split(' ')[0]}`;
      pctColor = dPct >= 0 ? 'green' : 'red';

      const dAlpha = stats.totalAlphaDays - prevStats.totalAlphaDays;
      alphaBadge = `${dAlpha > 0 ? '+' : ''}${dAlpha} hr vs ${prevRep.meta.monthLabel.split(' ')[0]}`;
      alphaColor = dAlpha <= 0 ? 'green' : 'red';
    }

    const workHrs = (stats.totalWorkMin / 60).toLocaleString('id-ID', { maximumFractionDigits: 0 });
    const otHrs = (stats.totalOvertimeMin / 60).toLocaleString('id-ID', { maximumFractionDigits: 1 });

    document.getElementById('overviewKpis').innerHTML = [
      kpiHtml(
        'Rata-rata Kehadiran',
        `${stats.avgAttendancePct}%`,
        `${stats.totalHadirDays.toLocaleString('id-ID')} hari hadir (Sen–Sab)`,
        pctBadge,
        pctColor
      ),
      kpiHtml(
        'Total Alpha (1 Bulan)',
        `${stats.totalAlphaDays} hari`,
        `Rata-rata ${stats.avgAlphaPerEmp} hr/org • ${stats.zeroAlphaEmployees} org 0 Alpha`,
        alphaBadge,
        alphaColor
      ),
      kpiHtml(
        'Total Jam Kerja',
        `${workHrs} jam`,
        `Total lembur: ${otHrs} jam • Terlambat: ${stats.totalLateCount}x`,
        '',
        'blue'
      ),
      kpiHtml(
        'Jumlah Karyawan',
        `${stats.totalEmployees} org`,
        `${stats.activeEmployees} aktif masuk • ${stats.byDepartment.length} departemen`,
        `${rep.meta.totalWorkDays} hr kerja`,
        'blue'
      ),
    ].join('');

    DashboardCharts.renderDailyTrend(stats.dailyTrend);
    DashboardCharts.renderDepartmentChart(stats.byDepartment, state.deptMetric);

    // Unified Employee Chart / Table card
    const isChart = state.ovEmpMode === 'chart';
    document.getElementById('ovEmpChartPanel').style.display = isChart ? 'block' : 'none';
    document.getElementById('ovEmpTablePanel').style.display = isChart ? 'none' : 'block';
    document.getElementById('ovEmpMetricSelect').style.display = isChart ? 'inline-block' : 'none';
    document.getElementById('ovTblSearch').style.display = isChart ? 'none' : 'inline-block';

    const hasAlpha = filtered.filter((e) => e.rekap.alpha > 0).length;
    document.getElementById('ovEmpSubtitle').textContent =
      `${hasAlpha} karyawan pernah Alpha, ${stats.zeroAlphaEmployees} karyawan masuk penuh (0 Alpha) — klik nama untuk detail`;

    if (isChart) {
      DashboardCharts.renderOverviewEmployees(filtered, state.ovEmpMetric, (emp) => openEmployee(emp));
    } else {
      renderOverviewTable(filtered);
    }
  }

  function renderOverviewTable(employees) {
    const q = state.ovTblSearch.trim().toLowerCase();
    let list = employees.filter((e) =>
      !q || e.nama.toLowerCase().includes(q) || String(e.id).includes(q) || e.departemen.toLowerCase().includes(q)
    );
    const dir = state.tblSortDir === 'asc' ? 1 : -1;
    const k = state.tblSortKey;
    list.sort((a, b) => {
      if (k === 'nama' || k === 'departemen') return a[k].localeCompare(b[k]) * dir;
      return ((a.rekap[k] ?? 0) - (b.rekap[k] ?? 0)) * dir;
    });

    document.getElementById('allTableBody').innerHTML = list.map((e) => {
      const r = e.rekap;
      const aBadge = r.alpha === 0 ? 'green' : r.alpha <= 3 ? 'amber' : 'red';
      const datesText = e.alphaDates?.length
        ? e.alphaDates.slice(0, 4).map((d) => d.slice(0, 5)).join(', ') + (e.alphaDates.length > 4 ? ` (+${e.alphaDates.length - 4})` : '')
        : '-';
      return `
        <tr>
          <td><a class="link-emp" data-open-emp="${esc(empKey(e))}">${esc(e.nama)}</a></td>
          <td style="color:var(--text-muted);">${esc(e.departemen)}</td>
          <td class="num">${r.kehadiran}/${e.totalHariKerja}</td>
          <td class="num"><strong>${r.presentaseKehadiran}%</strong></td>
          <td class="num"><span class="badge ${aBadge}">${r.alpha} hari</span></td>
          <td style="color:var(--text-muted);font-size:12px;" title="${esc((e.alphaDates || []).join(', '))}">${esc(datesText)}</td>
          <td class="num">${esc(r.durasiKerjaStr)}</td>
          <td class="num">${esc(r.lemburStr)}</td>
          <td class="num">${r.terlambatCount}x</td>
        </tr>
      `;
    }).join('');
  }

  /* ==================== TAB 2: PER KARYAWAN ==================== */

  function getSidebarEmployees() {
    const q = state.empSearch.trim().toLowerCase();
    let list = state.report.employees.filter((e) => {
      if (state.empDept !== 'ALL' && e.departemen !== state.empDept) return false;
      if (q && !e.nama.toLowerCase().includes(q) && !String(e.id).includes(q) && !e.departemen.toLowerCase().includes(q)) return false;
      return true;
    });
    if (state.empSort === 'alpha_desc') list.sort((a, b) => b.rekap.alpha - a.rekap.alpha || a.nama.localeCompare(b.nama));
    else if (state.empSort === 'pct_desc') list.sort((a, b) => b.rekap.presentaseKehadiran - a.rekap.presentaseKehadiran);
    else if (state.empSort === 'overtime_desc') list.sort((a, b) => b.rekap.lemburMin - a.rekap.lemburMin);
    else list.sort((a, b) => a.nama.localeCompare(b.nama));
    return list;
  }

  function renderEmployeeView() {
    const list = getSidebarEmployees();
    let emp = state.report.employees.find((e) => empKey(e) === state.selectedEmpKey);
    if (!emp && list.length) {
      emp = list[0];
      state.selectedEmpKey = empKey(emp);
    }

    const listEl = document.getElementById('empListContainer');
    listEl.innerHTML = list.length
      ? list.map((e) => {
          const k = empKey(e);
          const active = emp && k === empKey(emp);
          const aColor = e.rekap.alpha === 0 ? 'green' : e.rekap.alpha <= 3 ? 'amber' : 'red';
          return `
            <button class="emp-row-btn ${active ? 'active' : ''}" data-emp-key="${esc(k)}">
              <div class="emp-row-main">
                <div class="emp-row-name">${esc(e.nama)}</div>
                <div class="emp-row-dept">${esc(e.departemen)}</div>
              </div>
              <div class="emp-row-right">
                <span class="badge ${aColor}">${e.rekap.alpha} Alpha</span>
                <div class="emp-row-pct">${e.rekap.presentaseKehadiran}%</div>
              </div>
            </button>
          `;
        }).join('')
      : `<div style="padding:20px;text-align:center;color:var(--text-muted);font-size:12.5px;">Tidak ditemukan</div>`;

    if (!emp) return;

    // Header
    document.getElementById('empAvatar').textContent = initials(emp.nama);
    document.getElementById('empName').textContent = emp.nama;
    document.getElementById('empMeta').textContent =
      `ID ${emp.id} • ${emp.departemen} • Shift ${emp.shifts.join(', ') || '-'} • ${state.report.meta.monthFullLabel}`;
    const mobName = document.getElementById('mobileEmpCurrentName');
    if (mobName) {
      mobName.textContent = `${emp.nama} (${emp.rekap.alpha} Alpha • ${emp.rekap.presentaseKehadiran}%)`;
    }

    // 4 Clean KPIs
    const r = emp.rekap;
    document.getElementById('empKpis').innerHTML = [
      kpiHtml(
        'Kehadiran (Sen–Sab)',
        `${r.presentaseKehadiran}%`,
        `Hadir ${r.kehadiran} dari ${emp.totalHariKerja} hari kerja`,
        r.presentaseKehadiran >= 80 ? 'Baik' : r.presentaseKehadiran >= 60 ? 'Cukup' : 'Perhatian',
        r.presentaseKehadiran >= 80 ? 'green' : r.presentaseKehadiran >= 60 ? 'amber' : 'red'
      ),
      kpiHtml(
        'Tidak Masuk / Alpha',
        `${r.alpha} hari`,
        `${emp.totalMinggu} hari Minggu tidak dihitung`,
        r.alpha === 0 ? 'Sempurna' : `${r.alpha}x`,
        r.alpha === 0 ? 'green' : r.alpha <= 3 ? 'amber' : 'red'
      ),
      kpiHtml(
        'Jam Kerja & Lembur',
        `${r.durasiKerjaStr} jam`,
        `Lembur: ${r.lemburStr} jam • Rata-rata ${AttendanceParser.formatMinutes(emp.avgDurasiHadirMin)}/hari`,
        '',
        'blue'
      ),
      kpiHtml(
        'Terlambat & Tdk Absen',
        `${r.terlambatCount}x telat`,
        `Durasi ${r.terlambatStr} • Tdk absen M:${r.tidakAbsenMasuk} K:${r.tidakAbsenKeluar}`,
        `On-time ${emp.onTimeRate}%`,
        r.terlambatCount === 0 ? 'green' : 'amber'
      ),
    ].join('');

    // Alpha dates strip
    const strip = document.getElementById('empAlphaStrip');
    const alphaDays = (emp.workDays || emp.days.filter((d) => !d.isSunday)).filter((d) => d.statusCode === 'alpha');
    if (!alphaDays.length) {
      strip.className = 'info-strip green';
      strip.innerHTML = `<strong>0 Hari Alpha</strong> — Masuk penuh pada seluruh ${emp.totalHariKerja} hari kerja ${state.report.meta.monthFullLabel} (Senin–Sabtu).`;
    } else {
      strip.className = 'info-strip red';
      strip.innerHTML = `
        <div><strong>${alphaDays.length} Hari Alpha (Tanpa Minggu):</strong></div>
        <div class="date-chips">${alphaDays.map((d) => `<span class="date-chip">${esc(d.tanggal.slice(0, 5))} (${esc(d.hariShort)})</span>`).join('')}</div>
      `;
    }

    // Sub-panels
    document.querySelectorAll('.subpanel').forEach((p) => p.classList.toggle('active', p.id === `empSub-${state.empSubTab}`));

    if (state.empSubTab === 'charts') {
      renderEmpMonthlyTrend(emp);
      DashboardCharts.renderEmpDailyWork(emp);
      document.getElementById('empSecondChartTitle').textContent =
        state.empSecondChart === 'clock' ? 'Jam Masuk & Pulang' : 'Keterlambatan & Pulang Awal';
      document.getElementById('empSecondChartSub').textContent =
        state.empSecondChart === 'clock' ? 'Pola waktu absen harian (Sen–Sab)' : 'Menit terlambat & pulang lebih cepat';
      DashboardCharts.renderEmpSecondChart(emp, state.empSecondChart);
    } else if (state.empSubTab === 'calendar') {
      renderEmployeeCalendar(emp);
    } else if (state.empSubTab === 'daily') {
      renderEmployeeDailyTable(emp);
    }

    const activeBtn = listEl.querySelector('.emp-row-btn.active');
    if (activeBtn) activeBtn.scrollIntoView({ block: 'nearest' });
  }

  function renderEmpMonthlyTrend(emp) {
    const card = document.getElementById('empMonthlyCard');
    const sorted = getSortedReports();
    if (sorted.length < 2) {
      card.style.display = 'none';
      return;
    }
    const history = [];
    sorted.forEach((rep) => {
      const f = rep.employees.find((e) => (emp.id && e.id === emp.id) || e.nama === emp.nama);
      if (f) {
        history.push({
          monthLabel: rep.meta.monthLabel,
          monthFullLabel: rep.meta.monthFullLabel,
          kehadiran: f.rekap.kehadiran,
          totalHariKerja: f.totalHariKerja,
          presentaseKehadiran: f.rekap.presentaseKehadiran,
          alpha: f.rekap.alpha,
          durasiKerjaStr: f.rekap.durasiKerjaStr,
        });
      }
    });
    if (history.length < 2) {
      card.style.display = 'none';
      return;
    }

    card.style.display = 'block';
    const prev = history[history.length - 2];
    const curr = history[history.length - 1];
    const dPct = +(curr.presentaseKehadiran - prev.presentaseKehadiran).toFixed(1);
    const dAlpha = curr.alpha - prev.alpha;

    document.getElementById('empTrendText').textContent =
      `${prev.monthLabel} (${prev.presentaseKehadiran}%, ${prev.alpha} Alpha) → ${curr.monthLabel} (${curr.presentaseKehadiran}%, ${curr.alpha} Alpha)`;

    const badge = document.getElementById('empTrendBadge');
    if (dPct > 0.5) {
      badge.className = 'badge green';
      badge.textContent = `▲ Meningkat +${dPct}% (Alpha ${dAlpha > 0 ? '+' : ''}${dAlpha} hr)`;
    } else if (dPct < -0.5) {
      badge.className = 'badge red';
      badge.textContent = `▼ Menurun ${dPct}% (Alpha ${dAlpha > 0 ? '+' : ''}${dAlpha} hr)`;
    } else {
      badge.className = 'badge neutral';
      badge.textContent = `= Stabil (${dPct >= 0 ? '+' : ''}${dPct}%)`;
    }

    DashboardCharts.renderEmpMonthlyHistory(history);
  }

  function renderEmployeeCalendar(emp) {
    const grid = document.getElementById('empCalendarGrid');
    let html = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min'].map((d) => `<div class="cal-dow">${d}</div>`).join('');
    if (!emp.days.length) { grid.innerHTML = html; return; }

    const [dd, mm, yyyy] = emp.days[0].tanggal.split('/').map(Number);
    const offset = (new Date(yyyy, mm - 1, dd).getDay() + 6) % 7;
    for (let i = 0; i < offset; i++) html += `<div class="cal-cell empty"></div>`;

    emp.days.forEach((d) => {
      if (d.isSunday) {
        html += `<div class="cal-cell st-minggu"><div class="cal-top"><span>${d.dayNum}</span><span>Min</span></div><div class="cal-mid" style="color:var(--text-muted);font-weight:500;">Tdk dihitung</div><div class="cal-bot">Libur</div></div>`;
        return;
      }
      const mid = d.absensiMasuk === '-' && d.absensiPulang === '-' ? d.statusLabel : `${d.absensiMasuk}–${d.absensiPulang}`;
      const bot = d.durasiKerjaMin > 0 ? `${d.durasiKerjaStr} jam` : '-';
      html += `<div class="cal-cell st-${d.statusCode}"><div class="cal-top"><span>${d.dayNum}</span><span style="font-size:10px;color:var(--text-muted);">${esc(d.shift)}</span></div><div class="cal-mid">${esc(mid)}</div><div class="cal-bot">${esc(bot)}</div></div>`;
    });
    grid.innerHTML = html;
  }

  function renderEmployeeDailyTable(emp) {
    const rows = state.hideSundays ? emp.days.filter((d) => !d.isSunday) : emp.days;
    const statusColor = (c) => (c === 'hadir' ? 'green' : c === 'alpha' ? 'red' : c === 'terlambat' ? 'amber' : c === 'minggu' ? 'neutral' : 'blue');

    document.getElementById('empDailyTableBody').innerHTML = rows.map((d) => {
      const ot = d.lemburTotalMin > 0 ? AttendanceParser.formatMinutes(d.lemburTotalMin, 'colon') : '-';
      return `
        <tr style="${d.isSunday ? 'opacity:0.6;' : ''}">
          <td><strong>${esc(d.tanggal)}</strong></td>
          <td>${esc(d.hari)}</td>
          <td style="color:var(--text-muted);">${esc(d.shift)}</td>
          <td>${esc(d.absensiMasuk)}</td>
          <td>${esc(d.absensiPulang)}</td>
          <td style="${d.terlambatMin > 0 ? 'color:var(--amber);font-weight:600;' : 'color:var(--text-muted);'}">${esc(d.terlambatStr)}</td>
          <td style="${d.lemburTotalMin > 0 ? 'color:#7c3aed;font-weight:600;' : 'color:var(--text-muted);'}">${esc(ot)}</td>
          <td class="num"><strong>${esc(d.durasiKerjaStr)}</strong></td>
          <td><span class="badge ${statusColor(d.statusCode)}">${esc(d.statusLabel)}</span></td>
        </tr>
      `;
    }).join('');
  }

  /* ==================== TAB 3: PERBANDINGAN BULAN ==================== */

  function renderMonthlyView() {
    const sorted = getSortedReports();
    const empty = document.getElementById('monthlyEmptyState');
    const content = document.getElementById('monthlyContent');

    if (sorted.length < 2) {
      empty.style.display = 'block';
      content.style.display = 'none';
      return;
    }
    empty.style.display = 'none';
    content.style.display = 'block';

    const repA = state.reportsByKey[state.moKeyA] || sorted[sorted.length - 2];
    const repB = state.reportsByKey[state.moKeyB] || sorted[sorted.length - 1];
    const comp = AttendanceParser.computeMonthComparison(repA, repB, state.moDept);
    const s = comp.summary;
    const sign = (v) => (v > 0 ? '+' : '');

    document.getElementById('moSubTitle').textContent =
      `${comp.metaA.monthFullLabel} (${comp.metaA.totalWorkDays} hr) → ${comp.metaB.monthFullLabel} (${comp.metaB.totalWorkDays} hr) • Minggu tidak dihitung`;

    document.getElementById('monthlyKpis').innerHTML = [
      kpiHtml(
        'Rata-rata Kehadiran',
        `${comp.statsA.avgAttendancePct}% → ${comp.statsB.avgAttendancePct}%`,
        `${comp.metaA.monthLabel} ke ${comp.metaB.monthLabel}`,
        `${s.diffAvgPct > 0 ? '▲ +' : s.diffAvgPct < 0 ? '▼ ' : ''}${s.diffAvgPct}%`,
        s.diffAvgPct >= 0 ? 'green' : 'red'
      ),
      kpiHtml(
        'Total Alpha (Tanpa Minggu)',
        `${comp.statsA.totalAlphaDays} → ${comp.statsB.totalAlphaDays} hr`,
        `Karyawan 0 Alpha: ${comp.statsA.zeroAlphaEmployees} → ${comp.statsB.zeroAlphaEmployees} org`,
        `${sign(s.diffTotalAlpha)}${s.diffTotalAlpha} hr`,
        s.diffTotalAlpha <= 0 ? 'green' : 'red'
      ),
      kpiHtml(
        'Karyawan Meningkat',
        `${s.improvedCount} org`,
        `Persentase kehadiran naik di ${comp.metaB.monthLabel}`,
        '▲ Naik',
        'green'
      ),
      kpiHtml(
        'Karyawan Menurun',
        `${s.declinedCount} org`,
        `Stabil: ${s.stableCount} karyawan`,
        '▼ Turun',
        'red'
      ),
    ].join('');

    const summaries = sorted.map((rep) => {
      const st = AttendanceParser.computeAnalytics(
        rep.employees.filter((e) => state.moDept === 'ALL' || e.departemen === state.moDept),
        rep.meta.dates
      );
      return {
        label: rep.meta.monthLabel,
        avgAttendancePct: st.avgAttendancePct,
        totalAlphaDays: st.totalAlphaDays,
      };
    });

    document.getElementById('moDeptSub').textContent = `${comp.metaA.monthLabel} vs ${comp.metaB.monthLabel}`;
    DashboardCharts.renderMonthlyCompanyTrend(summaries);
    DashboardCharts.renderMonthlyDeptComparison(comp, state.moDeptMetric);

    // Unified Employee Delta Chart / Table
    const isChart = state.moEmpMode === 'chart';
    document.getElementById('moEmpChartPanel').style.display = isChart ? 'block' : 'none';
    document.getElementById('moEmpTablePanel').style.display = isChart ? 'none' : 'block';
    document.getElementById('moDeltaMetricSelect').style.display = isChart ? 'inline-block' : 'none';
    document.getElementById('moTblSearch').style.display = isChart ? 'none' : 'inline-block';

    document.getElementById('moDeltaSub').textContent =
      `${s.improvedCount} Meningkat (▲) • ${s.declinedCount} Menurun (▼) • ${s.stableCount} Stabil — klik karyawan untuk detail`;

    if (isChart) {
      DashboardCharts.renderMonthlyEmployeeDelta(comp, state.moDeltaMetric, state.moDeltaFilter, (item) => {
        if (item.empB) openEmployee(item.empB, repB.meta.monthKey);
        else if (item.empA) openEmployee(item.empA, repA.meta.monthKey);
      });
    } else {
      renderMonthlyTable(comp, repB.meta.monthKey);
    }
  }

  function renderMonthlyTable(comp, targetMonthKey) {
    document.getElementById('moThPctA').textContent = `${comp.metaA.monthLabel} %`;
    document.getElementById('moThPctB').textContent = `${comp.metaB.monthLabel} %`;
    document.getElementById('moThAlphaA').textContent = `Alpha ${comp.metaA.monthLabel}`;
    document.getElementById('moThAlphaB').textContent = `Alpha ${comp.metaB.monthLabel}`;

    const q = state.moTblSearch.trim().toLowerCase();
    let list = comp.employeeDiffs.filter((d) => {
      if (state.moDeltaFilter === 'IMPROVED' && d.trend !== 'up') return false;
      if (state.moDeltaFilter === 'DECLINED' && d.trend !== 'down') return false;
      if (state.moDeltaFilter === 'CHANGED' && d.trend === 'stable') return false;
      if (q && !d.nama.toLowerCase().includes(q) && !d.departemen.toLowerCase().includes(q)) return false;
      return true;
    }).sort((a, b) => (b.diffPct ?? -999) - (a.diffPct ?? -999));

    document.getElementById('moTableBody').innerHTML = list.map((d) => {
      const sp = d.diffPct > 0 ? '+' : '';
      const sa = d.diffAlpha > 0 ? '+' : '';
      const bCls = d.trend === 'up' ? 'green' : d.trend === 'down' ? 'red' : 'neutral';
      const bTxt = d.trend === 'up' ? '▲ Meningkat' : d.trend === 'down' ? '▼ Menurun' : '= Stabil';
      const ref = d.empB || d.empA;
      return `
        <tr>
          <td><a class="link-emp" data-open-mo-emp="${esc(empKey(ref))}" data-mo-key="${esc(targetMonthKey)}">${esc(d.nama)}</a></td>
          <td style="color:var(--text-muted);">${esc(d.departemen)}</td>
          <td class="num">${d.pctA ?? '-'}%</td>
          <td class="num"><strong>${d.pctB ?? '-'}%</strong></td>
          <td class="num" style="font-weight:700;color:${d.diffPct > 0.5 ? 'var(--green)' : d.diffPct < -0.5 ? 'var(--red)' : 'var(--text-muted)'};">${sp}${d.diffPct ?? '-'}%</td>
          <td class="num">${d.alphaA ?? '-'} hr</td>
          <td class="num"><strong>${d.alphaB ?? '-'} hr</strong></td>
          <td class="num" style="font-weight:700;color:${d.diffAlpha < 0 ? 'var(--green)' : d.diffAlpha > 0 ? 'var(--red)' : 'var(--text-muted)'};">${sa}${d.diffAlpha ?? '-'} hr</td>
          <td><span class="badge ${bCls}">${bTxt}</span></td>
        </tr>
      `;
    }).join('');
  }

  /* ==================== CSV EXPORTS ==================== */

  function downloadCsv(filename, header, rows) {
    const csv = '\uFEFF' + [header.join(','), ...rows.map((r) => r.map((v) => `"${String(v ?? '').replace(/"/g, '""')}"`).join(','))].join('\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
    showToast(`File ${filename} berhasil diunduh`, 'success');
  }

  function exportSummaryCsv() {
    const list = state.report.employees.filter((e) => state.ovDept === 'ALL' || e.departemen === state.ovDept);
    downloadCsv(
      `rekap_${state.report.meta.monthKey}.csv`,
      ['ID', 'Nama', 'Departemen', 'Hari Kerja', 'Hadir', 'Kehadiran %', 'Alpha (Tanpa Minggu)', 'Tanggal Alpha', 'Jam Kerja', 'Lembur', 'Terlambat'],
      list.map((e) => [
        e.id, e.nama, e.departemen, e.totalHariKerja, e.rekap.kehadiran, e.rekap.presentaseKehadiran,
        e.rekap.alpha, (e.alphaDates || []).join('; '), e.rekap.durasiKerjaStr, e.rekap.lemburStr, e.rekap.terlambatCount,
      ])
    );
  }

  function exportMonthlyCsv() {
    const sorted = getSortedReports();
    if (sorted.length < 2) return;
    const repA = state.reportsByKey[state.moKeyA] || sorted[sorted.length - 2];
    const repB = state.reportsByKey[state.moKeyB] || sorted[sorted.length - 1];
    const comp = AttendanceParser.computeMonthComparison(repA, repB, state.moDept);
    downloadCsv(
      `perbandingan_${comp.metaA.monthKey}_vs_${comp.metaB.monthKey}.csv`,
      ['ID', 'Nama', 'Departemen', `${comp.metaA.monthLabel} %`, `${comp.metaB.monthLabel} %`, 'Selisih %', `Alpha ${comp.metaA.monthLabel}`, `Alpha ${comp.metaB.monthLabel}`, 'Selisih Alpha', 'Tren'],
      comp.employeeDiffs.map((d) => [
        d.id, d.nama, d.departemen, d.pctA, d.pctB, d.diffPct, d.alphaA, d.alphaB, d.diffAlpha,
        d.trend === 'up' ? 'Meningkat' : d.trend === 'down' ? 'Menurun' : 'Stabil',
      ])
    );
  }

  /* ==================== EVENTS ==================== */

  function bindEvents() {
    // Main tabs
    document.querySelectorAll('.nav-btn').forEach((btn) =>
      btn.addEventListener('click', () => switchTab(btn.dataset.tab))
    );

    // Month switcher & Import
    document.getElementById('activeMonthSelect').addEventListener('change', (e) => setActiveMonth(e.target.value));
    const fileInput = document.getElementById('excelFileInput');
    document.getElementById('btnImportExcel').addEventListener('click', () => fileInput.click());
    fileInput.addEventListener('change', (e) => {
      if (e.target.files?.length) { handleFilesImport(e.target.files); e.target.value = ''; }
    });

    // Global Drag & Drop
    let dragN = 0;
    const overlay = document.getElementById('dropOverlay');
    window.addEventListener('dragenter', (e) => { e.preventDefault(); dragN++; overlay.classList.add('show'); });
    window.addEventListener('dragover', (e) => e.preventDefault());
    window.addEventListener('dragleave', () => { dragN = Math.max(0, dragN - 1); if (!dragN) overlay.classList.remove('show'); });
    window.addEventListener('drop', (e) => {
      e.preventDefault(); dragN = 0; overlay.classList.remove('show');
      if (e.dataTransfer.files?.length) handleFilesImport(e.dataTransfer.files);
    });

    // Overview controls
    document.getElementById('ovDeptFilter').addEventListener('change', (e) => { state.ovDept = e.target.value; renderOverview(); });
    document.getElementById('btnExportCsv').addEventListener('click', exportSummaryCsv);
    document.getElementById('deptMetricSeg').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-dept-metric]');
      if (!btn) return;
      state.deptMetric = btn.dataset.deptMetric;
      document.querySelectorAll('#deptMetricSeg .seg-btn').forEach((b) => b.classList.toggle('active', b === btn));
      renderOverview();
    });
    document.getElementById('ovEmpModeSeg').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-ov-mode]');
      if (!btn) return;
      state.ovEmpMode = btn.dataset.ovMode;
      document.querySelectorAll('#ovEmpModeSeg .seg-btn').forEach((b) => b.classList.toggle('active', b === btn));
      renderOverview();
    });
    document.getElementById('ovEmpMetricSelect').addEventListener('change', (e) => { state.ovEmpMetric = e.target.value; renderOverview(); });
    document.getElementById('ovTblSearch').addEventListener('input', (e) => { state.ovTblSearch = e.target.value; renderOverview(); });
    document.querySelectorAll('#allEmployeesTable th.sortable').forEach((th) => {
      th.addEventListener('click', () => {
        const k = th.dataset.sort;
        if (state.tblSortKey === k) state.tblSortDir = state.tblSortDir === 'asc' ? 'desc' : 'asc';
        else { state.tblSortKey = k; state.tblSortDir = k === 'nama' || k === 'departemen' ? 'asc' : 'desc'; }
        renderOverview();
      });
    });
    document.getElementById('allTableBody').addEventListener('click', (e) => {
      const a = e.target.closest('[data-open-emp]');
      if (!a) return;
      const emp = state.report.employees.find((x) => empKey(x) === a.dataset.openEmp);
      if (emp) openEmployee(emp);
    });

    // Per Employee controls
    const setMobileSidebarOpen = (open) => {
      const sbEl = document.getElementById('empSidebar');
      const togBtn = document.getElementById('btnMobileEmpToggle');
      const togLbl = document.getElementById('mobileEmpToggleLabel');
      if (!sbEl || !togBtn || !togLbl) return;
      sbEl.classList.toggle('mobile-open', open);
      togBtn.setAttribute('aria-expanded', String(open));
      togLbl.textContent = open ? 'Tutup ▲' : 'Ganti ▼';
    };

    document.getElementById('btnMobileEmpToggle').addEventListener('click', () => {
      const sbEl = document.getElementById('empSidebar');
      setMobileSidebarOpen(!sbEl.classList.contains('mobile-open'));
    });

    document.getElementById('empSearchInput').addEventListener('input', (e) => { state.empSearch = e.target.value; renderEmployeeView(); });
    document.getElementById('empDeptFilter').addEventListener('change', (e) => { state.empDept = e.target.value; renderEmployeeView(); });
    document.getElementById('empSortSelect').addEventListener('change', (e) => { state.empSort = e.target.value; renderEmployeeView(); });
    document.getElementById('empListContainer').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-emp-key]');
      if (!btn) return;
      state.selectedEmpKey = btn.dataset.empKey;
      setMobileSidebarOpen(false);
      renderEmployeeView();
    });
    document.getElementById('btnPrevEmp').addEventListener('click', () => {
      const list = getSidebarEmployees();
      if (!list.length) return;
      const idx = list.findIndex((e) => empKey(e) === state.selectedEmpKey);
      state.selectedEmpKey = empKey(list[idx <= 0 ? list.length - 1 : idx - 1]);
      renderEmployeeView();
    });
    document.getElementById('btnNextEmp').addEventListener('click', () => {
      const list = getSidebarEmployees();
      if (!list.length) return;
      const idx = list.findIndex((e) => empKey(e) === state.selectedEmpKey);
      state.selectedEmpKey = empKey(list[idx === -1 || idx >= list.length - 1 ? 0 : idx + 1]);
      renderEmployeeView();
    });
    document.getElementById('btnPrintEmp').addEventListener('click', () => window.print());
    document.getElementById('empSubTabSeg').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-emp-sub]');
      if (!btn) return;
      state.empSubTab = btn.dataset.empSub;
      document.querySelectorAll('#empSubTabSeg .seg-btn').forEach((b) => b.classList.toggle('active', b === btn));
      renderEmployeeView();
    });
    document.getElementById('empSecondChartSeg').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-sec-chart]');
      if (!btn) return;
      state.empSecondChart = btn.dataset.secChart;
      document.querySelectorAll('#empSecondChartSeg .seg-btn').forEach((b) => b.classList.toggle('active', b === btn));
      renderEmployeeView();
    });
    document.getElementById('toggleHideSundays').addEventListener('change', (e) => {
      state.hideSundays = e.target.checked;
      renderEmployeeView();
    });

    // Monthly Comparison controls
    document.getElementById('moSelectA').addEventListener('change', (e) => { state.moKeyA = e.target.value; renderMonthlyView(); });
    document.getElementById('moSelectB').addEventListener('change', (e) => { state.moKeyB = e.target.value; renderMonthlyView(); });
    document.getElementById('moDeptFilter').addEventListener('change', (e) => { state.moDept = e.target.value; renderMonthlyView(); });
    document.getElementById('btnExportMonthlyCsv').addEventListener('click', exportMonthlyCsv);
    document.getElementById('moDeptMetricSeg').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-mo-dept]');
      if (!btn) return;
      state.moDeptMetric = btn.dataset.moDept;
      document.querySelectorAll('#moDeptMetricSeg .seg-btn').forEach((b) => b.classList.toggle('active', b === btn));
      renderMonthlyView();
    });
    document.getElementById('moEmpModeSeg').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-mo-mode]');
      if (!btn) return;
      state.moEmpMode = btn.dataset.moMode;
      document.querySelectorAll('#moEmpModeSeg .seg-btn').forEach((b) => b.classList.toggle('active', b === btn));
      renderMonthlyView();
    });
    document.getElementById('moDeltaMetricSelect').addEventListener('change', (e) => { state.moDeltaMetric = e.target.value; renderMonthlyView(); });
    document.getElementById('moDeltaFilterSelect').addEventListener('change', (e) => { state.moDeltaFilter = e.target.value; renderMonthlyView(); });
    document.getElementById('moTblSearch').addEventListener('input', (e) => { state.moTblSearch = e.target.value; renderMonthlyView(); });
    document.getElementById('moTableBody').addEventListener('click', (e) => {
      const a = e.target.closest('[data-open-mo-emp]');
      if (!a) return;
      const rep = state.reportsByKey[a.dataset.moKey] || state.report;
      const emp = rep.employees.find((x) => empKey(x) === a.dataset.openMoEmp);
      if (emp) openEmployee(emp, rep.meta.monthKey);
    });
    // Re-fit responsive chart scroll widths only when viewport width actually changes (e.g., phone rotation)
    let resizeTimer = null;
    let lastWidth = window.innerWidth;
    window.addEventListener('resize', () => {
      if (window.innerWidth === lastWidth) return;
      lastWidth = window.innerWidth;
      clearTimeout(resizeTimer);
      resizeTimer = setTimeout(() => renderActiveTab(), 220);
    });
  }

  document.addEventListener('DOMContentLoaded', () => {
    bindEvents();
    loadInitialData();
  });
})();
