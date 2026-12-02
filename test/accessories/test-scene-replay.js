'use strict';

// HomeKit scenes and automations capture the value of every characteristic of
// an accessory, and write all of them back when they run. These tests check
// that writing back the values an accessory currently reports doesn't change
// anything on the unit, and that scenes mixing several accessories don't
// have side effects.

const assert = require('node:assert');
const { test } = require('node:test');
const accessories = require('../../src/accessories');
const MockHomebridge = require('../../src/test/mock-homebridge');
const airstage = require('../../src/airstage');

const constants = airstage.constants;
const mockHomebridge = new MockHomebridge();
const Characteristic = mockHomebridge.platform.Characteristic;

// A fake Airstage client backed by a plain device state. Every write is
// recorded (before calling back, so it's visible from the callback) and
// applied to the state.
function createDevice(state) {
    const device = {
        'state': Object.assign({}, state),
        'writes': []
    };
    const parameters = {
        'PowerState': 'power',
        'OperationMode': 'operationMode',
        'FanSpeed': 'fanSpeed',
        'AirflowVerticalSwingState': 'swing',
        'AirflowVerticalDirection': 'verticalDirection',
        'EconomyState': 'economy',
        'PowerfulState': 'powerful',
        'EnergySavingFanState': 'energySavingFan',
        'MinimumHeatState': 'minimumHeat'
    };
    const client = {
        'getName': (deviceId, callback) => callback(null, 'Test'),
        'getIndoorTemperature': (deviceId, scale, callback) => callback(null, 21),
        'getTemperatureDelta': (deviceId, scale, callback) => callback(null, 0),
        'getTargetTemperature': (deviceId, scale, callback) => {
            callback(null, device.state.targetTemperature);
        },
        'setTargetTemperature': (deviceId, temperature, scale, callback) => {
            device.writes.push(['setTargetTemperature', temperature]);
            device.state.targetTemperature = temperature;
            callback(null);
        }
    };

    Object.keys(parameters).forEach((name) => {
        const key = parameters[name];

        client['get' + name] = (deviceId, callback) => {
            callback(null, device.state[key]);
        };
        client['set' + name] = (deviceId, value, callback) => {
            device.writes.push(['set' + name, value]);
            device.state[key] = value;
            callback(null);
        };
    });

    device.client = client;

    return device;
}

function createAccessory(AccessoryClass, device) {
    const platformAccessory = new mockHomebridge.platform.api.platformAccessory(
        'test-name',
        'test-uuid'
    );
    platformAccessory.context.airstageClient = device.client;

    return new AccessoryClass(mockHomebridge.platform, platformAccessory);
}

// Calls a setter and resolves once it called back (fan speed and vertical
// airflow direction are written without their 500 ms delay)
function set(accessory, setterName, value) {
    return new Promise((resolve, reject) => {
        const callback = (error) => (error ? reject(error) : resolve());

        if (setterName === 'setRotationSpeed') {
            accessory[setterName](value, callback, false);
        } else {
            accessory[setterName](value, callback);
        }
    });
}

function get(accessory, getterName) {
    return new Promise((resolve, reject) => {
        accessory[getterName]((error, value) => (error ? reject(error) : resolve(value)));
    });
}

// Settable characteristics of every accessory, as [getter, setter]
const accessoryCharacteristics = {
    'ThermostatAccessory': [
        ['getTargetHeatingCoolingState', 'setTargetHeatingCoolingState'],
        ['getTargetTemperature', 'setTargetTemperature']
    ],
    'TemperatureAccessory': [
        ['getTargetHeatingCoolingState', 'setTargetHeatingCoolingState'],
        ['getTargetTemperature', 'setTargetTemperature']
    ],
    'HeaterCoolerAccessory': [
        ['getActive', 'setActive'],
        ['getTargetHeaterCoolerState', 'setTargetHeaterCoolerState'],
        ['getCoolingThresholdTemperature', 'setCoolingThresholdTemperature'],
        ['getHeatingThresholdTemperature', 'setHeatingThresholdTemperature'],
        ['getRotationSpeed', 'setRotationSpeed'],
        ['getSwingMode', 'setSwingMode']
    ],
    'FanAccessory': [
        ['getActive', 'setActive'],
        ['getTargetFanState', 'setTargetFanState'],
        ['getRotationSpeed', 'setRotationSpeed'],
        ['getSwingMode', 'setSwingMode']
    ],
    'VerticalAirflowDirectionAccessory': [
        ['getActive', 'setActive'],
        ['getRotationSpeed', 'setRotationSpeed']
    ],
    'AutoFanSpeedSwitchAccessory': [['getOn', 'setOn']],
    'DryModeSwitchAccessory': [['getOn', 'setOn']],
    'EconomySwitchAccessory': [['getOn', 'setOn']],
    'EnergySavingFanSwitchAccessory': [['getOn', 'setOn']],
    'FanModeSwitchAccessory': [['getOn', 'setOn']],
    'MinimumHeatModeSwitchAccessory': [['getOn', 'setOn']],
    'PowerfulSwitchAccessory': [['getOn', 'setOn']]
};

