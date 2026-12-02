'use strict';

const assert = require('node:assert');
const { mock, test } = require('node:test');
const PowerfulSwitchAccessory = require('../../src/accessories/powerful-switch-accessory');
const MockHomebridge = require('../../src/test/mock-homebridge');
const airstage = require('../../src/airstage');

const mockHomebridge = new MockHomebridge();
const platformAccessory = new mockHomebridge.platform.api.platformAccessory(
    'test-name',
    'test-uuid'
);
platformAccessory.context.airstageClient = mockHomebridge.platform.airstageCloudClient;

test('PowerfulSwitchAccessory#constructor registers accessory', (context) => {
    context.mock.method(
        platformAccessory,
        'getService'
    );
    const powerfulSwitchAccessory = new PowerfulSwitchAccessory(
        mockHomebridge.platform,
        platformAccessory
    );

    assert.strictEqual(platformAccessory.getService.mock.calls.length, 2);
    assert.strictEqual(
        platformAccessory.getService.mock.calls[0].arguments[0],
        mockHomebridge.platform.Service.AccessoryInformation
    );
    assert.strictEqual(
        platformAccessory.getService.mock.calls[1].arguments[0],
        mockHomebridge.platform.Service.Switch
    );

    mockHomebridge.resetMocks();
});

test('PowerfulSwitchAccessory#constructor configures event listeners', (context) => {
    const powerfulSwitchAccessory = new PowerfulSwitchAccessory(
        mockHomebridge.platform,
        platformAccessory
    );

    assert.strictEqual(mockHomebridge.service.getCharacteristic.mock.calls.length, 2);
    assert.strictEqual(
        mockHomebridge.service.getCharacteristic.mock.calls[0].arguments[0],
        mockHomebridge.platform.Characteristic.On
    );
    assert.strictEqual(
        mockHomebridge.service.getCharacteristic.mock.calls[1].arguments[0],
        mockHomebridge.platform.Characteristic.Name
    );
    assert.strictEqual(mockHomebridge.characteristic.on.mock.calls.length, 3);
    assert.strictEqual(
        mockHomebridge.characteristic.on.mock.calls[0].arguments[0],
        'get'
    );
    assert.strictEqual(
        mockHomebridge.characteristic.on.mock.calls[0].arguments[1].name,
        powerfulSwitchAccessory.getOn.bind(powerfulSwitchAccessory).name
    );
    assert.strictEqual(
        mockHomebridge.characteristic.on.mock.calls[1].arguments[0],
        'set'
    );
    assert.strictEqual(
        mockHomebridge.characteristic.on.mock.calls[1].arguments[1].name,
        powerfulSwitchAccessory.setOn.bind(powerfulSwitchAccessory).name
    );
    assert.strictEqual(
        mockHomebridge.characteristic.on.mock.calls[2].arguments[0],
        'get'
    );
    assert.strictEqual(
        mockHomebridge.characteristic.on.mock.calls[2].arguments[1].name,
        powerfulSwitchAccessory.getName.bind(powerfulSwitchAccessory).name
    );

    mockHomebridge.resetMocks();
});

test('PowerfulSwitchAccessory#getOn when getPowerState returns error', (context, done) => {
    context.mock.method(
        platformAccessory.context.airstageClient,
        'getPowerState',
        (deviceId, callback) => {
            callback('getPowerState error', null);
        }
    );
    const powerfulSwitchAccessory = new PowerfulSwitchAccessory(
        mockHomebridge.platform,
        platformAccessory
    );

    powerfulSwitchAccessory.getOn(function(error, value) {
        assert.strictEqual(error, 'getPowerState error');
        assert.strictEqual(value, null);

        mockHomebridge.resetMocks();

        done();
    });
});

test('PowerfulSwitchAccessory#getOn when getPowerState returns OFF', (context, done) => {
    context.mock.method(
        platformAccessory.context.airstageClient,
        'getPowerState',
        (deviceId, callback) => {
            callback(null, airstage.constants.TOGGLE_OFF);
        }
    );
    const powerfulSwitchAccessory = new PowerfulSwitchAccessory(
        mockHomebridge.platform,
        platformAccessory
    );

    powerfulSwitchAccessory.getOn(function(error, value) {
        assert.strictEqual(error, null);
        assert.strictEqual(value, false);

        mockHomebridge.resetMocks();

        done();
    });
});

test('PowerfulSwitchAccessory#getOn when getPowerState returns ON and getPowerfulState returns error', (context, done) => {
    context.mock.method(
        platformAccessory.context.airstageClient,
        'getPowerState',
        (deviceId, callback) => {
            callback(null, airstage.constants.TOGGLE_ON);
        }
    );
    context.mock.method(
        platformAccessory.context.airstageClient,
        'getPowerfulState',
        (deviceId, callback) => {
            callback('getPowerfulState error', null);
        }
    );
    const powerfulSwitchAccessory = new PowerfulSwitchAccessory(
        mockHomebridge.platform,
        platformAccessory
    );

    powerfulSwitchAccessory.getOn(function(error, value) {
        assert.strictEqual(error, 'getPowerfulState error');
        assert.strictEqual(value, null);

        mockHomebridge.resetMocks();

        done();
    });
});

