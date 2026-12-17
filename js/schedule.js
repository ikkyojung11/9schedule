/**
 * 7조 2교대 (98일 순환) 근무표 계산 엔진
 *
 * 사양:
 * - 기본 7일 순환: ['주', '주', '야', '비', '야', '비', '휴']
 * - 기준일: 2026-05-01(금)
 * - 기준일 조별 시작 인덱스(0~6): 1조=2, 2조=3, 3조=4, 4조=5, 5조=6, 6조=0, 7조=1
 * - 격주 일요일 반복 규칙:
 *   - d = 대상일 - 2026-05-01 (일수)
 *   - i = ((d % 98) + 98) % 98
 *   - i % 14 === 9 인 날(2026-05-10 일요일부터 14일마다)은 전날(토요일)과 같은 단계를 반복하며, '비'는 '휴'로 변경
 *   - step = i - Math.floor((i + 4) / 14) - (i % 14 === 9 ? 1 : 0)
 *   - 근무코드 = BASE[(시작인덱스 + step) % 7], 단 (i % 14 === 9 && 근무코드 === '비')이면 '휴'
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.ShiftSchedule = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const BASE = Object.freeze(['주', '주', '야', '비', '야', '비', '휴']);
  const CYCLE_DAYS = 98;
  const REPEAT_INTERVAL = 14;
  const REPEAT_MOD = 9;
  const MS_PER_DAY = 86400000;
  const EPOCH = Object.freeze({ year: 2026, month: 5, day: 1 });
  const EPOCH_UTC = Date.UTC(EPOCH.year, EPOCH.month - 1, EPOCH.day);

  const TEAM_START_INDEX = Object.freeze({
    1: 2,
    2: 3,
    3: 4,
    4: 5,
    5: 6,
    6: 0,
    7: 1,
  });

  const TEAMS = Object.freeze([1, 2, 3, 4, 5, 6, 7]);
  const DEFAULT_TEAM = 6;

  const SHIFT_META = Object.freeze({
    주: Object.freeze({
      code: '주',
      label: '주간',
      shortLabel: '주간근무',
      description: '주간 근무일',
      key: 'day',
      isWork: true,
      isRest: false,
    }),
    야: Object.freeze({
      code: '야',
      label: '야간',
      shortLabel: '야간근무',
      description: '야간 근무일',
      key: 'night',
      isWork: true,
      isRest: false,
    }),
    비: Object.freeze({
      code: '비',
      label: '비번',
      shortLabel: '비번',
      description: '야간 퇴근 후 비번',
      key: 'off',
      isWork: false,
      isRest: true,
    }),
    휴: Object.freeze({
      code: '휴',
      label: '휴무',
      shortLabel: '휴무',
      description: '정기 휴무일',
      key: 'rest',
      isWork: false,
      isRest: true,
    }),
  });

  const WEEKDAYS_KO = Object.freeze(['일', '월', '화', '수', '목', '금', '토']);

  function pad2(n) {
    return String(n).padStart(2, '0');
  }

  function toDateKey(year, month, day) {
    return `${year}-${pad2(month)}-${pad2(day)}`;
  }

  function parseDateKey(dateKey) {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dateKey).trim());
    if (!match) return null;
    const year = Number(match[1]);
    const month = Number(match[2]);
    const day = Number(match[3]);
    const check = new Date(Date.UTC(year, month - 1, day));
    if (
      check.getUTCFullYear() !== year ||
      check.getUTCMonth() !== month - 1 ||
      check.getUTCDate() !== day
    ) {
      return null;
    }
    return { year, month, day };
  }

  function normalizeDateInput(input) {
    if (typeof input === 'string') {
      const parsed = parseDateKey(input);
      if (!parsed) throw new Error(`Invalid date string: ${input}`);
      return parsed;
    }
    if (input instanceof Date) {
      return {
        year: input.getFullYear(),
        month: input.getMonth() + 1,
        day: input.getDate(),
      };
    }
    if (input && typeof input === 'object' && 'year' in input && 'month' in input && 'day' in input) {
      return {
        year: Number(input.year),
        month: Number(input.month),
        day: Number(input.day),
      };
    }
    throw new Error('Unsupported date input');
  }

  function addDays(dateInput, deltaDays) {
    const { year, month, day } = normalizeDateInput(dateInput);
    const utc = Date.UTC(year, month - 1, day + deltaDays);
    const d = new Date(utc);
    return {
      year: d.getUTCFullYear(),
      month: d.getUTCMonth() + 1,
      day: d.getUTCDate(),
    };
  }

  function getWeekday(dateInput) {
    const { year, month, day } = normalizeDateInput(dateInput);
    return new Date(Date.UTC(year, month - 1, day)).getUTCDay();
  }

  function getTodayLocal() {
    const now = new Date();
    return {
      year: now.getFullYear(),
      month: now.getMonth() + 1,
      day: now.getDate(),
    };
  }

  function getCycleInfo(dateInput) {
    const { year, month, day } = normalizeDateInput(dateInput);
    const targetUtc = Date.UTC(year, month - 1, day);
    const d = Math.round((targetUtc - EPOCH_UTC) / MS_PER_DAY);
    const i = ((d % CYCLE_DAYS) + CYCLE_DAYS) % CYCLE_DAYS;
    const isRepeatSunday = i % REPEAT_INTERVAL === REPEAT_MOD;
    const step = i - Math.floor((i + 4) / REPEAT_INTERVAL) - (isRepeatSunday ? 1 : 0);
    const weekday = new Date(targetUtc).getUTCDay();

    return {
      year,
      month,
      day,
      dateKey: toDateKey(year, month, day),
      weekday,
      weekdayKo: WEEKDAYS_KO[weekday],
      daysSinceEpoch: d,
      cycleIndex: i, // 0..97
      cycleDayNumber: i + 1, // 1..98
      isRepeatSunday,
      step,
    };
  }

  function getShift(dateInput, team = DEFAULT_TEAM) {
    const teamNum = Number(team);
    if (!(teamNum in TEAM_START_INDEX)) {
      throw new Error(`Invalid team: ${team}. Expected 1..7.`);
    }
    const cycle = getCycleInfo(dateInput);
    const startIndex = TEAM_START_INDEX[teamNum];
    const baseIndex = (((startIndex + cycle.step) % BASE.length) + BASE.length) % BASE.length;
    const rawCode = BASE[baseIndex];
    const isConvertedFromOff = cycle.isRepeatSunday && rawCode === '비';
    const code = isConvertedFromOff ? '휴' : rawCode;

    return {
      ...cycle,
      team: teamNum,
      startIndex,
      baseIndex,
      rawCode,
      code,
      isConvertedFromOff,
      meta: SHIFT_META[code],
    };
  }

  function getAllTeamsShift(dateInput) {
    const cycle = getCycleInfo(dateInput);
    const byTeam = {};
    const groups = { 주: [], 야: [], 비: [], 휴: [] };

    for (const team of TEAMS) {
      const shift = getShift(cycle, team);
      byTeam[team] = shift;
      groups[shift.code].push(team);
    }

    return {
      ...cycle,
      byTeam,
      groups,
    };
  }

  function getMonthGrid(year, month, team = DEFAULT_TEAM) {
    const firstWeekday = getWeekday({ year, month, day: 1 });
    const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
    const totalCells = Math.ceil((firstWeekday + daysInMonth) / 7) * 7;

    const cells = [];
    const stats = {
      주: 0,
      야: 0,
      비: 0,
      휴: 0,
      repeatSundays: 0,
      weekendRest: 0,
      totalDays: daysInMonth,
    };

    for (let idx = 0; idx < totalCells; idx++) {
      const dayOffset = idx - firstWeekday;
      const dateObj = addDays({ year, month, day: 1 }, dayOffset);
      const isCurrentMonth = dateObj.year === year && dateObj.month === month;
      const shift = getShift(dateObj, team);

      if (isCurrentMonth) {
        stats[shift.code] += 1;
        if (shift.isRepeatSunday) stats.repeatSundays += 1;
        if ((shift.weekday === 0 || shift.weekday === 6) && shift.code === '휴') {
          stats.weekendRest += 1;
        }
      }

      cells.push({
        ...shift,
        isCurrentMonth,
      });
    }

    return {
      year,
      month,
      team: Number(team),
      cells,
      stats,
    };
  }

  function findNextShift(fromDateInput, team, targetCodes, maxDays = 100) {
    const codes = Array.isArray(targetCodes) ? targetCodes : [targetCodes];
    const start = normalizeDateInput(fromDateInput);
    for (let offset = 1; offset <= maxDays; offset++) {
      const dateObj = addDays(start, offset);
      const shift = getShift(dateObj, team);
      if (codes.includes(shift.code)) {
        return { ...shift, daysUntil: offset };
      }
    }
    return null;
  }

  function findMatchingDays(fromDateInput, options = {}) {
    const {
      teamA = DEFAULT_TEAM,
      teamB = null,
      codesA = ['휴'],
      codesB = ['휴'],
      weekendOnly = false,
      days = 98,
      limit = 20,
    } = options;

    const start = normalizeDateInput(fromDateInput);
    const results = [];

    for (let offset = 0; offset < days && results.length < limit; offset++) {
      const dateObj = addDays(start, offset);
      const shiftA = getShift(dateObj, teamA);
      if (weekendOnly && shiftA.weekday !== 0 && shiftA.weekday !== 6) continue;
      if (!codesA.includes(shiftA.code)) continue;

      if (teamB != null) {
        const shiftB = getShift(dateObj, teamB);
        if (!codesB.includes(shiftB.code)) continue;
        results.push({ shiftA, shiftB, daysUntil: offset });
      } else {
        results.push({ shiftA, shiftB: null, daysUntil: offset });
      }
    }

    return results;
  }

  return Object.freeze({
    BASE,
    CYCLE_DAYS,
    EPOCH,
    TEAM_START_INDEX,
    TEAMS,
    DEFAULT_TEAM,
    SHIFT_META,
    WEEKDAYS_KO,
    pad2,
    toDateKey,
    parseDateKey,
    normalizeDateInput,
    addDays,
    getWeekday,
    getTodayLocal,
    getCycleInfo,
    getShift,
    getAllTeamsShift,
    getMonthGrid,
    findNextShift,
    findMatchingDays,
  });
});