const deviceStates = {
    'unit off': {
        'power': constants.TOGGLE_OFF,
        'operationMode': constants.OPERATION_MODE_COOL,
        'fanSpeed': constants.FAN_SPEED_AUTO,
        'swing': constants.TOGGLE_OFF,
        'verticalDirection': 2,
        'economy': constants.TOGGLE_OFF,
        'powerful': constants.TOGGLE_OFF,
        'energySavingFan': constants.TOGGLE_OFF,
        'minimumHeat': constants.TOGGLE_OFF,
        'targetTemperature': 22
    },
    'unit on, cool, auto fan speed, economy on': {
        'power': constants.TOGGLE_ON,
        'operationMode': constants.OPERATION_MODE_COOL,
        'fanSpeed': constants.FAN_SPEED_AUTO,
        'swing': constants.TOGGLE_OFF,
        'verticalDirection': 2,
        'economy': constants.TOGGLE_ON,
        'powerful': constants.TOGGLE_OFF,
        'energySavingFan': constants.TOGGLE_OFF,
        'minimumHeat': constants.TOGGLE_OFF,
        'targetTemperature': 24
    },
    'unit on, heat, quiet, swing on, minimum heat and powerful on': {
        'power': constants.TOGGLE_ON,
        'operationMode': constants.OPERATION_MODE_HEAT,
        'fanSpeed': constants.FAN_SPEED_QUIET,
        'swing': constants.TOGGLE_ON,
        'verticalDirection': 1,
        'economy': constants.TOGGLE_OFF,
        'powerful': constants.TOGGLE_ON,
        'energySavingFan': constants.TOGGLE_OFF,
        'minimumHeat': constants.TOGGLE_ON,
        'targetTemperature': 10
    },
    'unit on, auto, high, energy saving fan on': {
        'power': constants.TOGGLE_ON,
        'operationMode': constants.OPERATION_MODE_AUTO,
        'fanSpeed': constants.FAN_SPEED_HIGH,
        'swing': constants.TOGGLE_OFF,
        'verticalDirection': 4,
        'economy': constants.TOGGLE_OFF,
        'powerful': constants.TOGGLE_OFF,
        'energySavingFan': constants.TOGGLE_ON,
        'minimumHeat': constants.TOGGLE_OFF,
        'targetTemperature': 21.5
    },
    'unit on, dry': {
        'power': constants.TOGGLE_ON,
        'operationMode': constants.OPERATION_MODE_DRY,
        'fanSpeed': constants.FAN_SPEED_AUTO,
        'swing': constants.TOGGLE_OFF,
        'verticalDirection': 3,
        'economy': constants.TOGGLE_OFF,
        'powerful': constants.TOGGLE_OFF,
        'energySavingFan': constants.TOGGLE_OFF,
        'minimumHeat': constants.TOGGLE_OFF,
        'targetTemperature': 23
    },
    'unit on, fan, medium': {
        'power': constants.TOGGLE_ON,
        'operationMode': constants.OPERATION_MODE_FAN,
        'fanSpeed': constants.FAN_SPEED_MEDIUM,
        'swing': constants.TOGGLE_OFF,
        'verticalDirection': 2,
        'economy': constants.TOGGLE_OFF,
        'powerful': constants.TOGGLE_OFF,
        'energySavingFan': constants.TOGGLE_OFF,
        'minimumHeat': constants.TOGGLE_OFF,
        'targetTemperature': 23
    }
};

// Pairs whose value can't be replayed as-is (documented by their own tests
// below)
function isExcluded(accessoryName, setterName, state, value) {
    // Heater Cooler has no value for Dry and Fan modes
    if (value === null) {
        return true;
    }

    // Thermostat and Temperature report OFF in Fan mode, and OFF is always
    // honored as "turn the unit off"
    return (
        setterName === 'setTargetHeatingCoolingState' &&
        state.power === constants.TOGGLE_ON &&
        value === Characteristic.TargetHeatingCoolingState.OFF
    );
}

Object.keys(deviceStates).forEach((stateName) => {
    Object.keys(accessoryCharacteristics).forEach((accessoryName) => {
        accessoryCharacteristics[accessoryName].forEach(([getterName, setterName]) => {
            test(accessoryName + '#' + setterName + ' with the value it reports does not write anything (' + stateName + ')', async () => {
                const device = createDevice(deviceStates[stateName]);
                const accessory = createAccessory(accessories[accessoryName], device);
                const value = await get(accessory, getterName);

                if (isExcluded(accessoryName, setterName, device.state, value)) {
                    return;
                }

                await set(accessory, setterName, value);

                assert.deepStrictEqual(device.writes, []);

                mockHomebridge.resetMocks();
            });
        });
    });
});