test('PowerfulSwitchAccessory#getOn when getPowerState returns ON and getPowerfulState returns ON', (context, done) => {
    context.mock.method(
        platformAccessory.context.airstageClient,
        'getPowerState',
        (deviceId, callback) => {
            callback(null, airstage.constants.TOGGLE_ON);
        }
    );
    context.mock.method(
        platformAccessory.context.airstageClient,
        'getPowerfulState',
        (deviceId, callback) => {
            callback(null, airstage.constants.TOGGLE_ON);
        }
    );
    const powerfulSwitchAccessory = new PowerfulSwitchAccessory(
        mockHomebridge.platform,
        platformAccessory
    );

    powerfulSwitchAccessory.getOn(function(error, value) {
        assert.strictEqual(error, null);
        assert.strictEqual(value, true);

        mockHomebridge.resetMocks();

        done();
    });
});

test('PowerfulSwitchAccessory#getOn when getPowerState returns ON and getPowerfulState returns OFF', (context, done) => {
    context.mock.method(
        platformAccessory.context.airstageClient,
        'getPowerState',
        (deviceId, callback) => {
            callback(null, airstage.constants.TOGGLE_ON);
        }
    );
    context.mock.method(
        platformAccessory.context.airstageClient,
        'getPowerfulState',
        (deviceId, callback) => {
            callback(null, airstage.constants.TOGGLE_OFF);
        }
    );
    const powerfulSwitchAccessory = new PowerfulSwitchAccessory(
        mockHomebridge.platform,
        platformAccessory
    );

    powerfulSwitchAccessory.getOn(function(error, value) {
        assert.strictEqual(error, null);
        assert.strictEqual(value, false);

        mockHomebridge.resetMocks();

        done();
    });
});

test('PowerfulSwitchAccessory#setOn when getPowerState returns error', (context, done) => {
    const powerfulSwitchAccessory = new PowerfulSwitchAccessory(
        mockHomebridge.platform,
        platformAccessory
    );
    context.mock.method(
        platformAccessory.context.airstageClient,
        'getPowerState',
        (deviceId, callback) => {
            callback('getPowerState error', null);
        }
    );

    powerfulSwitchAccessory.setOn(true, function(error) {
        assert.strictEqual(error, 'getPowerState error');

        mockHomebridge.resetMocks();

        done();
    });
});

test('PowerfulSwitchAccessory#setOn when getPowerState returns ON and setPowerfulState returns error', (context, done) => {
    context.mock.method(
        platformAccessory.context.airstageClient,
        'getPowerState',
        (deviceId, callback) => {
            callback(null, airstage.constants.TOGGLE_ON);
        }
    );
    context.mock.method(
        platformAccessory.context.airstageClient,
        'setPowerfulState',
        (deviceId, powerfulState, callback) => {
            callback('setPowerfulState error');
        }
    );
    const powerfulSwitchAccessory = new PowerfulSwitchAccessory(
        mockHomebridge.platform,
        platformAccessory
    );

    powerfulSwitchAccessory.setOn(true, function(error) {
        assert.strictEqual(error, 'setPowerfulState error');

        mockHomebridge.resetMocks();

        done();
    });
});

test('PowerfulSwitchAccessory#setOn when getPowerState returns ON', (context, done) => {
    context.mock.method(
        platformAccessory.context.airstageClient,
        'getPowerState',
        (deviceId, callback) => {
            callback(null, airstage.constants.TOGGLE_ON);
        }
    );
    context.mock.method(
        platformAccessory.context.airstageClient,
        'setPowerfulState',
        (deviceId, powerfulState, callback) => {
            assert.strictEqual(powerfulState, airstage.constants.TOGGLE_ON);

            callback(null);
        }
    );
    const powerfulSwitchAccessory = new PowerfulSwitchAccessory(
        mockHomebridge.platform,
        platformAccessory
    );

    powerfulSwitchAccessory.setOn(true, function(error) {
        assert.strictEqual(error, null);

        mockHomebridge.resetMocks();

        done();
    });
});

test('PowerfulSwitchAccessory#setOn when getPowerState returns OFF and setPowerState returns error', (context, done) => {
    context.mock.method(
        platformAccessory.context.airstageClient,
        'getPowerState',
        (deviceId, callback) => {
            callback(null, airstage.constants.TOGGLE_OFF);
        }
    );
    context.mock.method(
        platformAccessory.context.airstageClient,
        'setPowerState',
        (deviceId, powerState, callback) => {
            callback('setPowerState error');
        }
    );
    const powerfulSwitchAccessory = new PowerfulSwitchAccessory(
        mockHomebridge.platform,
        platformAccessory
    );

    powerfulSwitchAccessory.setOn(true, function(error) {
        assert.strictEqual(error, 'setPowerState error');

        mockHomebridge.resetMocks();

        done();
    });
});

