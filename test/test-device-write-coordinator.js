'use strict';

const assert = require('node:assert');
const { mock, test } = require('node:test');
const DeviceWriteCoordinator = require('../src/device-write-coordinator');
const airstage = require('../src/airstage');

const constants = airstage.constants;

function createLog() {
    return {
        'debug': mock.fn(() => {}),
        'warn': mock.fn(() => {})
    };
}

// A fake client with a device state. Every write is recorded (with the time
// it started) and applied to the state. `delayMs` delays every write's
// callback, to simulate a slow unit.
function createClient(state, delayMs = 0) {
    const client = {
        'state': Object.assign({}, state),
        'requests': [],
        'inFlight': 0,
        'maxInFlight': 0
    };
    const fields = {
        'PowerState': 'power',
        'OperationMode': 'operationMode',
        'FanSpeed': 'fanSpeed',
        'AirflowVerticalSwingState': 'swing',
        'AirflowVerticalDirection': 'verticalDirection',
        'EconomyState': 'economy',
        'PowerfulState': 'powerful',
        'EnergySavingFanState': 'energySavingFan'
    };
    const finish = (callback, error = null) => {
        setTimeout(() => {
            client.inFlight -= 1;
            callback(error);
        }, delayMs);
    };
    const start = (request) => {
        client.requests.push(request);
        client.inFlight += 1;
        client.maxInFlight = Math.max(client.maxInFlight, client.inFlight);
    };

    Object.keys(fields).forEach((name) => {
        const key = fields[name];

        client['get' + name] = (deviceId, callback) => {
            if (client.state[key] === undefined) {
                return callback('get' + name + ' error', null);
            }

            callback(null, client.state[key]);
        };
        client['set' + name] = (deviceId, value, callback) => {
            start(['set' + name, value]);
            client.state[key] = value;
            finish(callback);
        };
    });

    client.getTargetTemperature = (deviceId, scale, callback) => {
        assert.strictEqual(scale, constants.TEMPERATURE_SCALE_CELSIUS);

        if (client.state.targetTemperature === undefined) {
            return callback('getTargetTemperature error', null);
        }

        callback(null, client.state.targetTemperature);
    };
    client.setTargetTemperature = (deviceId, value, scale, callback) => {
        assert.strictEqual(scale, constants.TEMPERATURE_SCALE_CELSIUS);

        start(['setTargetTemperature', value]);
        client.state.targetTemperature = value;
        finish(callback);
    };
    client.setParameters = (deviceId, parameters, callback) => {
        start(['setParameters', parameters]);

        if (client.setParametersError) {
            return finish(callback, client.setParametersError);
        }

        finish(callback);
    };

    return client;
}

const unitOnInCool = {
    'power': constants.TOGGLE_ON,
    'operationMode': constants.OPERATION_MODE_COOL,
    'targetTemperature': 22,
    'fanSpeed': constants.FAN_SPEED_LOW,
    'swing': constants.TOGGLE_OFF,
    'verticalDirection': 2,
    'economy': constants.TOGGLE_OFF,
    'powerful': constants.TOGGLE_OFF,
    'energySavingFan': constants.TOGGLE_OFF
};