[
    // [accessory, setter, value, device state changes, expected writes]
    ['FanAccessory', 'setActive', Characteristic.Active.ACTIVE, { 'power': constants.TOGGLE_OFF }, [['setPowerState', constants.TOGGLE_ON]]],
    ['FanAccessory', 'setTargetFanState', Characteristic.TargetFanState.AUTO, { 'fanSpeed': constants.FAN_SPEED_LOW }, [['setFanSpeed', constants.FAN_SPEED_AUTO]]],
    ['FanAccessory', 'setRotationSpeed', 0, { 'fanSpeed': constants.FAN_SPEED_LOW }, [['setFanSpeed', constants.FAN_SPEED_AUTO]]],
    ['FanAccessory', 'setRotationSpeed', 100, {}, [['setFanSpeed', constants.FAN_SPEED_HIGH]]],
    ['FanAccessory', 'setSwingMode', Characteristic.SwingMode.SWING_ENABLED, {}, [['setAirflowVerticalSwingState', constants.TOGGLE_ON]]],
    ['HeaterCoolerAccessory', 'setActive', Characteristic.Active.INACTIVE, {}, [['setPowerState', constants.TOGGLE_OFF]]],
    ['HeaterCoolerAccessory', 'setTargetHeaterCoolerState', Characteristic.TargetHeaterCoolerState.HEAT, {}, [['setOperationMode', constants.OPERATION_MODE_HEAT]]],
    ['HeaterCoolerAccessory', 'setTargetHeaterCoolerState', Characteristic.TargetHeaterCoolerState.HEAT, { 'power': constants.TOGGLE_OFF }, [['setPowerState', constants.TOGGLE_ON], ['setOperationMode', constants.OPERATION_MODE_HEAT]]],
    ['HeaterCoolerAccessory', 'setCoolingThresholdTemperature', 23, {}, [['setTargetTemperature', 23]]],
    ['HeaterCoolerAccessory', 'setRotationSpeed', 25, {}, [['setFanSpeed', constants.FAN_SPEED_QUIET]]],
    ['HeaterCoolerAccessory', 'setSwingMode', Characteristic.SwingMode.SWING_ENABLED, {}, [['setAirflowVerticalSwingState', constants.TOGGLE_ON]]],
    ['ThermostatAccessory', 'setTargetHeatingCoolingState', Characteristic.TargetHeatingCoolingState.HEAT, {}, [['setOperationMode', constants.OPERATION_MODE_HEAT]]],
    ['ThermostatAccessory', 'setTargetHeatingCoolingState', Characteristic.TargetHeatingCoolingState.COOL, { 'operationMode': constants.OPERATION_MODE_FAN }, [['setOperationMode', constants.OPERATION_MODE_COOL]]],
    ['ThermostatAccessory', 'setTargetHeatingCoolingState', Characteristic.TargetHeatingCoolingState.OFF, { 'operationMode': constants.OPERATION_MODE_FAN }, [['setPowerState', constants.TOGGLE_OFF]]],
    ['ThermostatAccessory', 'setTargetTemperature', 23, {}, [['setTargetTemperature', 23]]],
    ['TemperatureAccessory', 'setTargetHeatingCoolingState', Characteristic.TargetHeatingCoolingState.OFF, { 'operationMode': constants.OPERATION_MODE_FAN }, [['setPowerState', constants.TOGGLE_OFF]]],
    ['TemperatureAccessory', 'setTargetTemperature', 23, {}, [['setTargetTemperature', 23]]],
    ['VerticalAirflowDirectionAccessory', 'setActive', Characteristic.Active.INACTIVE, {}, [['setAirflowVerticalSwingState', constants.TOGGLE_ON]]],
    ['VerticalAirflowDirectionAccessory', 'setRotationSpeed', 100, {}, [['setAirflowVerticalDirection', 4]]],
    ['AutoFanSpeedSwitchAccessory', 'setOn', true, { 'fanSpeed': constants.FAN_SPEED_LOW }, [['setFanSpeed', constants.FAN_SPEED_AUTO]]],
    ['DryModeSwitchAccessory', 'setOn', true, {}, [['setOperationMode', constants.OPERATION_MODE_DRY]]],
    ['DryModeSwitchAccessory', 'setOn', false, { 'operationMode': constants.OPERATION_MODE_DRY }, [['setOperationMode', constants.OPERATION_MODE_AUTO]]],
    ['EconomySwitchAccessory', 'setOn', true, {}, [['setEconomyState', constants.TOGGLE_ON]]],
    ['EconomySwitchAccessory', 'setOn', true, { 'power': constants.TOGGLE_OFF }, [['setPowerState', constants.TOGGLE_ON], ['setEconomyState', constants.TOGGLE_ON]]],
    ['EnergySavingFanSwitchAccessory', 'setOn', true, {}, [['setEnergySavingFanState', constants.TOGGLE_ON]]],
    ['FanModeSwitchAccessory', 'setOn', true, {}, [['setOperationMode', constants.OPERATION_MODE_FAN]]],
    ['MinimumHeatModeSwitchAccessory', 'setOn', true, {}, [['setMinimumHeatState', constants.TOGGLE_ON]]],
    ['PowerfulSwitchAccessory', 'setOn', true, {}, [['setPowerfulState', constants.TOGGLE_ON]]]
].forEach(([accessoryName, setterName, value, stateChanges, expectedWrites]) => {
    test(accessoryName + '#' + setterName + '(' + value + ') writes a changed value (' + JSON.stringify(stateChanges) + ')', async () => {
        const device = createDevice(Object.assign(
            {},
            deviceStates['unit on, cool, auto fan speed, economy on'],
            { 'economy': constants.TOGGLE_OFF },
            stateChanges
        ));
        const accessory = createAccessory(accessories[accessoryName], device);

        await set(accessory, setterName, value);

        assert.deepStrictEqual(device.writes, expectedWrites);

        mockHomebridge.resetMocks();
    });
});