test('PowerfulSwitchAccessory#setOn when getPowerState returns OFF and setPowerfulState returns error', (context, done) => {
    context.mock.method(
        platformAccessory.context.airstageClient,
        'getPowerState',
        (deviceId, callback) => {
            callback(null, airstage.constants.TOGGLE_OFF);
        }
    );
    context.mock.method(
        platformAccessory.context.airstageClient,
        'setPowerState',
        (deviceId, powerState, callback) => {
            callback(null);
        }
    );
    context.mock.method(
        platformAccessory.context.airstageClient,
        'setPowerfulState',
        (deviceId, powerfulState, callback) => {
            callback('setPowerfulState error');
        }
    );
    const powerfulSwitchAccessory = new PowerfulSwitchAccessory(
        mockHomebridge.platform,
        platformAccessory
    );

    powerfulSwitchAccessory.setOn(true, function(error) {
        assert.strictEqual(error, 'setPowerfulState error');

        mockHomebridge.resetMocks();

        done();
    });
});

test('PowerfulSwitchAccessory#setOn when getPowerState returns OFF', (context, done) => {
    context.mock.method(
        platformAccessory.context.airstageClient,
        'getPowerState',
        (deviceId, callback) => {
            callback(null, airstage.constants.TOGGLE_OFF);
        }
    );
    context.mock.method(
        platformAccessory.context.airstageClient,
        'setPowerState',
        (deviceId, powerState, callback) => {
            assert.strictEqual(powerState, airstage.constants.TOGGLE_ON);

            callback(null);
        }
    );
    context.mock.method(
        platformAccessory.context.airstageClient,
        'setPowerfulState',
        (deviceId, powerfulState, callback) => {
            assert.strictEqual(powerfulState, airstage.constants.TOGGLE_ON);

            callback(null);
        }
    );
    const powerfulSwitchAccessory = new PowerfulSwitchAccessory(
        mockHomebridge.platform,
        platformAccessory
    );

    powerfulSwitchAccessory.setOn(true, function(error) {
        assert.strictEqual(error, null);

        mockHomebridge.resetMocks();

        done();
    });
});

test('PowerfulSwitchAccessory#getName when getName returns error', (context, done) => {
    context.mock.method(
        platformAccessory.context.airstageClient,
        'getName',
        (deviceId, callback) => {
            callback('getName error', null);
        }
    );
    const powerfulSwitchAccessory = new PowerfulSwitchAccessory(
        mockHomebridge.platform,
        platformAccessory
    );

    powerfulSwitchAccessory.getName(function(error, name) {
        assert.strictEqual(error, 'getName error');
        assert.strictEqual(name, null);

        mockHomebridge.resetMocks();

        done();
    });
});

test('PowerfulSwitchAccessory#getName returns name with expected suffix', (context, done) => {
    context.mock.method(
        platformAccessory.context.airstageClient,
        'getName',
        (deviceId, callback) => {
            callback(null, 'Test Device');
        }
    );
    const powerfulSwitchAccessory = new PowerfulSwitchAccessory(
        mockHomebridge.platform,
        platformAccessory
    );

    powerfulSwitchAccessory.getName(function(error, name) {
        assert.strictEqual(error, null);
        assert.strictEqual(name, 'Test Device Powerful Switch');

        mockHomebridge.resetMocks();

        done();
    });
});

test('PowerfulSwitchAccessory#setOn(false) when getPowerState returns OFF does not write anything', (context, done) => {
    const client = platformAccessory.context.airstageClient;
    const writeMethodNames = [
        'setPowerState',
        'setOperationMode',
        'setFanSpeed',
        'setTargetTemperature',
        'setEconomyState',
        'setPowerfulState',
        'setEnergySavingFanState',
        'setMinimumHeatState'
    ];
    context.mock.method(
        client,
        'getPowerState',
        (deviceId, callback) => {
            callback(null, airstage.constants.TOGGLE_OFF);
        }
    );
    // Recorded before calling back: mock.calls is only updated once the
    // mocked method returns, and these callbacks run synchronously
    const writes = [];
    writeMethodNames.forEach((writeMethodName) => {
        context.mock.method(client, writeMethodName, (...args) => {
            writes.push(writeMethodName);
            args[args.length - 1](null);
        });
    });
    const accessory = new PowerfulSwitchAccessory(
        mockHomebridge.platform,
        platformAccessory
    );

    accessory.setOn(false, function(error) {
        assert.strictEqual(error, null);
        assert.deepStrictEqual(writes, []);

        mockHomebridge.resetMocks();

        done();
    });
});
