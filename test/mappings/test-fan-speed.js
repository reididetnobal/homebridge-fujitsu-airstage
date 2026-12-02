'use strict';

const assert = require('node:assert');
const { test } = require('node:test');
const fanSpeed = require('../../src/mappings/fan-speed');
const constants = require('../../src/airstage/constants');

test('mappings.fanSpeed: fromHomeKit(toHomeKit(speed)) is the same speed, for every fan speed', () => {
    constants.FAN_SPEEDS.forEach((speed) => {
        assert.strictEqual(fanSpeed.fromHomeKit(fanSpeed.toHomeKit(speed)), speed);
    });
});

test('mappings.fanSpeed: toHomeKit(fromHomeKit(value)) is the same value, for every slider step', () => {
    [0, 25, 50, 75, 100].forEach((value) => {
        assert.strictEqual(fanSpeed.toHomeKit(fanSpeed.fromHomeKit(value)), value);
    });
});

test('mappings.fanSpeed: 0 is Auto, values between steps go to the step above', () => {
    assert.strictEqual(fanSpeed.fromHomeKit(0), constants.FAN_SPEED_AUTO);
    assert.strictEqual(fanSpeed.fromHomeKit(1), constants.FAN_SPEED_QUIET);
    assert.strictEqual(fanSpeed.fromHomeKit(24.999), constants.FAN_SPEED_QUIET);
    assert.strictEqual(fanSpeed.fromHomeKit(25.001), constants.FAN_SPEED_LOW);
    assert.strictEqual(fanSpeed.fromHomeKit(74.999), constants.FAN_SPEED_MEDIUM);
    assert.strictEqual(fanSpeed.fromHomeKit(99.999), constants.FAN_SPEED_HIGH);
});

test('mappings.fanSpeed: unknown values', () => {
    assert.strictEqual(fanSpeed.toHomeKit('UNKNOWN'), null);
    assert.strictEqual(fanSpeed.toHomeKit(undefined), null);
    assert.strictEqual(fanSpeed.fromHomeKit(-1), null);
    assert.strictEqual(fanSpeed.fromHomeKit(101), null);
});
