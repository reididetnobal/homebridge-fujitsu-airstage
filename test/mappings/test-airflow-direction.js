'use strict';

const assert = require('node:assert');
const { test } = require('node:test');
const airflowDirection = require('../../src/mappings/airflow-direction');
const homekit = require('../../src/mappings/homekit');
const constants = require('../../src/airstage/constants');

test('mappings.airflowDirection.swingMode maps both ways', () => {
    [constants.TOGGLE_ON, constants.TOGGLE_OFF].forEach((swingState) => {
        assert.strictEqual(
            airflowDirection.swingMode.fromHomeKit(airflowDirection.swingMode.toHomeKit(swingState)),
            swingState
        );
    });
    assert.strictEqual(airflowDirection.swingMode.toHomeKit(constants.TOGGLE_ON), homekit.SwingMode.SWING_ENABLED);
    assert.strictEqual(airflowDirection.swingMode.toHomeKit(null), null);
    assert.strictEqual(airflowDirection.swingMode.fromHomeKit(2), null);
});

test('mappings.airflowDirection.vertical: every position maps back to itself', () => {
    for (let position = constants.MIN_AIRFLOW_VERTICAL_DIRECTION; position <= constants.MAX_AIRFLOW_VERTICAL_DIRECTION; position++) {
        assert.strictEqual(
            airflowDirection.vertical.fromHomeKit(airflowDirection.vertical.toHomeKit(position)),
            position
        );
    }
});

test('mappings.airflowDirection.vertical: every slider step maps back to itself', () => {
    [25, 50, 75, 100].forEach((value) => {
        assert.strictEqual(
            airflowDirection.vertical.toHomeKit(airflowDirection.vertical.fromHomeKit(value)),
            value
        );
    });
});

test('mappings.airflowDirection.vertical: 0 and unknown values have no position', () => {
    assert.strictEqual(airflowDirection.vertical.fromHomeKit(0), null);
    assert.strictEqual(airflowDirection.vertical.fromHomeKit(101), null);
    assert.strictEqual(airflowDirection.vertical.fromHomeKit(24.999), 1);
    assert.strictEqual(airflowDirection.vertical.fromHomeKit(25.001), 2);
    assert.strictEqual(airflowDirection.vertical.toHomeKit(0), null);
    assert.strictEqual(airflowDirection.vertical.toHomeKit(5), null);
});

test('mappings.airflowDirection.vertical: Active is inverted (active = fixed direction)', () => {
    assert.strictEqual(airflowDirection.vertical.activeToHomeKit(constants.TOGGLE_ON), homekit.Active.INACTIVE);
    assert.strictEqual(airflowDirection.vertical.activeToHomeKit(constants.TOGGLE_OFF), homekit.Active.ACTIVE);
    [homekit.Active.ACTIVE, homekit.Active.INACTIVE].forEach((active) => {
        assert.strictEqual(
            airflowDirection.vertical.activeToHomeKit(airflowDirection.vertical.swingStateFromActive(active)),
            active
        );
    });
    assert.strictEqual(airflowDirection.vertical.swingStateFromActive(2), null);
});
