'use strict';

const assert = require('node:assert');
const { test } = require('node:test');
const operationMode = require('../../src/mappings/operation-mode');
const homekit = require('../../src/mappings/homekit');
const constants = require('../../src/airstage/constants');

const { AUTO, COOL, DRY, FAN, HEAT } = {
    'AUTO': constants.OPERATION_MODE_AUTO,
    'COOL': constants.OPERATION_MODE_COOL,
    'DRY': constants.OPERATION_MODE_DRY,
    'FAN': constants.OPERATION_MODE_FAN,
    'HEAT': constants.OPERATION_MODE_HEAT
};

test('mappings.operationMode.thermostat: modes HomeKit has map back to themselves', () => {
    [AUTO, COOL, HEAT].forEach((mode) => {
        assert.strictEqual(
            operationMode.thermostat.fromHomeKit(operationMode.thermostat.toHomeKit(mode)),
            mode
        );
    });
});

test('mappings.operationMode.thermostat: every target state except OFF maps back to itself', () => {
    const states = homekit.TargetHeatingCoolingState;

    [states.AUTO, states.COOL, states.HEAT].forEach((state) => {
        assert.strictEqual(
            operationMode.thermostat.toHomeKit(operationMode.thermostat.fromHomeKit(state)),
            state
        );
    });

    // OFF is a power state, not a mode
    assert.strictEqual(operationMode.thermostat.fromHomeKit(states.OFF), null);
});

test('mappings.operationMode.thermostat: Dry is shown as COOL, Fan as OFF', () => {
    const states = homekit.TargetHeatingCoolingState;

    assert.strictEqual(operationMode.thermostat.toHomeKit(DRY), states.COOL);
    assert.strictEqual(operationMode.thermostat.toHomeKit(FAN), states.OFF);
    assert.strictEqual(operationMode.thermostat.toHomeKit('UNKNOWN'), null);
});

test('mappings.operationMode.thermostat.currentState', () => {
    const states = homekit.CurrentHeatingCoolingState;

    assert.strictEqual(operationMode.thermostat.currentState(AUTO, 1), states.COOL);
    assert.strictEqual(operationMode.thermostat.currentState(AUTO, -1), states.HEAT);
    assert.strictEqual(operationMode.thermostat.currentState(AUTO, 0), states.OFF);
    assert.strictEqual(operationMode.thermostat.currentState(COOL), states.COOL);
    assert.strictEqual(operationMode.thermostat.currentState(DRY), states.COOL);
    assert.strictEqual(operationMode.thermostat.currentState(HEAT), states.HEAT);
    assert.strictEqual(operationMode.thermostat.currentState(FAN), states.OFF);
    assert.strictEqual(operationMode.thermostat.currentState('UNKNOWN'), null);
});

test('mappings.operationMode.temperature: OFF in Fan mode, AUTO otherwise', () => {
    const states = homekit.TargetHeatingCoolingState;

    assert.strictEqual(operationMode.temperature.toHomeKit(FAN), states.OFF);
    [AUTO, COOL, DRY, HEAT].forEach((mode) => {
        assert.strictEqual(operationMode.temperature.toHomeKit(mode), states.AUTO);
    });
    assert.strictEqual(operationMode.temperature.currentState, operationMode.thermostat.currentState);
});

test('mappings.operationMode.heaterCooler: modes and target states map back to themselves', () => {
    const states = homekit.TargetHeaterCoolerState;

    [AUTO, COOL, HEAT].forEach((mode) => {
        assert.strictEqual(
            operationMode.heaterCooler.fromHomeKit(operationMode.heaterCooler.toHomeKit(mode)),
            mode
        );
    });
    [states.AUTO, states.COOL, states.HEAT].forEach((state) => {
        assert.strictEqual(
            operationMode.heaterCooler.toHomeKit(operationMode.heaterCooler.fromHomeKit(state)),
            state
        );
    });
});

test('mappings.operationMode.heaterCooler: Dry is shown as COOL, Fan has no value', () => {
    assert.strictEqual(operationMode.heaterCooler.toHomeKit(DRY), homekit.TargetHeaterCoolerState.COOL);
    assert.strictEqual(operationMode.heaterCooler.toHomeKit(FAN), null);
    assert.strictEqual(operationMode.heaterCooler.fromHomeKit(99), null);
});

test('mappings.operationMode.heaterCooler.currentState', () => {
    const states = homekit.CurrentHeaterCoolerState;

    assert.strictEqual(operationMode.heaterCooler.currentState(AUTO, 1), states.COOLING);
    assert.strictEqual(operationMode.heaterCooler.currentState(AUTO, -1), states.HEATING);
    assert.strictEqual(operationMode.heaterCooler.currentState(AUTO, 0), states.IDLE);
    assert.strictEqual(operationMode.heaterCooler.currentState(COOL, 1), states.COOLING);
    assert.strictEqual(operationMode.heaterCooler.currentState(DRY, 1), states.COOLING);
    assert.strictEqual(operationMode.heaterCooler.currentState(COOL, -1), states.IDLE);
    assert.strictEqual(operationMode.heaterCooler.currentState(HEAT, -1), states.HEATING);
    assert.strictEqual(operationMode.heaterCooler.currentState(HEAT, 1), states.IDLE);
    assert.strictEqual(operationMode.heaterCooler.currentState(FAN, 1), states.INACTIVE);
});
