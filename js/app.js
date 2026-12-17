(function () {
  'use strict';

  const S = window.ShiftSchedule;
  const H = window.KrHolidays;

  const STORAGE_KEYS = {
    DEFAULT_TEAM: 'shift-app-default-team',
    COLOR_SCHEME: 'shift-app-color-scheme',
  };

  function safeGet(key, fallback) {
    try {
      const v = localStorage.getItem(key);
      return v !== null ? v : fallback;
    } catch (_) {
      return fallback;
    }
  }

  function safeSet(key, val) {
    try {
      if (val === null || val === undefined) localStorage.removeItem(key);
      else localStorage.setItem(key, val);
    } catch (_) {}
  }

  let today = S.getTodayLocal();
  let todayKey = S.toDateKey(today.year, today.month, today.day);
  const initialTeam = (() => {
    const saved = Number(safeGet(STORAGE_KEYS.DEFAULT_TEAM, String(S.DEFAULT_TEAM)));
    return S.TEAMS.includes(saved) ? saved : S.DEFAULT_TEAM;
  })();

  const state = {
    team: initialTeam,
    viewYear: today.year,
    viewMonth: today.month,
    selectedDateKey: todayKey,
    activeTab: 'calendar',
    lookupDateKey: todayKey,
    isSwiping: false,
    isAnimatingSwipe: false,
  };

  // Month pane HTML cache for near-0ms swipe CPU
  const paneHtmlCache = new Map();

  const el = {
    btnOpenDrawer: document.getElementById('btn-open-drawer'),
    headerMonthTitle: document.getElementById('header-month-title'),
    monthJumpInput: document.getElementById('month-jump-input'),
    btnTeamBadge: document.getElementById('btn-team-badge'),
    btnTopToday: document.getElementById('btn-top-today'),
    btnTopShare: document.getElementById('btn-top-share'),
    btnTopStats: document.getElementById('btn-top-stats'),

    views: {
      calendar: document.getElementById('view-calendar'),
      matrix: document.getElementById('view-matrix'),
      finder: document.getElementById('view-finder'),
      stats: document.getElementById('view-stats'),
    },
    navItems: Array.from(document.querySelectorAll('.nav-item')),

    swipeViewport: document.getElementById('calendar-swipe-viewport'),
    swipeTrack: document.getElementById('calendar-swipe-track'),
    panePrev: document.getElementById('calendar-pane-prev'),
    paneCurr: document.getElementById('calendar-pane-curr'),
    paneNext: document.getElementById('calendar-pane-next'),

    btnMatrixPrev: document.getElementById('btn-matrix-prev'),
    btnMatrixNext: document.getElementById('btn-matrix-next'),
    matrixTitle: document.getElementById('matrix-title'),
    matrixHint: document.getElementById('matrix-hint'),
    matrixTbody: document.getElementById('matrix-tbody'),
    matrixHeaders: Array.from(document.querySelectorAll('th[data-team-col]')),

    lookupDateInput: document.getElementById('lookup-date-input'),
    btnLookupJump: document.getElementById('btn-lookup-jump'),
    lookupResult: document.getElementById('lookup-result'),
    finderCompareTeam: document.getElementById('finder-compare-team'),
    finderShiftMode: document.getElementById('finder-shift-mode'),
    finderWeekendOnly: document.getElementById('finder-weekend-only'),
    finderResults: document.getElementById('finder-results'),

    statsTodayCard: document.getElementById('stats-today-card'),
    statsMonthTitle: document.getElementById('stats-month-title'),
    statsMonthGrid: document.getElementById('stats-month-grid'),
    statsMonthExtra: document.getElementById('stats-month-extra'),

    drawerDialog: document.getElementById('drawer-dialog'),
    drawerTeamGrid: document.getElementById('drawer-team-grid'),
    btnDrawerToday: document.getElementById('btn-drawer-today'),
    colorSchemeRadios: Array.from(document.querySelectorAll('input[name="colorScheme"]')),
    specVerifyChips: document.getElementById('spec-verify-chips'),

    dayDialog: document.getElementById('day-dialog'),
    dayDialogTitle: document.getElementById('day-dialog-title'),
    dayDialogSubtitle: document.getElementById('day-dialog-subtitle'),
    dayDialogSummary: document.getElementById('day-dialog-summary'),
    dayDialogCycle: document.getElementById('day-dialog-cycle'),
    dayDialogTeams: document.getElementById('day-dialog-teams'),

    toast: document.getElementById('toast'),
  };

  let toastTimer = null;
  function showToast(msg) {
    el.toast.textContent = msg;
    el.toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      el.toast.hidden = true;
    }, 2000);
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function getAdjacentMonth(year, month, delta) {
    let m = month + delta;
    let y = year;
    while (m < 1) {
      m += 12;
      y -= 1;
    }
    while (m > 12) {
      m -= 12;
      y += 1;
    }
    return { year: y, month: m };
  }

  function getCurrentThemeSetting() {
    const saved = safeGet(STORAGE_KEYS.COLOR_SCHEME, 'light');
    return saved === 'dark' || saved === 'system' ? saved : 'light';
  }

  function applyColorScheme(mode) {
    const meta = document.querySelector('meta[name="color-scheme"]');
    if (mode === 'dark') {
      meta.content = 'dark';
      safeSet(STORAGE_KEYS.COLOR_SCHEME, 'dark');
    } else if (mode === 'system') {
      meta.content = 'light dark';
      safeSet(STORAGE_KEYS.COLOR_SCHEME, 'system');
    } else {
      meta.content = 'light';
      safeSet(STORAGE_KEYS.COLOR_SCHEME, 'light');
    }
    syncThemeRadios();
  }

  function syncThemeRadios() {
    const current = getCurrentThemeSetting();
    for (const r of el.colorSchemeRadios) {
      r.checked = r.value === current;
    }
  }

  function installDialogLightDismissFallback() {
    if ('closedBy' in HTMLDialogElement.prototype) return;
    const outside = (e, dialog) => {
      const r = dialog.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };
    for (const dialog of document.querySelectorAll('dialog[closedby="any"]')) {
      let pressedOutside = false;
      dialog.addEventListener('pointerdown', (e) => {
        pressedOutside = outside(e, dialog);
      });
      dialog.addEventListener('pointerup', (e) => {
        if (pressedOutside && outside(e, dialog)) dialog.close();
      });
    }
  }

  function buildMonthPaneHtml(year, month) {
    const cacheKey = `${state.team}|${year}|${month}`;
    const cached = paneHtmlCache.get(cacheKey);
    if (cached) return cached;

    const grid = S.getMonthGrid(year, month, state.team);
    const html = grid.cells
      .map((cell) => {
        const holiday = H.getHolidayName(cell.dateKey);
        const lunar = !holiday ? H.getLunarMarker(cell.year, cell.month, cell.day) : null;
        const isToday = cell.dateKey === todayKey;

        const classes = ['cal-cell'];
        if (!cell.isCurrentMonth) classes.push('is-outside');
        if (isToday) classes.push('is-today');
        if (cell.weekday === 0) classes.push('is-sun');
        if (cell.weekday === 6) classes.push('is-sat');
        if (holiday) classes.push('is-holiday');

        const subLabel = holiday
          ? `<span class="cal-sub-label is-holiday-text">${escapeHtml(holiday)}</span>`
          : lunar
            ? `<span class="cal-sub-label">${escapeHtml(lunar)}</span>`
            : '';

        return `
          <button type="button" class="${classes.join(' ')}" data-date="${cell.dateKey}" data-outside="${!cell.isCurrentMonth}">
            <div class="cal-cell-top">
              <span class="cal-day-num">${cell.day}</span>
              ${subLabel}
            </div>
            <div class="cal-shift-wrap">
              <span class="shift-token" data-shift="${cell.code}">${cell.code}</span>
            </div>
          </button>
        `;
      })
      .join('');

    if (paneHtmlCache.size > 36) paneHtmlCache.clear();
    paneHtmlCache.set(cacheKey, html);
    return html;
  }

  function applySelectedCellClass(paneEl) {
    const prevSelected = paneEl.querySelector('.cal-cell.is-selected');
    if (prevSelected) prevSelected.classList.remove('is-selected');
    const target = paneEl.querySelector(`.cal-cell[data-date="${state.selectedDateKey}"][data-outside="false"]`);
    if (target) target.classList.add('is-selected');
  }

  function renderHeader() {
    el.headerMonthTitle.textContent = `${state.viewYear}. ${S.pad2(state.viewMonth)}`;
    el.monthJumpInput.value = `${state.viewYear}-${S.pad2(state.viewMonth)}`;
    el.btnTeamBadge.textContent = `${state.team}조`;
  }

  function renderCalendarPanes() {
    const prev = getAdjacentMonth(state.viewYear, state.viewMonth, -1);
    const next = getAdjacentMonth(state.viewYear, state.viewMonth, 1);

    el.panePrev.innerHTML = buildMonthPaneHtml(prev.year, prev.month);
    el.paneCurr.innerHTML = buildMonthPaneHtml(state.viewYear, state.viewMonth);
    el.paneNext.innerHTML = buildMonthPaneHtml(next.year, next.month);

    applySelectedCellClass(el.paneCurr);
  }

  function renderMatrix() {
    const daysInMonth = new Date(Date.UTC(state.viewYear, state.viewMonth, 0)).getUTCDate();
    el.matrixTitle.textContent = `${state.viewYear}. ${S.pad2(state.viewMonth)} 전체 조 비교`;
    el.matrixHint.textContent = `${state.team}조 강조 · 행을 눌러 상세 보기`;

    for (const th of el.matrixHeaders) {
      th.classList.toggle('is-highlight-col', Number(th.dataset.teamCol) === state.team);
    }

    const rows = [];
    for (let day = 1; day <= daysInMonth; day++) {
      const all = S.getAllTeamsShift({ year: state.viewYear, month: state.viewMonth, day });
      const holiday = H.getHolidayName(all.dateKey);
      const isToday = all.dateKey === todayKey;
      const dayClass = all.weekday === 0 || holiday ? 'sun' : all.weekday === 6 ? 'sat' : '';

      const cells = S.TEAMS.map((t) => {
        const s = all.byTeam[t];
        return `<td class="${t === state.team ? 'is-highlight-col' : ''}">
          <span class="shift-token shift-token-sm" data-shift="${s.code}">${s.code}</span>
        </td>`;
      }).join('');

      rows.push(`
        <tr class="${isToday ? 'is-today' : ''}" data-open-date="${all.dateKey}">
          <td class="sticky-col">
            <span class="matrix-date ${dayClass}">${all.month}/${all.day}(${all.weekdayKo})${all.isRepeatSunday ? '↻' : ''}</span>
          </td>
          ${cells}
        </tr>
      `);
    }
    el.matrixTbody.innerHTML = rows.join('');
  }

  function renderFinderControls() {
    const prevVal = el.finderCompareTeam.value;
    el.finderCompareTeam.innerHTML =
      `<option value="">비교 안 함 (${state.team}조만)</option>` +
      S.TEAMS.filter((t) => t !== state.team)
        .map((t) => `<option value="${t}" ${String(t) === prevVal ? 'selected' : ''}>${t}조와 함께 비교</option>`)
        .join('');
  }

  function renderLookup() {
    el.lookupDateInput.value = state.lookupDateKey;
    const parsed = S.parseDateKey(state.lookupDateKey);
    if (!parsed) return;
    const all = S.getAllTeamsShift(parsed);
    const mine = all.byTeam[state.team];
    const holiday = H.getHolidayName(all.dateKey);
    const diff = Math.round(
      (Date.UTC(parsed.year, parsed.month - 1, parsed.day) -
        Date.UTC(today.year, today.month - 1, today.day)) /
        86400000
    );
    const dday = diff === 0 ? '오늘' : diff > 0 ? `D-${diff}` : `D+${Math.abs(diff)}`;

    const teamsHtml = S.TEAMS.map((t) => {
      const s = all.byTeam[t];
      return `<div class="team-7-card ${t === state.team ? 'is-mine' : ''}">
        <span>${t}조</span>
        <span class="shift-token shift-token-sm" data-shift="${s.code}">${s.code}</span>
      </div>`;
    }).join('');

    el.lookupResult.innerHTML = `
      <div class="day-summary-row">
        <div>
          <strong>${mine.year}. ${S.pad2(mine.month)}. ${S.pad2(mine.day)} (${mine.weekdayKo}) · ${dday}</strong>
          <div class="muted-text">${state.team}조 ${mine.meta.shortLabel}${holiday ? ` · ${escapeHtml(holiday)}` : ''}${mine.isRepeatSunday ? ' · 격주반복' : ''}</div>
        </div>
        <span class="shift-token shift-token-lg" data-shift="${mine.code}">${mine.code}</span>
      </div>
      <div class="teams-7-grid" style="margin-block-start:8px;">${teamsHtml}</div>
    `;
  }

  function renderFinderList() {
    const compareVal = el.finderCompareTeam.value;
    const teamB = compareVal ? Number(compareVal) : null;
    const mode = el.finderShiftMode.value;
    const weekendOnly = el.finderWeekendOnly.checked;

    const codesMap = {
      rest: ['휴'],
      rest_off: ['휴', '비'],
      day: ['주'],
      night: ['야'],
    };
    const codes = codesMap[mode] || ['휴'];

    const matches = S.findMatchingDays(today, {
      teamA: state.team,
      teamB,
      codesA: codes,
      codesB: codes,
      weekendOnly,
      days: 180,
      limit: 24,
    });

    if (matches.length === 0) {
      el.finderResults.innerHTML = '<p class="muted-text">향후 180일 내 조건에 맞는 날짜가 없습니다.</p>';
      return;
    }

    el.finderResults.innerHTML = matches
      .map(({ shiftA, shiftB, daysUntil }) => {
        const holiday = H.getHolidayName(shiftA.dateKey);
        const dday = daysUntil === 0 ? '오늘' : `D-${daysUntil}`;
        const dayClass = shiftA.weekday === 0 || holiday ? 'sun' : shiftA.weekday === 6 ? 'sat' : '';

        return `
          <button type="button" class="finder-item" data-jump-date="${shiftA.dateKey}">
            <div class="finder-item-left">
              <span class="matrix-date ${dayClass}">${shiftA.year}.${S.pad2(shiftA.month)}.${S.pad2(shiftA.day)}(${shiftA.weekdayKo})</span>
              ${holiday ? `<span class="dday-pill">${escapeHtml(holiday)}</span>` : ''}
            </div>
            <div class="finder-item-right">
              <span class="shift-token shift-token-sm" data-shift="${shiftA.code}">${shiftA.code}</span>
              ${shiftB ? `<span class="shift-token shift-token-sm" data-shift="${shiftB.code}">${shiftB.code}</span>` : ''}
              <span class="dday-pill">${dday}</span>
            </div>
          </button>
        `;
      })
      .join('');
  }

  function renderStats() {
    const todayShift = S.getShift(today, state.team);
    const nextRest = S.findNextShift(today, state.team, '휴');
    const grid = S.getMonthGrid(state.viewYear, state.viewMonth, state.team);

    el.statsTodayCard.innerHTML = `
      <h2 class="card-title">오늘 근무 요약 (${state.team}조)</h2>
      <div class="day-summary-row">
        <div>
          <strong>${todayShift.year}. ${S.pad2(todayShift.month)}. ${S.pad2(todayShift.day)} (${todayShift.weekdayKo})</strong>
          <div class="muted-text">
            98일 순환 ${todayShift.cycleDayNumber}일차 ·
            ${todayShift.code === '휴' ? '오늘 휴무!' : nextRest ? `다음 휴무 ${nextRest.month}/${nextRest.day}(${nextRest.weekdayKo}) D-${nextRest.daysUntil}` : '-'}
          </div>
        </div>
        <span class="shift-token shift-token-lg" data-shift="${todayShift.code}">${todayShift.code}</span>
      </div>
    `;

    el.statsMonthTitle.textContent = `${grid.year}년 ${grid.month}월 근무 통계 (${state.team}조)`;
    el.statsMonthGrid.innerHTML = ['주', '야', '비', '휴']
      .map(
        (code) => `
        <div class="stat-box">
          <span class="shift-token shift-token-sm" data-shift="${code}">${code}</span>
          <span class="stat-count">${grid.stats[code]}일</span>
        </div>
      `
      )
      .join('');
    el.statsMonthExtra.textContent = `총 근무 ${grid.stats['주'] + grid.stats['야']}일 · 주말 휴무 ${grid.stats.weekendRest}일 · 격주 일요일 반복 ${grid.stats.repeatSundays}회`;
  }

  function renderDrawerContent() {
    el.drawerTeamGrid.innerHTML = S.TEAMS.map(
      (t) => `<button type="button" class="team-pill-btn ${t === state.team ? 'is-active' : ''}" data-pick-team="${t}">${t}조</button>`
    ).join('');

    const verifyDates = ['2026-12-17', '2026-12-18', '2026-12-19', '2026-12-20', '2026-12-21'];
    el.specVerifyChips.innerHTML = verifyDates
      .map((dk) => {
        const s = S.getShift(dk, 6);
        return `<span class="verify-pill">${s.month}/${s.day}(${s.weekdayKo})=${s.code}${s.isRepeatSunday ? '↻' : ''}</span>`;
      })
      .join('');

    syncThemeRadios();
  }

  function renderActiveTab() {
    if (state.activeTab === 'calendar') {
      renderCalendarPanes();
    } else if (state.activeTab === 'matrix') {
      renderMatrix();
    } else if (state.activeTab === 'finder') {
      renderFinderControls();
      renderLookup();
      renderFinderList();
    } else if (state.activeTab === 'stats') {
      renderStats();
    }
  }

  function renderAll() {
    renderHeader();
    renderActiveTab();
  }

  function switchTab(tabName) {
    if (state.activeTab === tabName) return;
    state.activeTab = tabName;
    for (const btn of el.navItems) {
      btn.setAttribute('aria-selected', String(btn.dataset.tab === tabName));
    }
    for (const [k, section] of Object.entries(el.views)) {
      section.hidden = k !== tabName;
    }
    renderActiveTab();
  }

  function jumpToToday() {
    state.viewYear = today.year;
    state.viewMonth = today.month;
    state.selectedDateKey = todayKey;
    if (state.activeTab !== 'calendar') {
      switchTab('calendar');
      renderHeader();
    } else {
      renderAll();
    }
    showToast('오늘 날짜로 이동했습니다.');
  }

  function animateMonthShift(delta) {
    if (state.activeTab !== 'calendar') {
      const next = getAdjacentMonth(state.viewYear, state.viewMonth, delta);
      state.viewYear = next.year;
      state.viewMonth = next.month;
      renderAll();
      return;
    }

    if (state.isAnimatingSwipe) return;
    state.isAnimatingSwipe = true;

    const targetPercent = delta > 0 ? -66.666667 : 0;
    el.swipeTrack.classList.remove('is-dragging');
    el.swipeTrack.classList.add('is-animating');
    el.swipeTrack.style.transform = `translate3d(${targetPercent}%, 0, 0)`;

    let finished = false;
    const finish = () => {
      if (finished) return;
      finished = true;
      el.swipeTrack.removeEventListener('transitionend', finish);
      el.swipeTrack.classList.remove('is-animating');
      const target = getAdjacentMonth(state.viewYear, state.viewMonth, delta);
      state.viewYear = target.year;
      state.viewMonth = target.month;
      renderHeader();
      renderCalendarPanes();
      el.swipeTrack.style.transform = 'translate3d(-33.333333%, 0, 0)';
      state.isAnimatingSwipe = false;
    };

    el.swipeTrack.addEventListener('transitionend', finish, { once: true });
    setTimeout(finish, 260);
  }

  function initCalendarSwipe() {
    let active = false;
    let startX = 0;
    let startY = 0;
    let startTime = 0;
    let currentDx = 0;
    let lockedHorizontal = null;
    let suppressNextClick = false;

    function onStart(clientX, clientY) {
      if (state.isAnimatingSwipe) return;
      active = true;
      startX = clientX;
      startY = clientY;
      startTime = Date.now();
      currentDx = 0;
      lockedHorizontal = null;
      el.swipeTrack.classList.remove('is-animating');
    }

    function onMove(clientX, clientY, preventDefaultFn) {
      if (!active) return;
      const dx = clientX - startX;
      const dy = clientY - startY;

      if (lockedHorizontal === null) {
        if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
        lockedHorizontal = Math.abs(dx) > Math.abs(dy);
        if (lockedHorizontal) el.swipeTrack.classList.add('is-dragging');
      }

      if (!lockedHorizontal) return;
      if (preventDefaultFn) preventDefaultFn();
      currentDx = dx;
      state.isSwiping = true;

      const width = el.swipeViewport.clientWidth || 360;
      const clampedDx = Math.max(-width * 0.95, Math.min(width * 0.95, dx));
      el.swipeTrack.style.transform = `translate3d(calc(-33.333333% + ${clampedDx}px), 0, 0)`;
    }

    function onEnd() {
      if (!active) return;
      active = false;
      el.swipeTrack.classList.remove('is-dragging');

      if (!lockedHorizontal || !state.isSwiping) {
        state.isSwiping = false;
        return;
      }

      suppressNextClick = true;
      setTimeout(() => {
        suppressNextClick = false;
      }, 80);

      const width = el.swipeViewport.clientWidth || 360;
      const elapsed = Math.max(1, Date.now() - startTime);
      const velocity = Math.abs(currentDx) / elapsed;
      const shouldCommit = Math.abs(currentDx) > width * 0.22 || (Math.abs(currentDx) > 28 && velocity > 0.35);

      state.isSwiping = false;

      if (shouldCommit) {
        animateMonthShift(currentDx < 0 ? 1 : -1);
      } else {
        el.swipeTrack.classList.add('is-animating');
        el.swipeTrack.style.transform = 'translate3d(-33.333333%, 0, 0)';
        setTimeout(() => el.swipeTrack.classList.remove('is-animating'), 240);
      }
    }

    el.swipeViewport.addEventListener(
      'touchstart',
      (e) => {
        if (e.touches.length === 1) onStart(e.touches[0].clientX, e.touches[0].clientY);
      },
      { passive: true }
    );
    el.swipeViewport.addEventListener(
      'touchmove',
      (e) => {
        if (e.touches.length === 1) onMove(e.touches[0].clientX, e.touches[0].clientY, () => e.preventDefault());
      },
      { passive: false }
    );
    el.swipeViewport.addEventListener('touchend', onEnd, { passive: true });
    el.swipeViewport.addEventListener('touchcancel', onEnd, { passive: true });

    function onMouseMove(e) {
      onMove(e.clientX, e.clientY, () => e.preventDefault());
    }
    function onMouseUp() {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
      onEnd();
    }
    el.swipeViewport.addEventListener('mousedown', (e) => {
      if (e.button !== 0) return;
      onStart(e.clientX, e.clientY);
      window.addEventListener('mousemove', onMouseMove);
      window.addEventListener('mouseup', onMouseUp);
    });

    el.paneCurr.addEventListener('click', (e) => {
      if (suppressNextClick) return;
      const cell = e.target.closest('.cal-cell');
      if (!cell) return;
      const dateKey = cell.dataset.date;
      if (cell.dataset.outside === 'true') {
        const parsed = S.parseDateKey(dateKey);
        if (parsed) {
          state.viewYear = parsed.year;
          state.viewMonth = parsed.month;
          state.selectedDateKey = dateKey;
          renderHeader();
          renderCalendarPanes();
        }
        return;
      }

      state.selectedDateKey = dateKey;
      applySelectedCellClass(el.paneCurr);
      openDayDialog(dateKey);
    });
  }

  function openDayDialog(dateKey) {
    const parsed = S.parseDateKey(dateKey);
    if (!parsed) return;

    const all = S.getAllTeamsShift(parsed);
    const mine = all.byTeam[state.team];
    const holiday = H.getHolidayName(dateKey);

    el.dayDialogTitle.textContent = `${mine.year}. ${S.pad2(mine.month)}. ${S.pad2(mine.day)} (${mine.weekdayKo})`;
    el.dayDialogSubtitle.textContent = holiday
      ? `${holiday} · 98일 순환 ${mine.cycleDayNumber}일차`
      : `98일 순환 ${mine.cycleDayNumber}일차`;

    el.dayDialogSummary.innerHTML = `
      <div>
        <div class="muted-text">${state.team}조 근무</div>
        <strong style="font-size:1.05rem;">${mine.meta.shortLabel}</strong>
      </div>
      <span class="shift-token shift-token-lg" data-shift="${mine.code}">${mine.code}</span>
    `;

    let cycleText = `기준일 대비 d=${mine.daysSinceEpoch}일 · 주기 i=${mine.cycleIndex} · step=${mine.step}`;
    if (mine.isConvertedFromOff) {
      cycleText += ' · 격주 일요일 반복 (비번 → 휴무 전환)';
    } else if (mine.isRepeatSunday) {
      cycleText += ' · 격주 일요일 반복 (전날 단계 유지)';
    }
    el.dayDialogCycle.textContent = cycleText;

    el.dayDialogTeams.innerHTML = S.TEAMS.map((t) => {
      const s = all.byTeam[t];
      return `
        <div class="team-7-card ${t === state.team ? 'is-mine' : ''}">
          <span>${t}조</span>
          <span class="shift-token shift-token-sm" data-shift="${s.code}">${s.code}</span>
        </div>
      `;
    }).join('');

    el.dayDialog.showModal();
  }

  async function shareCurrentMonth() {
    const grid = S.getMonthGrid(state.viewYear, state.viewMonth, state.team);
    const summary = `${grid.year}년 ${grid.month}월 ${state.team}조 근무표 (주 ${grid.stats['주']} · 야 ${grid.stats['야']} · 비 ${grid.stats['비']} · 휴 ${grid.stats['휴']})`;

    if (navigator.share) {
      try {
        await navigator.share({ title: `${state.team}조 근무표`, text: summary, url: window.location.href });
        return;
      } catch (_) {}
    }

    if (navigator.clipboard && navigator.clipboard.writeText) {
      try {
        await navigator.clipboard.writeText(`${summary}\n${window.location.href}`);
        showToast('근무표 링크와 요약을 복사했습니다.');
        return;
      } catch (_) {}
    }
    showToast(summary);
  }

  function bindEvents() {
    el.btnOpenDrawer.addEventListener('click', () => {
      renderDrawerContent();
      el.drawerDialog.showModal();
    });
    el.btnTeamBadge.addEventListener('click', () => {
      renderDrawerContent();
      el.drawerDialog.showModal();
    });
    el.btnTopToday.addEventListener('click', jumpToToday);
    el.btnTopShare.addEventListener('click', shareCurrentMonth);
    el.btnTopStats.addEventListener('click', () => switchTab('stats'));

    el.monthJumpInput.addEventListener('change', () => {
      const m = /^(\d{4})-(\d{2})$/.exec(el.monthJumpInput.value);
      if (m) {
        state.viewYear = Number(m[1]);
        state.viewMonth = Number(m[2]);
        renderAll();
      }
    });

    for (const btn of el.navItems) {
      btn.addEventListener('click', () => switchTab(btn.dataset.tab));
    }

    el.btnMatrixPrev.addEventListener('click', () => animateMonthShift(-1));
    el.btnMatrixNext.addEventListener('click', () => animateMonthShift(1));

    el.drawerTeamGrid.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-pick-team]');
      if (!btn) return;
      state.team = Number(btn.dataset.pickTeam);
      safeSet(STORAGE_KEYS.DEFAULT_TEAM, String(state.team));
      renderDrawerContent();
      renderAll();
      showToast(`${state.team}조 근무표로 변경했습니다.`);
    });

    el.btnDrawerToday.addEventListener('click', () => {
      el.drawerDialog.close();
      jumpToToday();
    });

    for (const radio of el.colorSchemeRadios) {
      radio.addEventListener('change', () => {
        if (radio.checked) applyColorScheme(radio.value);
      });
    }

    document.addEventListener('click', (e) => {
      const openDate = e.target.closest('[data-open-date]');
      if (openDate) {
        openDayDialog(openDate.dataset.openDate);
        return;
      }

      const jumpDate = e.target.closest('[data-jump-date]');
      if (jumpDate) {
        const dk = jumpDate.dataset.jumpDate;
        const parsed = S.parseDateKey(dk);
        if (parsed) {
          state.viewYear = parsed.year;
          state.viewMonth = parsed.month;
          state.selectedDateKey = dk;
          switchTab('calendar');
          renderHeader();
          renderCalendarPanes();
          openDayDialog(dk);
        }
      }
    });

    el.lookupDateInput.addEventListener('change', () => {
      state.lookupDateKey = el.lookupDateInput.value;
      renderLookup();
    });
    el.btnLookupJump.addEventListener('click', () => {
      const parsed = S.parseDateKey(el.lookupDateInput.value);
      if (!parsed) return;
      state.viewYear = parsed.year;
      state.viewMonth = parsed.month;
      state.selectedDateKey = el.lookupDateInput.value;
      switchTab('calendar');
      renderHeader();
      renderCalendarPanes();
    });
    el.finderCompareTeam.addEventListener('change', renderFinderList);
    el.finderShiftMode.addEventListener('change', renderFinderList);
    el.finderWeekendOnly.addEventListener('change', renderFinderList);

    document.addEventListener('keydown', (e) => {
      if (el.drawerDialog.open || el.dayDialog.open) return;
      const tag = document.activeElement && document.activeElement.tagName;
      if (tag === 'INPUT' || tag === 'SELECT') return;
      if (state.activeTab === 'calendar' || state.activeTab === 'matrix') {
        if (e.key === 'ArrowLeft') {
          e.preventDefault();
          animateMonthShift(-1);
        } else if (e.key === 'ArrowRight') {
          e.preventDefault();
          animateMonthShift(1);
        }
      }
    });

    for (const d of [el.drawerDialog, el.dayDialog]) {
      d.addEventListener('close', () => {
        d.returnValue = '';
      });
    }
  }

  installDialogLightDismissFallback();
  initCalendarSwipe();
  bindEvents();
  renderAll();

  // 자정이 지나 앱으로 복귀했을 때 '오늘' 표시 자동 갱신 (타이머 0, 복귀 시 1회만 확인)
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return;
    const now = S.getTodayLocal();
    const nowKey = S.toDateKey(now.year, now.month, now.day);
    if (nowKey !== todayKey) {
      const wasSelectingPrevToday = state.selectedDateKey === todayKey;
      today = now;
      todayKey = nowKey;
      if (wasSelectingPrevToday) state.selectedDateKey = todayKey;
      paneHtmlCache.clear();
      renderAll();
    }
  });

  // 오프라인 동작용 Service Worker 등록 (http/https 환경에서만)
  if ('serviceWorker' in navigator && window.location.protocol !== 'file:') {
    window.addEventListener(
      'load',
      () => {
        navigator.serviceWorker.register('./sw.js').catch(() => {});
      },
      { once: true }
    );
  }
})();
