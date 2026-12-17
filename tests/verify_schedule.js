'use strict';

const assert = require('node:assert/strict');
const S = require('../js/schedule.js');
const H = require('../js/holidays.js');

// 1. 기준일 (2026-05-01 금요일) 및 조별 시작 인덱스 검증
const epochAll = S.getAllTeamsShift('2026-05-01');
assert.equal(epochAll.weekday, 5, '2026-05-01 must be Friday');
assert.equal(epochAll.weekdayKo, '금');
assert.equal(epochAll.daysSinceEpoch, 0);
assert.equal(epochAll.cycleIndex, 0);
assert.equal(epochAll.step, 0);
assert.equal(epochAll.isRepeatSunday, false);

const expectedEpoch = { 1: '야', 2: '비', 3: '야', 4: '비', 5: '휴', 6: '주', 7: '주' };
for (const team of S.TEAMS) {
  assert.equal(epochAll.byTeam[team].code, expectedEpoch[team], `Epoch team ${team} mismatch`);
}

// 2. 사용자 제공 검산 날짜 (6조 기준 2026-12-17 ~ 2026-12-21)
const userChecks = [
  ['2026-12-17', '목', '야', false],
  ['2026-12-18', '금', '비', false],
  ['2026-12-19', '토', '휴', false],
  ['2026-12-20', '일', '휴', true],
  ['2026-12-21', '월', '주', false],
];
for (const [dateKey, expectedDay, expectedCode, expectedRepeat] of userChecks) {
  const r = S.getShift(dateKey, 6);
  assert.equal(r.weekdayKo, expectedDay, `${dateKey} weekday`);
  assert.equal(r.code, expectedCode, `${dateKey} code`);
  assert.equal(r.isRepeatSunday, expectedRepeat, `${dateKey} repeat flag`);
}

// 3. 첫 격주 반복 일요일 (2026-05-10) 및 '비' -> '휴' 변환 검증
const sat = S.getAllTeamsShift('2026-05-09');
const sun = S.getAllTeamsShift('2026-05-10');
const mon = S.getAllTeamsShift('2026-05-11');
assert.equal(sun.weekdayKo, '일');
assert.equal(sun.cycleIndex, 9);
assert.equal(sun.isRepeatSunday, true);
assert.equal(sun.step, sat.step);
assert.equal(mon.step, sat.step + 1);

let convertedCount = 0;
for (const team of S.TEAMS) {
  const satShift = sat.byTeam[team];
  const sunShift = sun.byTeam[team];
  if (satShift.code === '비') {
    assert.equal(sunShift.code, '휴');
    assert.equal(sunShift.isConvertedFromOff, true);
    convertedCount++;
  } else {
    assert.equal(sunShift.code, satShift.code);
    assert.equal(sunShift.isConvertedFromOff, false);
  }
}
assert.equal(convertedCount, 2);

// 4. 300일 연속 검증 (과거 음수 d 포함)
for (let d = -120; d <= 180; d++) {
  const dateObj = S.addDays(S.EPOCH, d);
  const prevObj = S.addDays(S.EPOCH, d - 1);
  const plus98Obj = S.addDays(S.EPOCH, d + 98);

  const cur = S.getAllTeamsShift(dateObj);
  const prev = S.getAllTeamsShift(prevObj);
  const plus98 = S.getAllTeamsShift(plus98Obj);

  assert.equal(cur.groups['주'].length, 2);
  assert.equal(cur.groups['야'].length, 2);

  if (cur.isRepeatSunday) {
    assert.equal(cur.weekday, 0);
    assert.equal(((cur.step - prev.step) % 7 + 7) % 7, 0);
    assert.equal(cur.groups['비'].length, 0);
    assert.equal(cur.groups['휴'].length, 3);
  } else {
    assert.equal(((cur.step - prev.step) % 7 + 7) % 7, 1);
    assert.equal(cur.groups['비'].length, 2);
    assert.equal(cur.groups['휴'].length, 1);
  }

  for (const team of S.TEAMS) {
    assert.equal(cur.byTeam[team].code, plus98.byTeam[team].code);
  }
}

// 5. 공휴일 및 음력 1일/15일 검증
assert.equal(H.getHolidayName('2026-12-25'), '성탄절');
assert.equal(H.getHolidayName('2026-09-25'), '추석');
assert.equal(H.getLunarMarker(2026, 12, 9), '11.01');
assert.equal(H.getLunarMarker(2026, 12, 23), '11.15');

console.log('ALL TESTS PASSED!');
