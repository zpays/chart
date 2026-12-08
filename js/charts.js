/**
 * Clean & Minimalist Chart.js Module for Absensi Karyawan.
 */

const DashboardCharts = (() => {
  const instances = {};

  const C = {
    blue: '#2563eb',
    blueSoft: 'rgba(37, 99, 235, 0.85)',
    green: '#16a34a',
    greenSoft: 'rgba(22, 163, 74, 0.82)',
    amber: '#d97706',
    amberSoft: 'rgba(217, 119, 6, 0.82)',
    red: '#dc2626',
    redSoft: 'rgba(220, 38, 38, 0.8)',
    redMuted: 'rgba(220, 38, 38, 0.28)',
    violet: '#7c3aed',
    slate: '#94a3b8',
    slateSoft: 'rgba(148, 163, 184, 0.6)',
    grid: '#f1f5f9',
  };

  if (typeof Chart !== 'undefined') {
    Chart.defaults.font.family = "'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif";
    Chart.defaults.font.size = 12;
    Chart.defaults.color = '#6b7280';
    Chart.defaults.plugins.tooltip.backgroundColor = '#111827';
    Chart.defaults.plugins.tooltip.padding = 10;
    Chart.defaults.plugins.tooltip.cornerRadius = 8;
    Chart.defaults.plugins.tooltip.titleFont = { weight: '700', size: 12 };
    Chart.defaults.plugins.tooltip.bodyFont = { size: 12 };
  }

  function mount(id, config) {
    if (instances[id]) {
      instances[id].destroy();
      delete instances[id];
    }
    const el = document.getElementById(id);
    if (!el) return null;
    instances[id] = new Chart(el.getContext('2d'), config);
    return instances[id];
  }

  function decToClock(val) {
    if (val === null || val === undefined || Number.isNaN(val)) return '-';
    const norm = ((val % 24) + 24) % 24;
    const h = Math.floor(norm);
    const m = Math.round((norm - h) * 60);
    return `${String(m === 60 ? (h + 1) % 24 : h).padStart(2, '0')}:${String(m === 60 ? 0 : m).padStart(2, '0')}`;
  }

  function shortLabel(text, maxLen = 13) {
    const s = String(text || '').trim();
    return s.length > maxLen ? s.slice(0, maxLen - 1) + '…' : s;
  }

  function isMobile() {
    return typeof window !== 'undefined' && window.innerWidth <= 640;
  }

  function setHorizontalScrollWidth(containerId, itemCount, pxPerItem = 52) {
    const el = document.getElementById(containerId);
    if (!el) return;
    const perItem = isMobile() ? Math.max(34, Math.round(pxPerItem * 0.78)) : pxPerItem;
    const avail = (el.parentElement && el.parentElement.clientWidth) || (isMobile() ? 330 : 600);
    const minPx = itemCount * perItem;
    el.style.width = minPx > avail ? `${minPx}px` : '100%';
    el.style.minWidth = '100%';
  }

  /**
   * Factory for Chart.js v4 value-label plugin.
   * Keeps callbacks in closure (outside options.plugins) so Chart.js v4's
   * scriptable option Proxy never invokes them with a context object.
   */
  function createValueLabelPlugin({ formatter, color, font, hideZero = false } = {}) {
    return {
      id: 'barValueLabel',
      afterDatasetsDraw(chart) {
        const { ctx } = chart;
        ctx.save();
        ctx.font = font || "700 11px 'Inter', -apple-system, BlinkMacSystemFont, sans-serif";
        ctx.textAlign = 'center';

        chart.data.datasets.forEach((dataset, dsIdx) => {
          if (dataset.type && dataset.type !== 'bar') return;
          const meta = chart.getDatasetMeta(dsIdx);
          if (!meta || meta.hidden) return;

          meta.data.forEach((bar, i) => {
            const val = dataset.data[i];
            if (val === null || val === undefined || Number.isNaN(val)) return;
            if (hideZero && val === 0) return;

            const text = formatter ? formatter(val, i, dsIdx) : String(val);
            const isNeg = val < 0;
            ctx.fillStyle = typeof color === 'function' ? color(val, dsIdx) : (color || '#374151');
            ctx.textBaseline = isNeg ? 'top' : 'bottom';
            const yPos = isNeg ? bar.y + 4 : bar.y - 4;
            ctx.fillText(text, bar.x, yPos);
          });
        });
        ctx.restore();
      },
    };
  }

  /* ==================== TAB 1: OVERVIEW ==================== */

  function renderDailyTrend(dailyTrend) {
    setHorizontalScrollWidth('dailyTrendContainer', dailyTrend.length, 28);
    const labels = dailyTrend.map((d) => `${String(d.dayNum).padStart(2, '0')} ${d.hariShort}`);
    return mount('chartDailyTrend', {
      type: 'bar',
      data: {
        labels,
        datasets: [
          {
            type: 'line',
            label: 'Kehadiran (%)',
            data: dailyTrend.map((d) => d.pctHadir),
            borderColor: C.blue,
            backgroundColor: C.blue,
            borderWidth: 2.2,
            pointRadius: 2.5,
            tension: 0.25,
            yAxisID: 'yPct',
            order: 0,
          },
          {
            label: 'Hadir',
            data: dailyTrend.map((d) => d.totalMasuk),
            backgroundColor: C.greenSoft,
            borderRadius: 4,
            stack: 's',
            yAxisID: 'yCnt',
          },
          {
            label: 'Alpha',
            data: dailyTrend.map((d) => d.alpha),
            backgroundColor: C.redMuted,
            borderRadius: 4,
            stack: 's',
            yAxisID: 'yCnt',
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: { mode: 'index', intersect: false },
        plugins: {
          legend: { position: 'top', align: 'end', labels: { usePointStyle: true, boxWidth: 7, padding: 12 } },
          tooltip: {
            callbacks: {
              title: (items) => {
                const d = dailyTrend[items[0].dataIndex];
                return `${d.tanggal} (${d.hari})`;
              },
              label: (ctx) => ctx.dataset.yAxisID === 'yPct'
                ? ` Kehadiran: ${ctx.parsed.y}%`
                : ` ${ctx.dataset.label}: ${ctx.parsed.y} org`,
            },
          },
        },
        scales: {
          x: { stacked: true, grid: { display: false }, ticks: { maxRotation: 45, minRotation: 45, font: { size: 10.5 } } },
          yCnt: { stacked: true, position: 'left', beginAtZero: true, grid: { color: C.grid } },
          yPct: { position: 'right', min: 0, max: 100, grid: { drawOnChartArea: false }, ticks: { callback: (v) => `${v}%` } },
        },
      },
    });
  }

  function renderDepartmentChart(byDepartment, metric = 'avgPct') {
    const cfgMap = {
      avgPct: { unit: '%', color: C.blue, max: 112 },
      alpha: { unit: ' hr', color: C.redSoft, max: undefined },
      overtimeHours: { unit: ' j', color: C.violet, max: undefined },
    };
    const cfg = cfgMap[metric] || cfgMap.avgPct;
    const sorted = [...byDepartment].sort((a, b) => b[metric] - a[metric]);
    setHorizontalScrollWidth('deptChartContainer', sorted.length, 62);

    return mount('chartDepartment', {
      type: 'bar',
      plugins: [createValueLabelPlugin({ formatter: (v) => `${v}${metric === 'avgPct' ? '%' : ''}` })],
      data: {
        labels: sorted.map((d) => shortLabel(d.departemen, 12)),
        datasets: [
          {
            data: sorted.map((d) => d[metric]),
            backgroundColor: sorted.map((d) => {
              if (metric === 'avgPct') return d.avgPct >= 80 ? C.greenSoft : d.avgPct >= 60 ? C.blueSoft : C.amberSoft;
              return cfg.color;
            }),
            borderRadius: 6,
            maxBarThickness: 34,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        layout: { padding: { top: 20 } },
        plugins: {
          legend: { display: false },
          tooltip: {
            callbacks: {
              title: (items) => {
                const d = sorted[items[0].dataIndex];
                return `${d.departemen} (${d.count} org)`;
              },
              label: (ctx) => {
                const d = sorted[ctx.dataIndex];
                return [` ${ctx.parsed.y}${cfg.unit}`, ` Hadir: ${d.avgPct}% • Alpha: ${d.alpha} hr`];
              },
            },
          },
        },
        scales: {
          x: {
            grid: { display: false },
            ticks: { maxRotation: 35, minRotation: 25, font: { size: 10.5, weight: '600' } },
          },
          y: {
            beginAtZero: true,
            max: cfg.max,
            grid: { color: C.grid },
            ticks: { callback: (v) => (v <= 100 || metric !== 'avgPct' ? `${v}${metric === 'avgPct' ? '%' : ''}` : '') },
          },
        },
      },
    });
  }

  function renderOverviewEmployees(employees, metric = 'alpha_only', onBarClick = null) {
    let list = [...employees];
    let getVal = (e) => e.rekap.alpha;
    let unit = ' hari';
    let shortUnit = ' hr';
    let colorFn = (e) => (e.rekap.alpha === 0 ? C.greenSoft : e.rekap.alpha <= 3 ? C.amberSoft : C.redSoft);
    let maxVal;

    if (metric === 'alpha_only') {
      list = list.filter((e) => e.rekap.alpha > 0).sort((a, b) => b.rekap.alpha - a.rekap.alpha);
    } else if (metric === 'alpha_all') {
      list.sort((a, b) => b.rekap.alpha - a.rekap.alpha || a.nama.localeCompare(b.nama));
    } else if (metric === 'attendance') {
      list.sort((a, b) => b.rekap.presentaseKehadiran - a.rekap.presentaseKehadiran);
      getVal = (e) => e.rekap.presentaseKehadiran;
      unit = '%';
      shortUnit = '%';
      maxVal = 112;
      colorFn = (e) => (e.rekap.presentaseKehadiran >= 80 ? C.greenSoft : e.rekap.presentaseKehadiran >= 60 ? C.blueSoft : C.redSoft);
    } else if (metric === 'overtime') {
      list = list.filter((e) => e.rekap.lemburMin > 0).sort((a, b) => b.rekap.lemburMin - a.rekap.lemburMin);
      getVal = (e) => +(e.rekap.lemburMin / 60).toFixed(1);
      unit = ' jam';
      shortUnit = 'j';
      colorFn = () => C.violet;
    } else if (metric === 'late') {
      list = list.filter((e) => e.rekap.terlambatCount > 0).sort((a, b) => b.rekap.terlambatCount - a.rekap.terlambatCount);
      getVal = (e) => e.rekap.terlambatCount;
      unit = 'x terlambat';
      shortUnit = 'x';
      colorFn = () => C.amberSoft;
    }

    setHorizontalScrollWidth('ovEmpChartContainer', list.length, 52);

    return mount('chartOvEmployees', {
      type: 'bar',
      plugins: [createValueLabelPlugin({ formatter: (v) => `${v}${shortUnit}` })],
      data: {
        labels: list.map((e) => shortLabel(e.nama, 12)),
        datasets: [
          {
            data: list.map(getVal),
            backgroundColor: list.map(colorFn),
            borderRadius: 6,
            maxBarThickness: 32,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        layout: { padding: { top: 22 } },
        onClick: (evt, els) => {
          if (els.length && onBarClick) onBarClick(list[els[0].index]);
        },
        onHover: (evt, els) => {
          evt.native.target.style.cursor = els.length ? 'pointer' : 'default';
        },
        plugins: {
          legend: { display: false },
          tooltip: {
            callbacks: {
              title: (items) => {
                const e = list[items[0].dataIndex];
                return `${e.nama} — ${e.departemen}`;
              },
              label: (ctx) => {
                const e = list[ctx.dataIndex];
                const tgl = e.alphaDates?.length
                  ? e.alphaDates.slice(0, 6).map((d) => d.slice(0, 5)).join(', ') + (e.alphaDates.length > 6 ? '...' : '')
                  : 'Tidak ada';
                return [
                  ` ${ctx.parsed.y}${unit}`,
                  ` Hadir: ${e.rekap.kehadiran}/${e.totalHariKerja} hr (${e.rekap.presentaseKehadiran}%) • Alpha: ${e.rekap.alpha} hr`,
                  ` Tanggal Alpha: ${tgl}`,
                  ` (Klik batang untuk detail karyawan)`,
                ];
              },
            },
          },
        },
        scales: {
          x: {
            grid: { display: false },
            ticks: { maxRotation: 40, minRotation: 30, font: { size: 11, weight: '600' } },
          },
          y: {
            beginAtZero: true,
            max: maxVal,
            grid: { color: C.grid },
            ticks: {
              precision: 0,
              callback: (v) => (metric === 'attendance' && v > 100 ? '' : `${v}${metric === 'attendance' ? '%' : ''}`),
            },
          },
        },
      },
    });
  }

  /* ==================== TAB 2: PER EMPLOYEE ==================== */

  function renderEmpMonthlyHistory(history) {
    return mount('chartEmpMonthlyHistory', {
      type: 'bar',
      data: {
        labels: history.map((h) => h.monthLabel),
        datasets: [
          {
            label: 'Kehadiran (%)',
            data: history.map((h) => h.presentaseKehadiran),
            backgroundColor: C.blueSoft,
            borderRadius: 7,
            maxBarThickness: 46,
            yAxisID: 'yPct',
          },
          {
            label: 'Alpha (Hari)',
            data: history.map((h) => h.alpha),
            backgroundColor: C.redSoft,
            borderRadius: 7,
            maxBarThickness: 46,
            yAxisID: 'yDays',
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: { mode: 'index', intersect: false },
        plugins: {
          legend: { position: 'top', align: 'end', labels: { usePointStyle: true, boxWidth: 7 } },
          tooltip: {
            callbacks: {
              afterBody: (items) => {
                const h = history[items[0].dataIndex];
                return `Hadir: ${h.kehadiran}/${h.totalHariKerja} hr • Jam Kerja: ${h.durasiKerjaStr}`;
              },
            },
          },
        },
        scales: {
          x: { grid: { display: false }, ticks: { font: { weight: '600' } } },
          yPct: { position: 'left', min: 0, max: 100, grid: { color: C.grid }, ticks: { callback: (v) => `${v}%` } },
          yDays: { position: 'right', beginAtZero: true, grid: { drawOnChartArea: false }, ticks: { precision: 0 } },
        },
      },
    });
  }

  function renderEmpDailyWork(emp) {
    const days = emp.workDays || emp.days.filter((d) => !d.isSunday);
    setHorizontalScrollWidth('empDailyWorkContainer', days.length, 26);
    return mount('chartEmpDailyWork', {
      type: 'bar',
      data: {
        labels: days.map((d) => `${String(d.dayNum).padStart(2, '0')} ${d.hariShort}`),
        datasets: [
          {
            label: 'Jam Kerja',
            data: days.map((d) => +(d.durasiKerjaMin / 60).toFixed(2)),
            backgroundColor: days.map((d) =>
              d.statusCode === 'alpha' ? C.redMuted : d.statusCode === 'terlambat' ? C.amberSoft : C.blueSoft
            ),
            borderRadius: 4,
            stack: 'h',
          },
          {
            label: 'Lembur',
            data: days.map((d) => +(d.lemburTotalMin / 60).toFixed(2)),
            backgroundColor: C.violet,
            borderRadius: 4,
            stack: 'h',
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: { mode: 'index', intersect: false },
        plugins: {
          legend: { position: 'top', align: 'end', labels: { usePointStyle: true, boxWidth: 7 } },
          tooltip: {
            callbacks: {
              title: (items) => {
                const d = days[items[0].dataIndex];
                return `${d.tanggal} (${d.hari})`;
              },
              afterBody: (items) => {
                const d = days[items[0].dataIndex];
                return `Status: ${d.statusLabel} | Absen: ${d.absensiMasuk} – ${d.absensiPulang}`;
              },
            },
          },
        },
        scales: {
          x: { stacked: true, grid: { display: false }, ticks: { maxRotation: 45, minRotation: 45, font: { size: 10 } } },
          y: { stacked: true, beginAtZero: true, grid: { color: C.grid } },
        },
      },
    });
  }

  function renderEmpSecondChart(emp, mode = 'clock') {
    const days = emp.workDays || emp.days.filter((d) => !d.isSunday);
    setHorizontalScrollWidth('empSecondChartContainer', days.length, 24);
    const labels = days.map((d) => `${String(d.dayNum).padStart(2, '0')}`);

    if (mode === 'late') {
      return mount('chartEmpSecond', {
        type: 'bar',
        data: {
          labels,
          datasets: [
            { label: 'Terlambat (mnt)', data: days.map((d) => d.terlambatMin), backgroundColor: C.amberSoft, borderRadius: 4 },
            { label: 'Pulang Awal (mnt)', data: days.map((d) => d.pulangCepatMin), backgroundColor: C.redSoft, borderRadius: 4 },
          ],
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          plugins: { legend: { position: 'top', align: 'end', labels: { usePointStyle: true, boxWidth: 7 } } },
          scales: {
            x: { grid: { display: false }, ticks: { font: { size: 10 } } },
            y: { beginAtZero: true, suggestedMax: 15, grid: { color: C.grid } },
          },
        },
      });
    }

    return mount('chartEmpSecond', {
      type: 'line',
      data: {
        labels,
        datasets: [
          {
            label: 'Masuk',
            data: days.map((d) => d.absensiMasukDec),
            borderColor: C.green,
            backgroundColor: C.green,
            borderWidth: 2,
            pointRadius: 3,
            spanGaps: true,
            tension: 0.15,
          },
          {
            label: 'Pulang',
            data: days.map((d) => d.absensiPulangDec),
            borderColor: C.blue,
            backgroundColor: C.blue,
            borderWidth: 2,
            pointRadius: 3,
            spanGaps: true,
            tension: 0.15,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: { mode: 'index', intersect: false },
        plugins: {
          legend: { position: 'top', align: 'end', labels: { usePointStyle: true, boxWidth: 7 } },
          tooltip: {
            callbacks: {
              title: (items) => {
                const d = days[items[0].dataIndex];
                return `${d.tanggal} (${d.hari})`;
              },
              label: (ctx) => ` ${ctx.dataset.label}: ${decToClock(ctx.parsed.y)}`,
            },
          },
        },
        scales: {
          x: { grid: { display: false }, ticks: { font: { size: 10 } } },
          y: { min: 0, max: 24, grid: { color: C.grid }, ticks: { stepSize: 4, callback: (v) => `${String(v).padStart(2, '0')}:00` } },
        },
      },
    });
  }

  /* ==================== TAB 3: MONTHLY COMPARISON ==================== */

  function renderMonthlyCompanyTrend(summaries) {
    return mount('chartMonthlyCompanyTrend', {
      type: 'bar',
      data: {
        labels: summaries.map((m) => m.label),
        datasets: [
          {
            label: 'Rata-rata Kehadiran (%)',
            data: summaries.map((m) => m.avgAttendancePct),
            backgroundColor: C.blueSoft,
            borderRadius: 7,
            maxBarThickness: 54,
            yAxisID: 'yPct',
          },
          {
            type: 'line',
            label: 'Total Alpha (Hari)',
            data: summaries.map((m) => m.totalAlphaDays),
            borderColor: C.red,
            backgroundColor: C.red,
            borderWidth: 2.5,
            pointRadius: 5,
            yAxisID: 'yAlpha',
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        interaction: { mode: 'index', intersect: false },
        plugins: {
          legend: { position: 'top', align: 'end', labels: { usePointStyle: true, boxWidth: 7 } },
        },
        scales: {
          x: { grid: { display: false }, ticks: { font: { weight: '600' } } },
          yPct: { position: 'left', min: 0, max: 100, grid: { color: C.grid }, ticks: { callback: (v) => `${v}%` } },
          yAlpha: { position: 'right', beginAtZero: true, grid: { drawOnChartArea: false } },
        },
      },
    });
  }

  function renderMonthlyDeptComparison(comp, metric = 'avgPct') {
    const cfgMap = {
      avgPct: { a: 'avgPctA', b: 'avgPctB', unit: '%', max: 112, colorB: C.blueSoft },
      alpha: { a: 'alphaA', b: 'alphaB', unit: ' hr', max: undefined, colorB: C.redSoft },
      overtimeHours: { a: 'overtimeHoursA', b: 'overtimeHoursB', unit: ' j', max: undefined, colorB: C.violet },
    };
    const cfg = cfgMap[metric] || cfgMap.avgPct;
    const sorted = [...comp.byDepartment].sort((x, y) => y[cfg.b] - x[cfg.b]);
    setHorizontalScrollWidth('moDeptChartContainer', sorted.length, 76);

    return mount('chartMonthlyDeptComp', {
      type: 'bar',
      plugins: [createValueLabelPlugin({
        font: "600 10px 'Inter', sans-serif",
        formatter: (v) => `${Math.round(v)}${metric === 'avgPct' ? '%' : ''}`,
      })],
      data: {
        labels: sorted.map((d) => shortLabel(d.departemen, 12)),
        datasets: [
          { label: comp.metaA.monthLabel, data: sorted.map((d) => d[cfg.a]), backgroundColor: C.slateSoft, borderRadius: 5, maxBarThickness: 22 },
          { label: comp.metaB.monthLabel, data: sorted.map((d) => d[cfg.b]), backgroundColor: cfg.colorB, borderRadius: 5, maxBarThickness: 22 },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        layout: { padding: { top: 20 } },
        interaction: { mode: 'index', intersect: false },
        plugins: {
          legend: { position: 'top', align: 'end', labels: { usePointStyle: true, boxWidth: 7 } },
          tooltip: {
            callbacks: {
              title: (items) => {
                const d = sorted[items[0].dataIndex];
                return `${d.departemen} (${d.count} org)`;
              },
              label: (ctx) => ` ${ctx.dataset.label}: ${ctx.parsed.y}${cfg.unit}`,
            },
          },
        },
        scales: {
          x: {
            grid: { display: false },
            ticks: { maxRotation: 35, minRotation: 25, font: { size: 10.5, weight: '600' } },
          },
          y: {
            beginAtZero: true,
            max: cfg.max,
            grid: { color: C.grid },
            ticks: { callback: (v) => (metric === 'avgPct' && v > 100 ? '' : `${v}${metric === 'avgPct' ? '%' : ''}`) },
          },
        },
      },
    });
  }

  function renderMonthlyEmployeeDelta(comp, metric = 'diffPct', filterMode = 'CHANGED', onBarClick = null) {
    let list = comp.employeeDiffs.filter((d) => d.matched);
    const isSideBySide = metric === 'side_by_side';
    const isAlpha = metric === 'diffAlpha';

    if (isAlpha) {
      if (filterMode === 'IMPROVED') list = list.filter((d) => d.diffAlpha < 0);
      else if (filterMode === 'DECLINED') list = list.filter((d) => d.diffAlpha > 0);
      else if (filterMode === 'CHANGED') list = list.filter((d) => d.diffAlpha !== 0);
      list.sort((a, b) => a.diffAlpha - b.diffAlpha);
    } else {
      if (filterMode === 'IMPROVED') list = list.filter((d) => d.diffPct > 0.5);
      else if (filterMode === 'DECLINED') list = list.filter((d) => d.diffPct < -0.5);
      else if (filterMode === 'CHANGED') list = list.filter((d) => Math.abs(d.diffPct) >= 0.5);
      list.sort((a, b) => b.diffPct - a.diffPct);
    }

    // Update inline helper legend so reading the chart takes 1 second
    const legendEl = document.getElementById('moDeltaLegend');
    if (legendEl) {
      if (isSideBySide) {
        legendEl.innerHTML = `
          <span class="chart-legend-item"><span class="chart-legend-swatch" style="background:#94a3b8;"></span>${comp.metaA.monthLabel} (%)</span>
          <span class="chart-legend-item"><span class="chart-legend-swatch" style="background:#2563eb;"></span>${comp.metaB.monthLabel} (%)</span>
          <span style="color:var(--text-muted);">• Bandingkan langsung tinggi batang bulan lalu vs bulan ini • Klik batang untuk detail</span>
        `;
      } else if (isAlpha) {
        legendEl.innerHTML = `
          <span class="chart-legend-item"><span class="chart-legend-swatch" style="background:#16a34a;"></span>Hijau (Minus) = Alpha Berkurang (Membaik)</span>
          <span class="chart-legend-item"><span class="chart-legend-swatch" style="background:#dc2626;"></span>Merah (Plus) = Alpha Bertambah (Memburuk)</span>
          <span style="color:var(--text-muted);">• Klik batang untuk detail karyawan</span>
        `;
      } else {
        legendEl.innerHTML = `
          <span class="chart-legend-item"><span class="chart-legend-swatch" style="background:#16a34a;"></span>Batang ke atas (Hijau) = Meningkat</span>
          <span class="chart-legend-item"><span class="chart-legend-swatch" style="background:#dc2626;"></span>Batang ke bawah (Merah) = Menurun</span>
          <span style="color:var(--text-muted);">• Angka tertera langsung di ujung batang • Klik batang untuk detail</span>
        `;
      }
    }

    // Mode 1: Direct Side-by-Side vertical bars (Okt vs Nov %)
    if (isSideBySide) {
      setHorizontalScrollWidth('monthlyDeltaChartContainer', list.length, 68);
      return mount('chartMonthlyEmpDelta', {
        type: 'bar',
        plugins: [createValueLabelPlugin({
          font: "600 10px 'Inter', sans-serif",
          formatter: (v) => `${Math.round(v)}%`,
        })],
        data: {
          labels: list.map((d) => shortLabel(d.nama, 12)),
          datasets: [
            {
              label: comp.metaA.monthLabel,
              data: list.map((d) => d.pctA),
              backgroundColor: C.slateSoft,
              borderRadius: 5,
              maxBarThickness: 22,
            },
            {
              label: comp.metaB.monthLabel,
              data: list.map((d) => d.pctB),
              backgroundColor: list.map((d) => (d.diffPct > 0.5 ? C.greenSoft : d.diffPct < -0.5 ? C.redSoft : C.blueSoft)),
              borderRadius: 5,
              maxBarThickness: 22,
            },
          ],
        },
        options: {
          responsive: true,
          maintainAspectRatio: false,
          layout: { padding: { top: 22 } },
          interaction: { mode: 'index', intersect: false },
          onClick: (evt, els) => {
            if (els.length && onBarClick) onBarClick(list[els[0].index]);
          },
          onHover: (evt, els) => {
            evt.native.target.style.cursor = els.length ? 'pointer' : 'default';
          },
          plugins: {
            legend: { display: false },
            tooltip: {
              callbacks: {
                title: (items) => {
                  const d = list[items[0].dataIndex];
                  return `${d.nama} — ${d.departemen}`;
                },
                afterBody: (items) => {
                  const d = list[items[0].dataIndex];
                  const sp = d.diffPct > 0 ? '+' : '';
                  return [
                    `Selisih: ${sp}${d.diffPct}% (${d.diffPct > 0.5 ? '▲ Meningkat' : d.diffPct < -0.5 ? '▼ Menurun' : 'Stabil'})`,
                    `Alpha: ${d.alphaA} hr → ${d.alphaB} hr`,
                  ];
                },
              },
            },
          },
          scales: {
            x: {
              grid: { display: false },
              ticks: { maxRotation: 40, minRotation: 30, font: { size: 11, weight: '600' } },
            },
            y: {
              beginAtZero: true,
              max: 112,
              grid: { color: C.grid },
              ticks: { callback: (v) => (v <= 100 ? `${v}%` : '') },
            },
          },
        },
      });
    }

    // Mode 2: Vertical Up/Down Delta bars (Naik ke atas Hijau, Turun ke bawah Merah)
    setHorizontalScrollWidth('monthlyDeltaChartContainer', list.length, 54);

    const values = list.map((d) => (isAlpha ? d.diffAlpha : d.diffPct));
    const colors = values.map((v) => {
      if (isAlpha) return v < 0 ? C.greenSoft : v > 0 ? C.redSoft : C.slate;
      return v > 0 ? C.greenSoft : v < 0 ? C.redSoft : C.slate;
    });

    const maxAbs = Math.max(10, ...values.map((v) => Math.abs(v)));
    const pad = Math.ceil(maxAbs * 0.22);

    return mount('chartMonthlyEmpDelta', {
      type: 'bar',
      plugins: [createValueLabelPlugin({
        color: (v) => {
          if (isAlpha) return v < 0 ? '#15803d' : v > 0 ? '#b91c1c' : '#4b5563';
          return v > 0 ? '#15803d' : v < 0 ? '#b91c1c' : '#4b5563';
        },
        formatter: (v) => {
          const sign = v > 0 ? '+' : '';
          return isAlpha ? `${sign}${v}hr` : `${sign}${Math.round(v)}%`;
        },
      })],
      data: {
        labels: list.map((d) => shortLabel(d.nama, 12)),
        datasets: [
          {
            data: values,
            backgroundColor: colors,
            borderRadius: 6,
            maxBarThickness: 32,
          },
        ],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        layout: { padding: { top: 24, bottom: 18 } },
        onClick: (evt, els) => {
          if (els.length && onBarClick) onBarClick(list[els[0].index]);
        },
        onHover: (evt, els) => {
          evt.native.target.style.cursor = els.length ? 'pointer' : 'default';
        },
        plugins: {
          legend: { display: false },
          tooltip: {
            callbacks: {
              title: (items) => {
                const d = list[items[0].dataIndex];
                return `${d.nama} — ${d.departemen}`;
              },
              label: (ctx) => {
                const d = list[ctx.dataIndex];
                const sp = d.diffPct > 0 ? '+' : '';
                const sa = d.diffAlpha > 0 ? '+' : '';
                return [
                  ` Kehadiran: ${d.pctA}% (${comp.metaA.monthLabel}) → ${d.pctB}% (${comp.metaB.monthLabel}) [${sp}${d.diffPct}%]`,
                  ` Alpha: ${d.alphaA} hr → ${d.alphaB} hr [${sa}${d.diffAlpha} hr]`,
                  ` (Klik batang untuk detail karyawan)`,
                ];
              },
            },
          },
        },
        scales: {
          x: {
            grid: { display: false },
            ticks: { maxRotation: 40, minRotation: 30, font: { size: 11, weight: '600' } },
          },
          y: {
            suggestedMin: Math.min(0, ...values) - pad,
            suggestedMax: Math.max(0, ...values) + pad,
            grid: {
              color: (ctx) => (ctx.tick && ctx.tick.value === 0 ? '#475569' : C.grid),
              lineWidth: (ctx) => (ctx.tick && ctx.tick.value === 0 ? 1.8 : 1),
            },
            ticks: {
              callback: (v) => `${v > 0 ? '+' : ''}${v}${isAlpha ? ' hr' : '%'}`,
            },
          },
        },
      },
    });
  }

  return {
    renderDailyTrend,
    renderDepartmentChart,
    renderOverviewEmployees,
    renderEmpMonthlyHistory,
    renderEmpDailyWork,
    renderEmpSecondChart,
    renderMonthlyCompanyTrend,
    renderMonthlyDeptComparison,
    renderMonthlyEmployeeDelta,
  };
})();
