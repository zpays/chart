/**
 * Parser & Analytics Engine for "laporan_rincian_harian_singlesheet" Excel files.
 * Business rule: Hari Minggu TIDAK dihitung (seluruh metrik Kehadiran, Persentase,
 * Alpha/Tidak Masuk, Durasi Kerja, Lembur, Terlambat dihitung dari hari kerja Senin–Sabtu).
 */

const AttendanceParser = (() => {
  const MONTH_NAMES_ID = [
    'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
    'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
  ];
  const MONTH_SHORT_ID = [
    'Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun',
    'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des',
  ];

  function extractMonthInfo(periode, allDates) {
    // Try DD/MM/YYYY from first date or DD-MM-YYYY from periode
    let monthNum = null;
    let yearNum = null;
    if (allDates && allDates.length) {
      const parts = allDates[0].tanggal.split('/');
      if (parts.length === 3) {
        monthNum = parseInt(parts[1], 10);
        yearNum = parseInt(parts[2], 10);
      }
    }
    if (!monthNum && periode) {
      const m = periode.match(/(\d{2})[-/](\d{2})[-/](\d{4})/);
      if (m) {
        monthNum = parseInt(m[2], 10);
        yearNum = parseInt(m[3], 10);
      }
    }
    if (monthNum >= 1 && monthNum <= 12 && yearNum) {
      return {
        monthKey: `${yearNum}-${String(monthNum).padStart(2, '0')}`,
        monthLabel: `${MONTH_SHORT_ID[monthNum - 1]} ${yearNum}`,
        monthFullLabel: `${MONTH_NAMES_ID[monthNum - 1]} ${yearNum}`,
      };
    }
    return {
      monthKey: periode || `report-${Date.now()}`,
      monthLabel: periode || 'Laporan',
      monthFullLabel: periode || 'Laporan',
    };
  }

  function parseDurationToMinutes(raw) {
    if (raw === null || raw === undefined) return 0;
    const str = String(raw).trim();
    if (!str || str === '-' || str === '0') return 0;
    const clean = str.replace(/^:\s*/, '').replace(/\s*\(\d+\)\s*$/, '').trim();
    const match = clean.match(/^(\d+)[:.](\d{1,2})$/);
    if (!match) return 0;
    return parseInt(match[1], 10) * 60 + parseInt(match[2], 10);
  }

  function parseClockToDecimal(raw) {
    if (raw === null || raw === undefined) return null;
    const str = String(raw).trim();
    if (!str || str === '-') return null;
    const m = str.match(/^(\d{1,2})[:.](\d{2})$/);
    if (!m) return null;
    const h = parseInt(m[1], 10);
    const min = parseInt(m[2], 10);
    return +(h + min / 60).toFixed(4);
  }

  function formatClock(raw) {
    if (!raw || String(raw).trim() === '-') return '-';
    return String(raw).trim().replace('.', ':');
  }

  function formatMinutes(totalMin, style = 'hm') {
    const mins = Math.round(totalMin || 0);
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    if (style === 'colon') {
      return `${h}:${String(m).padStart(2, '0')}`;
    }
    if (style === 'hours') {
      return `${(mins / 60).toFixed(1)} jam`;
    }
    if (h === 0 && m === 0) return '0m';
    if (h === 0) return `${m}m`;
    if (m === 0) return `${h}j`;
    return `${h}j ${m}m`;
  }

  function normalizeName(name) {
    return String(name || '').replace(/\s+/g, ' ').trim();
  }

  /**
   * Determine daily status category.
   * Hari Minggu selalu ditandai statusCode = 'minggu' (tidak dihitung).
   */
  function classifyDay(day) {
    if (day.isSunday) {
      return { code: 'minggu', label: 'Minggu (Tdk Dihitung)' };
    }
    const ket = (day.keterangan || '').toLowerCase();
    if (day.libur === 1 || ket.includes('libur')) {
      return { code: 'libur', label: 'Libur' };
    }
    if (ket.includes('izin') || ket.includes('cuti') || ket.includes('sakit')) {
      return { code: 'izin', label: day.keterangan };
    }
    if (ket.includes('alpha') || (day.masukKerja === 0 && day.absensiMasuk === '-' && day.absensiPulang === '-')) {
      return { code: 'alpha', label: 'Alpha' };
    }
    if (day.masukKerja === 0 && (day.absensiMasuk !== '-' || day.absensiPulang !== '-')) {
      return { code: 'tidak_lengkap', label: 'Absen Tdk Valid' };
    }
    if (day.absensiMasuk === '-' || day.absensiPulang === '-') {
      return { code: 'tidak_lengkap', label: day.absensiMasuk === '-' ? 'Tidak Absen Masuk' : 'Tidak Absen Keluar' };
    }
    if (day.terlambatMin > 0 && day.pulangCepatMin > 0) {
      return { code: 'terlambat', label: 'Terlambat & Pulang Awal' };
    }
    if (day.terlambatMin > 0) {
      return { code: 'terlambat', label: 'Terlambat' };
    }
    if (day.pulangCepatMin > 0) {
      return { code: 'pulang_cepat', label: 'Pulang Awal' };
    }
    return { code: 'hadir', label: 'Hadir Tepat Waktu' };
  }

  function parseRows(rows, fileName = 'laporan.xlsx') {
    const employees = [];
    let current = null;
    let globalPeriod = '';

    const dateRegex = /^\d{2}\/\d{2}\/\d{4}$/;

    const finalizeEmployee = (emp) => {
      if (!emp) return;

      // Hari kerja efektif: SENIN–SABTU saja (Minggu TIDAK dihitung)
      const workDays = emp.days.filter((d) => !d.isSunday);
      const sundayCount = emp.days.length - workDays.length;

      // Shift counts from working days
      const shiftCounts = {};
      workDays.forEach((d) => {
        if (d.shift && d.shift !== '-') {
          shiftCounts[d.shift] = (shiftCounts[d.shift] || 0) + 1;
        }
      });
      const sortedShifts = Object.entries(shiftCounts).sort((a, b) => b[1] - a[1]);
      emp.primaryShift = sortedShifts.length ? sortedShifts[0][0] : '-';
      emp.shifts = Object.keys(shiftCounts);

      // Recalculate ALL metrics strictly from Mon–Sat (excluding Sundays)
      const breakdown = {
        hadirTepat: 0,
        terlambat: 0,
        pulangCepat: 0,
        tidakLengkap: 0,
        alpha: 0,
        izin: 0,
        libur: 0,
      };

      let kehadiran = 0;
      let alpha = 0;
      let jumlahIzin = 0;
      let durasiKerjaMin = 0;
      let lemburMin = 0;
      let terlambatMin = 0;
      let terlambatCount = 0;
      let pulangAwalMin = 0;
      let pulangAwalCount = 0;
      let istirahatLebihMin = 0;
      let tidakAbsenMasuk = 0;
      let tidakAbsenKeluar = 0;
      let hadirDaysWithClockIn = 0;
      let sumClockIn = 0;
      const alphaDates = [];
      const tidakMasukDates = [];

      workDays.forEach((d) => {
        if (d.statusCode === 'hadir') breakdown.hadirTepat++;
        else if (d.statusCode === 'terlambat') breakdown.terlambat++;
        else if (d.statusCode === 'pulang_cepat') breakdown.pulangCepat++;
        else if (d.statusCode === 'tidak_lengkap') breakdown.tidakLengkap++;
        else if (d.statusCode === 'alpha') breakdown.alpha++;
        else if (d.statusCode === 'izin') breakdown.izin++;
        else if (d.statusCode === 'libur') breakdown.libur++;

        if (d.masukKerja === 1) {
          kehadiran++;
          if (d.absensiMasuk === '-') tidakAbsenMasuk++;
          if (d.absensiPulang === '-') tidakAbsenKeluar++;
        } else if (d.statusCode === 'izin') {
          jumlahIzin++;
        } else if (d.statusCode === 'alpha') {
          alpha++;
          alphaDates.push(d.tanggal);
          tidakMasukDates.push(d.tanggal);
        } else if (d.statusCode !== 'libur') {
          // Hari kerja dengan masukKerja === 0 (mis. absen tidak valid)
          tidakMasukDates.push(d.tanggal);
        }

        durasiKerjaMin += d.durasiKerjaMin;
        lemburMin += d.lemburTotalMin;
        istirahatLebihMin += d.istirahatLebihMin;

        if (d.terlambatMin > 0) {
          terlambatMin += d.terlambatMin;
          terlambatCount++;
        }
        if (d.pulangCepatMin > 0) {
          pulangAwalMin += d.pulangCepatMin;
          pulangAwalCount++;
        }
        if (d.absensiMasukDec !== null) {
          sumClockIn += d.absensiMasukDec;
          hadirDaysWithClockIn++;
        }
      });

      const totalHariKerja = workDays.length;
      const presentaseKehadiran = totalHariKerja > 0
        ? +((kehadiran / totalHariKerja) * 100).toFixed(1)
        : 0;

      emp.rekap = {
        kehadiran,
        presentaseKehadiran,
        durasiKerjaStr: formatMinutes(durasiKerjaMin, 'colon'),
        durasiKerjaMin,
        lemburStr: formatMinutes(lemburMin, 'colon'),
        lemburMin,
        pulangAwalStr: pulangAwalCount > 0
          ? `${formatMinutes(pulangAwalMin, 'colon')} (${pulangAwalCount})`
          : '0:00',
        pulangAwalMin,
        pulangAwalCount,
        istirahatLebihMin,
        tidakAbsenMasuk,
        tidakAbsenKeluar,
        alpha, // Jumlah Alpha murni Senin–Sabtu (tanpa Minggu)
        tidakMasuk: tidakMasukDates.length, // Total hari kerja tidak masuk (termasuk absen tdk valid)
        jumlahIzin,
        terlambatStr: terlambatCount > 0
          ? `${formatMinutes(terlambatMin, 'colon')} (${terlambatCount})`
          : '0:00',
        terlambatMin,
        terlambatCount,
      };

      emp.workDays = workDays;
      emp.breakdown = breakdown;
      emp.alphaDates = alphaDates;
      emp.tidakMasukDates = tidakMasukDates;
      emp.totalHariLaporan = emp.days.length;
      emp.totalHariKerja = totalHariKerja;
      emp.totalMinggu = sundayCount;
      emp.avgDurasiHadirMin = kehadiran > 0 ? Math.round(durasiKerjaMin / kehadiran) : 0;
      emp.avgClockInDec = hadirDaysWithClockIn > 0 ? +(sumClockIn / hadirDaysWithClockIn).toFixed(2) : null;
      const onTimeDays = Math.max(0, kehadiran - terlambatCount);
      emp.onTimeRate = kehadiran > 0 ? +((onTimeDays / kehadiran) * 100).toFixed(1) : 0;

      employees.push(emp);
    };

    for (let i = 0; i < rows.length; i++) {
      const row = rows[i] || [];
      const colA = row[0] !== undefined && row[0] !== null ? String(row[0]).trim() : '';
      if (!colA) continue;

      if (colA.startsWith('Periode:')) {
        const p = colA.replace(/^Periode:\s*/i, '').trim();
        if (!globalPeriod && p) globalPeriod = p;
        if (current) current.periode = p;
        continue;
      }

      if (colA.startsWith('Nama:')) {
        if (current) finalizeEmployee(current);
        current = {
          id: '',
          nama: normalizeName(colA.replace(/^Nama:\s*/i, '')),
          departemen: 'LAINNYA',
          posisi: '',
          periode: globalPeriod,
          primaryShift: '-',
          shifts: [],
          rekap: {},
          days: [],
        };
        continue;
      }

      if (!current) continue;

      if (colA.startsWith('ID:')) {
        const idMatch = colA.match(/ID:\s*([^|]*)/i);
        const deptMatch = colA.match(/Departemen:\s*([^|]*)/i);
        const posMatch = colA.match(/Posisi:\s*(.*)/i);
        current.id = idMatch ? idMatch[1].trim() : '';
        const dept = deptMatch ? deptMatch[1].trim() : '';
        current.departemen = dept || 'TANPA DEPARTEMEN';
        current.posisi = posMatch ? posMatch[1].trim() : '';
        continue;
      }

      // Daily attendance rows: col A is DD/MM/YYYY
      if (dateRegex.test(colA)) {
        const cell = (idx) => {
          const val = row[idx];
          if (val === undefined || val === null || String(val).trim() === '') return '-';
          return String(val).trim();
        };
        const hari = cell(1);
        const isSunday = hari.toLowerCase() === 'minggu';
        const lemburAwalMin = parseDurationToMinutes(cell(11));
        const lemburAkhirMin = parseDurationToMinutes(cell(12));
        const lemburShiftMin = parseDurationToMinutes(cell(13));
        const lemburTotalMin = lemburAwalMin + lemburAkhirMin + lemburShiftMin;

        const dayObj = {
          tanggal: colA,
          dayNum: parseInt(colA.slice(0, 2), 10),
          hari,
          hariShort: hari.slice(0, 3),
          isSunday,
          shift: cell(2),
          ketentuanMasuk: formatClock(cell(3)),
          ketentuanMasukDec: parseClockToDecimal(cell(3)),
          ketentuanPulang: formatClock(cell(4)),
          ketentuanPulangDec: parseClockToDecimal(cell(4)),
          absensiMasuk: formatClock(cell(5)),
          absensiMasukDec: parseClockToDecimal(cell(5)),
          terlambatStr: formatClock(cell(6)),
          terlambatMin: parseDurationToMinutes(cell(6)),
          absensiPulang: formatClock(cell(7)),
          absensiPulangDec: parseClockToDecimal(cell(7)),
          pulangCepatStr: formatClock(cell(8)),
          pulangCepatMin: parseDurationToMinutes(cell(8)),
          istirahatDurasiMin: parseDurationToMinutes(cell(9)),
          istirahatLebihMin: parseDurationToMinutes(cell(10)),
          lemburAwalMin,
          lemburAkhirMin,
          lemburShiftMin,
          lemburTotalMin,
          durasiKerjaStr: formatClock(cell(14)),
          durasiKerjaMin: parseDurationToMinutes(cell(14)),
          masukKerja: parseInt(cell(15), 10) || 0,
          libur: parseInt(cell(16), 10) || 0,
          keterangan: cell(17) === '-' ? '' : cell(17),
        };
        const status = classifyDay(dayObj);
        dayObj.statusCode = status.code;
        dayObj.statusLabel = status.label;
        current.days.push(dayObj);
      }
    }

    if (current) finalizeEmployee(current);

    const departments = [...new Set(employees.map((e) => e.departemen))].sort();
    const shifts = [...new Set(employees.flatMap((e) => e.shifts))].sort();
    const allDates = employees.length
      ? employees[0].days.map((d) => ({
          tanggal: d.tanggal,
          hari: d.hari,
          hariShort: d.hariShort,
          dayNum: d.dayNum,
          isSunday: d.isSunday,
        }))
      : [];
    const workDates = allDates.filter((d) => !d.isSunday);
    const monthInfo = extractMonthInfo(globalPeriod, allDates);

    return {
      meta: {
        fileName,
        periode: globalPeriod || 'Tidak diketahui',
        monthKey: monthInfo.monthKey,
        monthLabel: monthInfo.monthLabel,
        monthFullLabel: monthInfo.monthFullLabel,
        totalEmployees: employees.length,
        totalDays: allDates.length,
        totalWorkDays: workDates.length,
        totalSundays: allDates.length - workDates.length,
        departments,
        shifts,
        dates: workDates, // Default dates for charts = Mon-Sat (Minggu tidak dihitung)
        allDates,
        parsedAt: new Date().toISOString(),
      },
      employees,
    };
  }

  function parseArrayBuffer(buffer, fileName = 'laporan.xlsx') {
    if (typeof XLSX === 'undefined') {
      throw new Error('Library SheetJS (XLSX) belum dimuat.');
    }
    const data = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
    const workbook = XLSX.read(data, { type: 'array', raw: false });
    const sheetName = workbook.SheetNames[0];
    const sheet = workbook.Sheets[sheetName];
    const rows = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '' });
    const parsed = parseRows(rows, fileName);
    if (!parsed.employees.length) {
      throw new Error('Format file tidak cocok. Pastikan file adalah "laporan_rincian_harian_singlesheet" yang berisi blok Nama, ID, dan tabel tanggal.');
    }
    return parsed;
  }

  function computeAnalytics(employees, workDates = []) {
    const count = employees.length;
    if (!count) {
      return {
        totalEmployees: 0,
        activeEmployees: 0,
        zeroAlphaEmployees: 0,
        avgAttendancePct: 0,
        avgAlphaPerEmp: 0,
        totalHadirDays: 0,
        totalAlphaDays: 0,
        totalIzinDays: 0,
        totalWorkMin: 0,
        avgWorkMinPerEmp: 0,
        totalOvertimeMin: 0,
        overtimeEmployees: 0,
        totalLateMin: 0,
        totalLateCount: 0,
        totalEarlyLeaveMin: 0,
        totalEarlyLeaveCount: 0,
        totalNoClockIn: 0,
        totalNoClockOut: 0,
        statusTotals: { hadirTepat: 0, terlambat: 0, pulangCepat: 0, tidakLengkap: 0, alpha: 0, izin: 0, libur: 0 },
        byDepartment: [],
        dailyTrend: [],
        attendanceBuckets: [0, 0, 0, 0, 0],
      };
    }

    let sumPct = 0;
    let totalHadirDays = 0;
    let totalAlphaDays = 0;
    let totalIzinDays = 0;
    let totalWorkMin = 0;
    let totalOvertimeMin = 0;
    let overtimeEmployees = 0;
    let totalLateMin = 0;
    let totalLateCount = 0;
    let totalEarlyLeaveMin = 0;
    let totalEarlyLeaveCount = 0;
    let totalNoClockIn = 0;
    let totalNoClockOut = 0;
    let activeEmployees = 0;
    let zeroAlphaEmployees = 0;

    const statusTotals = { hadirTepat: 0, terlambat: 0, pulangCepat: 0, tidakLengkap: 0, alpha: 0, izin: 0, libur: 0 };
    const deptMap = {};
    const buckets = [0, 0, 0, 0, 0];

    employees.forEach((e) => {
      const r = e.rekap;
      if (r.kehadiran > 0) activeEmployees++;
      if (r.alpha === 0) zeroAlphaEmployees++;
      sumPct += r.presentaseKehadiran;
      totalHadirDays += r.kehadiran;
      totalAlphaDays += r.alpha;
      totalIzinDays += r.jumlahIzin;
      totalWorkMin += r.durasiKerjaMin;
      totalOvertimeMin += r.lemburMin;
      if (r.lemburMin > 0) overtimeEmployees++;
      totalLateMin += r.terlambatMin;
      totalLateCount += r.terlambatCount;
      totalEarlyLeaveMin += r.pulangAwalMin;
      totalEarlyLeaveCount += r.pulangAwalCount;
      totalNoClockIn += r.tidakAbsenMasuk;
      totalNoClockOut += r.tidakAbsenKeluar;

      Object.keys(statusTotals).forEach((k) => {
        statusTotals[k] += e.breakdown[k] || 0;
      });

      const pct = r.presentaseKehadiran;
      if (pct >= 90) buckets[0]++;
      else if (pct >= 80) buckets[1]++;
      else if (pct >= 70) buckets[2]++;
      else if (pct >= 50) buckets[3]++;
      else buckets[4]++;

      if (!deptMap[e.departemen]) {
        deptMap[e.departemen] = {
          departemen: e.departemen,
          count: 0,
          sumPct: 0,
          workMin: 0,
          overtimeMin: 0,
          lateMin: 0,
          lateCount: 0,
          alpha: 0,
          hadir: 0,
        };
      }
      const dm = deptMap[e.departemen];
      dm.count++;
      dm.sumPct += r.presentaseKehadiran;
      dm.workMin += r.durasiKerjaMin;
      dm.overtimeMin += r.lemburMin;
      dm.lateMin += r.terlambatMin;
      dm.lateCount += r.terlambatCount;
      dm.alpha += r.alpha;
      dm.hadir += r.kehadiran;
    });

    const byDepartment = Object.values(deptMap)
      .map((d) => ({
        ...d,
        avgPct: +(d.sumPct / d.count).toFixed(1),
        workHours: +(d.workMin / 60).toFixed(1),
        avgWorkHours: +(d.workMin / 60 / d.count).toFixed(1),
        overtimeHours: +(d.overtimeMin / 60).toFixed(1),
        avgAlpha: +(d.alpha / d.count).toFixed(1),
      }))
      .sort((a, b) => b.avgPct - a.avgPct);

    // Daily trend strictly Mon–Sat (Minggu tidak dihitung)
    const refDates = workDates.length
      ? workDates.filter((d) => !d.isSunday)
      : (employees[0]?.days || []).filter((d) => !d.isSunday).map((d) => ({
          tanggal: d.tanggal,
          hari: d.hari,
          hariShort: d.hariShort,
          dayNum: d.dayNum,
          isSunday: false,
        }));

    const dailyTrend = refDates.map((dt) => {
      let hadirTepat = 0;
      let terlambat = 0;
      let tidakLengkap = 0;
      let alpha = 0;
      let izinLibur = 0;
      let totalMasuk = 0;
      let totalWorkDayMin = 0;
      let totalOvertimeDayMin = 0;

      employees.forEach((e) => {
        const d = e.days.find((x) => x.tanggal === dt.tanggal);
        if (!d || d.isSunday) return;
        if (d.masukKerja === 1) totalMasuk++;
        totalWorkDayMin += d.durasiKerjaMin;
        totalOvertimeDayMin += d.lemburTotalMin;

        if (d.statusCode === 'hadir' || d.statusCode === 'pulang_cepat') hadirTepat++;
        else if (d.statusCode === 'terlambat') terlambat++;
        else if (d.statusCode === 'tidak_lengkap') tidakLengkap++;
        else if (d.statusCode === 'alpha') alpha++;
        else izinLibur++;
      });

      const pctHadir = count > 0 ? +((totalMasuk / count) * 100).toFixed(1) : 0;
      return {
        ...dt,
        hadirTepat,
        terlambat,
        tidakLengkap,
        alpha,
        izinLibur,
        totalMasuk,
        pctHadir,
        workHours: +(totalWorkDayMin / 60).toFixed(1),
        overtimeHours: +(totalOvertimeDayMin / 60).toFixed(1),
      };
    });

    return {
      totalEmployees: count,
      activeEmployees,
      zeroAlphaEmployees,
      avgAttendancePct: +(sumPct / count).toFixed(1),
      avgAlphaPerEmp: +(totalAlphaDays / count).toFixed(1),
      totalHadirDays,
      totalAlphaDays,
      totalIzinDays,
      totalWorkMin,
      avgWorkMinPerEmp: Math.round(totalWorkMin / count),
      totalOvertimeMin,
      overtimeEmployees,
      totalLateMin,
      totalLateCount,
      totalEarlyLeaveMin,
      totalEarlyLeaveCount,
      totalNoClockIn,
      totalNoClockOut,
      statusTotals,
      byDepartment,
      dailyTrend,
      attendanceBuckets: buckets,
    };
  }

  /**
   * Compare two monthly reports (reportA = earlier month, reportB = later month).
   * Matches employees by ID (fallback to normalized nama).
   */
  function computeMonthComparison(reportA, reportB, deptFilter = 'ALL') {
    const filterFn = (e) => deptFilter === 'ALL' || e.departemen === deptFilter;
    const empsA = reportA.employees.filter(filterFn);
    const empsB = reportB.employees.filter(filterFn);

    const statsA = computeAnalytics(empsA, reportA.meta.dates);
    const statsB = computeAnalytics(empsB, reportB.meta.dates);

    const keyOf = (e) => (e.id ? `id:${String(e.id).trim()}` : `nm:${e.nama.toLowerCase()}`);
    const mapA = new Map(empsA.map((e) => [keyOf(e), e]));
    const mapB = new Map(empsB.map((e) => [keyOf(e), e]));
    const allKeys = new Set([...mapA.keys(), ...mapB.keys()]);

    const employeeDiffs = [];
    let improvedCount = 0;
    let declinedCount = 0;
    let stableCount = 0;

    allKeys.forEach((k) => {
      const a = mapA.get(k);
      const b = mapB.get(k);
      const ref = b || a;
      const pctA = a ? a.rekap.presentaseKehadiran : null;
      const pctB = b ? b.rekap.presentaseKehadiran : null;
      const alphaA = a ? a.rekap.alpha : null;
      const alphaB = b ? b.rekap.alpha : null;
      const hadirA = a ? a.rekap.kehadiran : null;
      const hadirB = b ? b.rekap.kehadiran : null;
      const workHrsA = a ? +(a.rekap.durasiKerjaMin / 60).toFixed(1) : null;
      const workHrsB = b ? +(b.rekap.durasiKerjaMin / 60).toFixed(1) : null;
      const otHrsA = a ? +(a.rekap.lemburMin / 60).toFixed(1) : null;
      const otHrsB = b ? +(b.rekap.lemburMin / 60).toFixed(1) : null;
      const lateA = a ? a.rekap.terlambatCount : null;
      const lateB = b ? b.rekap.terlambatCount : null;

      const matched = Boolean(a && b);
      const diffPct = matched ? +(pctB - pctA).toFixed(1) : null;
      const diffAlpha = matched ? alphaB - alphaA : null;
      const diffWorkHrs = matched ? +(workHrsB - workHrsA).toFixed(1) : null;

      let trend = 'only_one';
      if (matched) {
        if (diffPct > 0.5) {
          trend = 'up';
          improvedCount++;
        } else if (diffPct < -0.5) {
          trend = 'down';
          declinedCount++;
        } else {
          trend = 'stable';
          stableCount++;
        }
      }

      employeeDiffs.push({
        id: ref.id,
        nama: ref.nama,
        departemen: ref.departemen,
        empA: a || null,
        empB: b || null,
        matched,
        pctA,
        pctB,
        diffPct,
        hadirA,
        hadirB,
        alphaA,
        alphaB,
        diffAlpha,
        workHrsA,
        workHrsB,
        diffWorkHrs,
        otHrsA,
        otHrsB,
        lateA,
        lateB,
        trend,
      });
    });

    // Department comparison
    const deptNames = [...new Set([
      ...statsA.byDepartment.map((d) => d.departemen),
      ...statsB.byDepartment.map((d) => d.departemen),
    ])].sort();

    const deptMapA = new Map(statsA.byDepartment.map((d) => [d.departemen, d]));
    const deptMapB = new Map(statsB.byDepartment.map((d) => [d.departemen, d]));

    const byDepartment = deptNames.map((name) => {
      const da = deptMapA.get(name);
      const db = deptMapB.get(name);
      const avgPctA = da ? da.avgPct : 0;
      const avgPctB = db ? db.avgPct : 0;
      const alphaA = da ? da.alpha : 0;
      const alphaB = db ? db.alpha : 0;
      const avgAlphaA = da ? da.avgAlpha : 0;
      const avgAlphaB = db ? db.avgAlpha : 0;
      const workHoursA = da ? da.workHours : 0;
      const workHoursB = db ? db.workHours : 0;
      const overtimeHoursA = da ? da.overtimeHours : 0;
      const overtimeHoursB = db ? db.overtimeHours : 0;
      return {
        departemen: name,
        count: (db || da)?.count || 0,
        avgPctA,
        avgPctB,
        diffPct: +(avgPctB - avgPctA).toFixed(1),
        alphaA,
        alphaB,
        diffAlpha: alphaB - alphaA,
        avgAlphaA,
        avgAlphaB,
        workHoursA,
        workHoursB,
        overtimeHoursA,
        overtimeHoursB,
      };
    });

    return {
      metaA: reportA.meta,
      metaB: reportB.meta,
      statsA,
      statsB,
      summary: {
        diffAvgPct: +(statsB.avgAttendancePct - statsA.avgAttendancePct).toFixed(1),
        diffTotalAlpha: statsB.totalAlphaDays - statsA.totalAlphaDays,
        diffAvgAlpha: +(statsB.avgAlphaPerEmp - statsA.avgAlphaPerEmp).toFixed(1),
        diffZeroAlpha: statsB.zeroAlphaEmployees - statsA.zeroAlphaEmployees,
        diffWorkHours: +((statsB.totalWorkMin - statsA.totalWorkMin) / 60).toFixed(1),
        diffOvertimeHours: +((statsB.totalOvertimeMin - statsA.totalOvertimeMin) / 60).toFixed(1),
        diffLateCount: statsB.totalLateCount - statsA.totalLateCount,
        improvedCount,
        declinedCount,
        stableCount,
      },
      byDepartment,
      employeeDiffs,
    };
  }

  return {
    parseRows,
    parseArrayBuffer,
    computeAnalytics,
    computeMonthComparison,
    formatMinutes,
    parseDurationToMinutes,
    parseClockToDecimal,
  };
})();