function write(coordinator, client, changes, deviceId = 'device') {
    return new Promise((resolve, reject) => {
        coordinator.write(client, deviceId, changes, (error) => (error ? reject(error) : resolve()));
    });
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

test('DeviceWriteCoordinator writes a single changed value with the client\'s own setter', async () => {
    const coordinator = new DeviceWriteCoordinator(createLog(), 0, 0);
    const client = createClient(unitOnInCool);

    await write(coordinator, client, { 'economy': constants.TOGGLE_ON });

    assert.deepStrictEqual(client.requests, [['setEconomyState', constants.TOGGLE_ON]]);
});

test('DeviceWriteCoordinator writes changes made within the window in a single request', async () => {
    const coordinator = new DeviceWriteCoordinator(createLog(), 30, 1000);
    const client = createClient(unitOnInCool);

    const first = write(coordinator, client, { 'economy': constants.TOGGLE_ON });

    await sleep(10);

    const second = write(coordinator, client, { 'fanSpeed': constants.FAN_SPEED_HIGH, 'targetTemperature': 23.5 });

    await Promise.all([first, second]);

    assert.deepStrictEqual(client.requests, [
        ['setParameters', {
            'iu_set_tmp': '235',
            'iu_fan_spd': constants.PARAMETER_FAN_SPEED_HIGH,
            'iu_economy': constants.PARAMETER_ON
        }]
    ]);
});

test('DeviceWriteCoordinator only calls back once the batch has been written', async () => {
    const coordinator = new DeviceWriteCoordinator(createLog(), 0, 0);
    const client = createClient(unitOnInCool, 30);
    let calledBack = false;

    const written = write(coordinator, client, { 'economy': constants.TOGGLE_ON })
        .then(() => {
            calledBack = true;
        });

    await sleep(15);

    assert.strictEqual(client.requests.length, 1);
    assert.strictEqual(calledBack, false);

    await written;

    assert.strictEqual(calledBack, true);
});

test('DeviceWriteCoordinator keeps the last value written to the same field (e.g. a slider being dragged)', async () => {
    const coordinator = new DeviceWriteCoordinator(createLog(), 20, 1000);
    const client = createClient(unitOnInCool);

    await Promise.all([
        write(coordinator, client, { 'fanSpeed': constants.FAN_SPEED_QUIET }),
        write(coordinator, client, { 'fanSpeed': constants.FAN_SPEED_MEDIUM }),
        write(coordinator, client, { 'fanSpeed': constants.FAN_SPEED_HIGH })
    ]);

    assert.deepStrictEqual(client.requests, [['setFanSpeed', constants.FAN_SPEED_HIGH]]);
});

test('DeviceWriteCoordinator doesn\'t wait longer than maxDelayMs while writes keep coming', async () => {
    const coordinator = new DeviceWriteCoordinator(createLog(), 40, 100);
    const client = createClient(unitOnInCool);
    const writes = [];
    const startedAt = Date.now();

    // A write every 20 ms re-arms the 40 ms window, for 200 ms
    for (let i = 0; i < 10; i++) {
        writes.push(write(coordinator, client, { 'verticalDirection': (i % 4) + 1 }));

        await sleep(20);

        if (i === 7) {
            assert.ok(client.requests.length >= 1, 'nothing written after ' + (Date.now() - startedAt) + ' ms');
        }
    }

    await Promise.all(writes);

    assert.ok(client.requests.length >= 2);
});

test('DeviceWriteCoordinator never writes to a device while a previous write to it is in progress', async () => {
    const coordinator = new DeviceWriteCoordinator(createLog(), 0, 0);
    const client = createClient(unitOnInCool, 30);

    const first = write(coordinator, client, { 'economy': constants.TOGGLE_ON });

    await sleep(10);

    const second = write(coordinator, client, { 'powerful': constants.TOGGLE_ON });

    await sleep(10);

    // The second write waits for the first one
    assert.strictEqual(client.requests.length, 1);

    await Promise.all([first, second]);

    assert.strictEqual(client.maxInFlight, 1);
    assert.deepStrictEqual(client.requests, [
        ['setEconomyState', constants.TOGGLE_ON],
        ['setPowerfulState', constants.TOGGLE_ON]
    ]);
});

test('DeviceWriteCoordinator writes to different devices independently', async () => {
    const coordinator = new DeviceWriteCoordinator(createLog(), 0, 0);
    const client = createClient(unitOnInCool, 30);

    await Promise.all([
        write(coordinator, client, { 'economy': constants.TOGGLE_ON }, 'device-1'),
        write(coordinator, client, { 'powerful': constants.TOGGLE_ON }, 'device-2')
    ]);

    assert.strictEqual(client.maxInFlight, 2);
});

test('DeviceWriteCoordinator doesn\'t write anything when the unit already has every value (R6, R7)', async () => {
    const coordinator = new DeviceWriteCoordinator(createLog(), 0, 0);
    const client = createClient(unitOnInCool);

    await Promise.all([
        write(coordinator, client, { 'power': constants.TOGGLE_ON, 'operationMode': constants.OPERATION_MODE_COOL }),
        write(coordinator, client, { 'targetTemperature': 22.1, 'verticalDirection': 2 }),
        write(coordinator, client, { 'economy': constants.TOGGLE_OFF, 'swing': constants.TOGGLE_OFF })
    ]);

    assert.deepStrictEqual(client.requests, []);
});

test('DeviceWriteCoordinator writes a value it couldn\'t read', async () => {
    const coordinator = new DeviceWriteCoordinator(createLog(), 0, 0);
    const client = createClient(Object.assign({}, unitOnInCool, { 'economy': undefined }));

    await write(coordinator, client, { 'economy': constants.TOGGLE_OFF });

    assert.deepStrictEqual(client.requests, [['setEconomyState', constants.TOGGLE_OFF]]);
});

test('DeviceWriteCoordinator turns the unit off and drops everything else when a batch turns it off (R1, any order)', async () => {
    for (const powerFirst of [true, false]) {
        const coordinator = new DeviceWriteCoordinator(createLog(), 0, 0);
        const client = createClient(unitOnInCool);
        const off = { 'power': constants.TOGGLE_OFF };
        const others = {
            'power': constants.TOGGLE_ON,
            'operationMode': constants.OPERATION_MODE_HEAT,
            'economy': constants.TOGGLE_ON,
            'heatingThreshold': 25
        };

        await Promise.all(powerFirst ?
            [write(coordinator, client, off), write(coordinator, client, others)] :
            [write(coordinator, client, others), write(coordinator, client, off)]);

        assert.deepStrictEqual(client.requests, [['setPowerState', constants.TOGGLE_OFF]]);
    }
});

test('DeviceWriteCoordinator selects the Auto fan speed over a manual one (R3, any order)', async () => {
    for (const autoFirst of [true, false]) {
        const coordinator = new DeviceWriteCoordinator(createLog(), 0, 0);
        const client = createClient(unitOnInCool);
        const auto = { 'fanAuto': true };
        const manual = { 'fanSpeed': constants.FAN_SPEED_QUIET };

        await Promise.all(autoFirst ?
            [write(coordinator, client, auto), write(coordinator, client, manual)] :
            [write(coordinator, client, manual), write(coordinator, client, auto)]);

        assert.deepStrictEqual(client.requests, [['setFanSpeed', constants.FAN_SPEED_AUTO]]);
    }
});

test('DeviceWriteCoordinator drops a fixed vertical direction when swing is turned on (R4)', async () => {
    const coordinator = new DeviceWriteCoordinator(createLog(), 0, 0);
    const client = createClient(unitOnInCool);

    await Promise.all([
        write(coordinator, client, { 'verticalDirection': 4 }),
        write(coordinator, client, { 'swing': constants.TOGGLE_ON })
    ]);

    assert.deepStrictEqual(client.requests, [['setAirflowVerticalSwingState', constants.TOGGLE_ON]]);
});

[
    // [current mode, current target, staged mode, thresholds, expected target (null = none)]
    [constants.OPERATION_MODE_COOL, 22, constants.OPERATION_MODE_HEAT, { 'heatingThreshold': 21, 'coolingThreshold': 25 }, 21],
    [constants.OPERATION_MODE_HEAT, 22, constants.OPERATION_MODE_COOL, { 'heatingThreshold': 21, 'coolingThreshold': 25 }, 25],
    [constants.OPERATION_MODE_COOL, 22, undefined, { 'heatingThreshold': 21 }, null],
    [constants.OPERATION_MODE_COOL, 22, undefined, { 'coolingThreshold': 24 }, 24],
    [constants.OPERATION_MODE_COOL, 22, constants.OPERATION_MODE_FAN, { 'coolingThreshold': 24 }, null],
    // Auto: the setpoint is the midpoint, rounded away from the current one
    [constants.OPERATION_MODE_COOL, 22, constants.OPERATION_MODE_AUTO, { 'heatingThreshold': 20, 'coolingThreshold': 23 }, 21.5],
    [constants.OPERATION_MODE_AUTO, 22, undefined, { 'coolingThreshold': 23 }, 22.5]
].forEach(([currentMode, currentTarget, stagedMode, thresholds, expected]) => {
    test('DeviceWriteCoordinator resolves thresholds ' + JSON.stringify(thresholds) + ' with mode ' + (stagedMode || currentMode) + ' (current: ' + currentMode + ') to ' + expected + ' (R5)', async () => {
        const coordinator = new DeviceWriteCoordinator(createLog(), 0, 0);
        const client = createClient(Object.assign({}, unitOnInCool, {
            'operationMode': currentMode,
            'targetTemperature': currentTarget
        }));
        const changes = Object.assign({}, thresholds);

        if (stagedMode !== undefined) {
            changes.operationMode = stagedMode;
        }

        await write(coordinator, client, changes);

        const parameters = {};
        const expectedRequests = [];

        if (stagedMode !== undefined) {
            parameters[constants.PARAMETER_OPERATION_MODE] = constants.OPERATION_MODE_TO_PARAMETER_VALUE_MAP[stagedMode];
            expectedRequests.push(['setOperationMode', stagedMode]);
        }

        if (expected !== null) {
            parameters[constants.PARAMETER_SET_TEMPERATURE] = (expected * 10).toString();
            expectedRequests.push(['setTargetTemperature', expected]);
        }

        // One value is written with the client's own setter, several in a
        // single request
        assert.deepStrictEqual(
            client.requests,
            (expectedRequests.length > 1 ? [['setParameters', parameters]] : expectedRequests)
        );
    });
});

test('DeviceWriteCoordinator lets an explicit target temperature win over thresholds', async () => {
    const coordinator = new DeviceWriteCoordinator(createLog(), 0, 0);
    const client = createClient(unitOnInCool);

    await Promise.all([
        write(coordinator, client, { 'coolingThreshold': 25 }),
        write(coordinator, client, { 'targetTemperature': 23 })
    ]);

    assert.deepStrictEqual(client.requests, [['setTargetTemperature', 23]]);
});

test('DeviceWriteCoordinator fails a batch with thresholds when the operation mode can\'t be read', async () => {
    const coordinator = new DeviceWriteCoordinator(createLog(), 0, 0);
    const client = createClient(Object.assign({}, unitOnInCool, { 'operationMode': undefined }));

    await assert.rejects(
        write(coordinator, client, { 'coolingThreshold': 25 }),
        (error) => error === 'getOperationMode error'
    );
    assert.deepStrictEqual(client.requests, []);
});

test('DeviceWriteCoordinator writes the values one at a time when a single request fails', async () => {
    const log = createLog();
    const coordinator = new DeviceWriteCoordinator(log, 0, 0);
    const client = createClient(Object.assign({}, unitOnInCool, { 'power': constants.TOGGLE_OFF }));

    client.setParametersError = 'setParameters error';

    await write(coordinator, client, {
        'economy': constants.TOGGLE_ON,
        'operationMode': constants.OPERATION_MODE_HEAT,
        'power': constants.TOGGLE_ON
    });

    assert.deepStrictEqual(client.requests.slice(1), [
        ['setPowerState', constants.TOGGLE_ON],
        ['setOperationMode', constants.OPERATION_MODE_HEAT],
        ['setEconomyState', constants.TOGGLE_ON]
    ]);
    assert.strictEqual(log.warn.mock.callCount(), 1);
});

test('DeviceWriteCoordinator reports a failed write to every write of the batch', async () => {
    const coordinator = new DeviceWriteCoordinator(createLog(), 0, 0);
    const client = createClient(unitOnInCool);

    client.setEconomyState = (deviceId, value, callback) => callback('setEconomyState error');

    const results = await Promise.allSettled([
        write(coordinator, client, { 'economy': constants.TOGGLE_ON }),
        write(coordinator, client, { 'economy': constants.TOGGLE_ON })
    ]);

    assert.deepStrictEqual(
        results.map((result) => result.reason),
        ['setEconomyState error', 'setEconomyState error']
    );
});

test('DeviceWriteCoordinator rejects unknown changes', () => {
    const coordinator = new DeviceWriteCoordinator(createLog(), 0, 0);

    assert.throws(
        () => coordinator.write(createClient(unitOnInCool), 'device', { 'minimumHeat': constants.TOGGLE_ON }, () => {}),
        /Unknown change: minimumHeat/
    );
});