// The scenes from the original bug reports, with every write order

function permutations(items) {
    if (items.length <= 1) {
        return [items];
    }

    return items.flatMap((item, index) => {
        const rest = items.slice(0, index).concat(items.slice(index + 1));

        return permutations(rest).map((permutation) => [item].concat(permutation));
    });
}

async function runScene(device, scene) {
    for (const [accessoryName, setterName, value] of scene) {
        const accessory = createAccessory(accessories[accessoryName], device);

        await set(accessory, setterName, value);
    }
}

test('A scene that sets the temperature, captured with the fan in Auto, only changes the temperature (every write order)', async () => {
    const scene = [
        ['ThermostatAccessory', 'setTargetHeatingCoolingState', Characteristic.TargetHeatingCoolingState.COOL],
        ['ThermostatAccessory', 'setTargetTemperature', 23],
        ['FanAccessory', 'setActive', Characteristic.Active.ACTIVE],
        ['FanAccessory', 'setTargetFanState', Characteristic.TargetFanState.AUTO],
        ['FanAccessory', 'setRotationSpeed', 0],
        ['FanAccessory', 'setSwingMode', Characteristic.SwingMode.SWING_DISABLED]
    ];

    for (const order of permutations(scene)) {
        const device = createDevice(deviceStates['unit on, cool, auto fan speed, economy on']);

        await runScene(device, order);

        assert.deepStrictEqual(device.writes, [['setTargetTemperature', 23]]);
    }

    mockHomebridge.resetMocks();
});

test('A scene captured with the unit off turns the unit off and keeps it off (every write order)', async () => {
    const scene = [
        ['HeaterCoolerAccessory', 'setActive', Characteristic.Active.INACTIVE],
        ['HeaterCoolerAccessory', 'setTargetHeaterCoolerState', Characteristic.TargetHeaterCoolerState.COOL],
        ['HeaterCoolerAccessory', 'setRotationSpeed', 0],
        ['FanAccessory', 'setActive', Characteristic.Active.INACTIVE],
        ['FanAccessory', 'setRotationSpeed', 0],
        ['VerticalAirflowDirectionAccessory', 'setActive', Characteristic.Active.INACTIVE],
        ['VerticalAirflowDirectionAccessory', 'setRotationSpeed', 0],
        ['EconomySwitchAccessory', 'setOn', false],
        ['DryModeSwitchAccessory', 'setOn', false],
        ['MinimumHeatModeSwitchAccessory', 'setOn', false]
    ];
    // Too many orders to run them all: rotate the scene so that every write
    // comes first once, then run it reversed too
    const orders = [];

    scene.forEach((write, index) => {
        const rotated = scene.slice(index).concat(scene.slice(0, index));

        orders.push(rotated, rotated.slice().reverse());
    });

    for (const order of orders) {
        const device = createDevice(deviceStates['unit on, cool, auto fan speed, economy on']);

        await runScene(device, order);

        // Writes made while the unit is still on are fine (e.g. turning
        // economy off), but the unit must end up off without ever being
        // powered on again
        assert.strictEqual(device.state.power, constants.TOGGLE_OFF);
        assert.deepStrictEqual(
            device.writes.filter(([name]) => name === 'setPowerState'),
            [['setPowerState', constants.TOGGLE_OFF]]
        );
    }

    mockHomebridge.resetMocks();
});
