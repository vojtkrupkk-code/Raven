import test from 'node:test';
import assert from 'node:assert/strict';
import {
  describeWeatherCode,
  evaluateActivities,
  formatDayNameCs,
} from '../weatherLogic.ts';

test('describeWeatherCode returns Czech descriptions for key WMO codes', () => {
  assert.equal(describeWeatherCode(0).label, 'Jasno');
  assert.equal(describeWeatherCode(61).category, 'rain');
  assert.equal(describeWeatherCode(95).category, 'storm');
  assert.equal(describeWeatherCode(73).category, 'snow');
});

test('evaluateActivities rates sunny warm dry weather high for outdoor activities', () => {
  const activities = evaluateActivities({
    tempC: 22,
    windKmh: 10,
    precipProb: 5,
    weatherCode: 1,
    uvIndex: 5,
  });

  assert.equal(activities.length, 6);
  const running = activities.find((a) => a.id === 'running');
  const cycling = activities.find((a) => a.id === 'cycling');
  assert.ok(running && running.score >= 78, `Expected high running score, got ${running?.score}`);
  assert.ok(cycling && cycling.score >= 78, `Expected high cycling score, got ${cycling?.score}`);
});

test('evaluateActivities rates stormy freezing weather low for outdoor sports', () => {
  const activities = evaluateActivities({
    tempC: -4,
    windKmh: 48,
    precipProb: 90,
    weatherCode: 95,
    uvIndex: 1,
  });

  const cycling = activities.find((a) => a.id === 'cycling');
  const picnic = activities.find((a) => a.id === 'picnic');
  assert.ok(cycling && cycling.score <= 35, `Expected low cycling score, got ${cycling?.score}`);
  assert.ok(picnic && picnic.score <= 25, `Expected low picnic score, got ${picnic?.score}`);
});

test('formatDayNameCs formats today and weekday names cleanly', () => {
  assert.equal(formatDayNameCs('2026-05-10', 0), 'Dnes');
  assert.equal(formatDayNameCs('2026-05-11', 1), 'Zítra');
  const label = formatDayNameCs('2026-05-12', 2);
  assert.ok(label.length >= 2);
});
