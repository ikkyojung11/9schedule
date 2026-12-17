/**
 * 대한민국 법정공휴일·대체공휴일 (2025 ~ 2028) 및 음력 초하루/보름(1일·15일) 표시 유틸리티
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) {
    module.exports = factory();
  } else {
    root.KrHolidays = factory();
  }
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const FIXED_HOLIDAYS = Object.freeze({
    '01-01': '1월1일',
    '03-01': '삼일절',
    '05-05': '어린이날',
    '06-06': '현충일',
    '08-15': '광복절',
    '10-03': '개천절',
    '10-09': '한글날',
    '12-25': '성탄절',
  });

  const YEAR_SPECIFIC_HOLIDAYS = Object.freeze({
    // 2025
    '2025-01-28': '설날연휴',
    '2025-01-29': '설날',
    '2025-01-30': '설날연휴',
    '2025-03-03': '대체휴일',
    '2025-05-05': '어린이날',
    '2025-05-06': '대체휴일',
    '2025-10-05': '추석연휴',
    '2025-10-06': '추석',
    '2025-10-07': '추석연휴',
    '2025-10-08': '대체휴일',

    // 2026
    '2026-02-16': '설날연휴',
    '2026-02-17': '설날',
    '2026-02-18': '설날연휴',
    '2026-03-02': '대체휴일',
    '2026-05-24': '석가탄신',
    '2026-05-25': '대체휴일',
    '2026-06-03': '지방선거',
    '2026-08-17': '대체휴일',
    '2026-09-24': '추석연휴',
    '2026-09-25': '추석',
    '2026-09-26': '추석연휴',
    '2026-10-05': '대체휴일',

    // 2027
    '2027-02-06': '설날연휴',
    '2027-02-07': '설날',
    '2027-02-08': '설날연휴',
    '2027-02-09': '대체휴일',
    '2027-05-13': '석가탄신',
    '2027-08-16': '대체휴일',
    '2027-09-14': '추석연휴',
    '2027-09-15': '추석',
    '2027-09-16': '추석연휴',
    '2027-10-04': '대체휴일',
    '2027-10-11': '대체휴일',
    '2027-12-27': '대체휴일',

    // 2028
    '2028-01-26': '설날연휴',
    '2028-01-27': '설날',
    '2028-01-28': '설날연휴',
    '2028-04-12': '국회선거',
    '2028-05-02': '석가탄신',
    '2028-10-02': '추석연휴',
    '2028-10-03': '추석',
    '2028-10-04': '추석연휴',
    '2028-10-05': '대체휴일',
  });

  let lunarFormatter = null;
  try {
    lunarFormatter = new Intl.DateTimeFormat('en-u-ca-chinese', {
      month: 'numeric',
      day: 'numeric',
      timeZone: 'UTC',
    });
  } catch (_) {
    lunarFormatter = null;
  }

  const lunarCache = new Map();

  function getHolidayName(dateKey) {
    if (!dateKey || typeof dateKey !== 'string') return null;
    if (YEAR_SPECIFIC_HOLIDAYS[dateKey]) {
      return YEAR_SPECIFIC_HOLIDAYS[dateKey];
    }
    const mmdd = dateKey.slice(5);
    return FIXED_HOLIDAYS[mmdd] || null;
  }

  function getLunarMarker(year, month, day) {
    if (!lunarFormatter) return null;
    const key = `${year}-${month}-${day}`;
    if (lunarCache.has(key)) return lunarCache.get(key);

    let marker = null;
    try {
      const parts = lunarFormatter.formatToParts(new Date(Date.UTC(year, month - 1, day)));
      const monthRaw = (parts.find((p) => p.type === 'month') || {}).value || '';
      const dayRaw = (parts.find((p) => p.type === 'day') || {}).value || '';
      const lunarDay = parseInt(dayRaw, 10);
      const lunarMonth = parseInt(monthRaw, 10);

      if ((lunarDay === 1 || lunarDay === 15) && !Number.isNaN(lunarMonth)) {
        const isLeap = /bis/i.test(monthRaw);
        const mm = String(lunarMonth).padStart(2, '0');
        const dd = String(lunarDay).padStart(2, '0');
        marker = isLeap ? `윤${mm}.${dd}` : `${mm}.${dd}`;
      }
    } catch (_) {
      marker = null;
    }

    lunarCache.set(key, marker);
    return marker;
  }

  return Object.freeze({
    getHolidayName,
    getLunarMarker,
  });
});
