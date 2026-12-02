'use strict';

const assert = require('node:assert');
const { test } = require('node:test');
const temperature = require('../../src/mappings/temperature');
const constants = require('../../src/airstage/constants');

test('mappings.temperature#closestValidTemperature returns setpoints the unit accepts', () => {
    assert.strictEqual(temperature.closestValidTemperature(21.3), 21.5);
    assert.strictEqual(temperature.closestValidTemperature(21.2), 21);
    assert.strictEqual(temperature.closestValidTemperature(12), 10);
    assert.strictEqual(temperature.closestValidTemperature(14), 16);
    assert.strictEqual(temperature.closestValidTemperature(35), 30);

    constants.VALID_CELSIUS_VALUES.forEach((value) => {
        assert.strictEqual(temperature.closestValidTemperature(value), value);
    });
});

test('mappings.temperature#roundToHalfDegree', () => {
    assert.strictEqual(temperature.roundToHalfDegree(21.24), 21);
    assert.strictEqual(temperature.roundToHalfDegree(21.26), 21.5);
    // Floating point noise doesn't push a value to the next half degree
    assert.strictEqual(temperature.roundToHalfDegree((21.1 + 22.9) / 2), 22);
});

test('mappings.temperature#thresholdTemperaturesForTargetTemperature', () => {
    assert.deepStrictEqual(
        temperature.thresholdTemperaturesForTargetTemperature(constants.OPERATION_MODE_AUTO, 22),
        { 'cooling': 22.5, 'heating': 21.5 }
    );
    assert.deepStrictEqual(
        temperature.thresholdTemperaturesForTargetTemperature(constants.OPERATION_MODE_HEAT, 22),
        { 'cooling': 22, 'heating': 22 }
    );
});

test('mappings.temperature#targetTemperatureForThresholdTemperatures is the inverse of thresholdTemperaturesForTargetTemperature', () => {
    const modes = [
        constants.OPERATION_MODE_AUTO,
        constants.OPERATION_MODE_COOL,
        constants.OPERATION_MODE_DRY,
        constants.OPERATION_MODE_HEAT
    ];

    modes.forEach((operationMode) => {
        constants.VALID_CELSIUS_VALUES.forEach((targetTemperature) => {
            const thresholds = temperature.thresholdTemperaturesForTargetTemperature(
                operationMode,
                targetTemperature
            );

            assert.strictEqual(
                temperature.targetTemperatureForThresholdTemperatures(
                    operationMode,
                    targetTemperature,
                    thresholds
                ),
                targetTemperature,
                operationMode + ' ' + targetTemperature
            );
        });
    });
});

test('mappings.temperature#targetTemperatureForThresholdTemperatures returns null when no threshold is used', () => {
    assert.strictEqual(
        temperature.targetTemperatureForThresholdTemperatures(constants.OPERATION_MODE_FAN, 22, { 'cooling': 24 }),
        null
    );
    assert.strictEqual(
        temperature.targetTemperatureForThresholdTemperatures(constants.OPERATION_MODE_HEAT, 22, { 'cooling': 24 }),
        null
    );
});

test('mappings.temperature#targetTemperatureForThresholdTemperatures in auto mode follows the threshold that moved', () => {
    const auto = constants.OPERATION_MODE_AUTO;

    // Current setpoint 20.5: thresholds 20 / 21
    assert.strictEqual(temperature.targetTemperatureForThresholdTemperatures(auto, 20.5, { 'heating': 19.5 }), 20);
    assert.strictEqual(temperature.targetTemperatureForThresholdTemperatures(auto, 20.5, { 'cooling': 22 }), 21.5);
    // The unchanged threshold may be written too
    assert.strictEqual(temperature.targetTemperatureForThresholdTemperatures(auto, 20.5, { 'heating': 19.5, 'cooling': 21 }), 20);
    // Both moved: midpoint
    assert.strictEqual(temperature.targetTemperatureForThresholdTemperatures(auto, 20.5, { 'heating': 21, 'cooling': 22 }), 21.5);
    // Nothing moved
    assert.strictEqual(temperature.targetTemperatureForThresholdTemperatures(auto, 20.5, { 'heating': 20, 'cooling': 21 }), 20.5);
});

test('mappings.temperature#targetTemperatureForThresholdTemperatures: dragging a threshold moves the setpoint one way only', () => {
    // Found on a unit: dragging the heating threshold down in 0.1 steps made
    // the setpoint flip between 20.0 and 20.5 at every step
    let setpoint = 20.5;
    const setpoints = [];

    [19.9, 19.8, 19.7, 19.6, 19.5, 19.4, 19.3, 19.2, 19.1, 19.0].forEach((heating) => {
        setpoint = temperature.targetTemperatureForThresholdTemperatures(
            constants.OPERATION_MODE_AUTO,
            setpoint,
            { 'heating': heating }
        );
        setpoints.push(setpoint);
    });

    assert.deepStrictEqual(setpoints, [20.5, 20.5, 20, 20, 20, 20, 20, 19.5, 19.5, 19.5]);
});

test('mappings.temperature.displayUnits maps both ways', () => {
    [constants.TEMPERATURE_SCALE_CELSIUS, constants.TEMPERATURE_SCALE_FAHRENHEIT].forEach((scale) => {
        assert.strictEqual(
            temperature.displayUnits.fromHomeKit(temperature.displayUnits.toHomeKit(scale)),
            scale
        );
    });
    assert.strictEqual(temperature.displayUnits.toHomeKit('K'), null);
    assert.strictEqual(temperature.displayUnits.fromHomeKit(2), null);
});
