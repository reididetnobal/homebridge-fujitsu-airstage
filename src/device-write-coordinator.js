'use strict';

// Sits between the accessories and the Airstage clients, and turns the
// writes HomeKit makes to a device into as few writes to the unit as
// possible.
//
// HomeKit scenes and automations write several characteristics at once, in
// no guaranteed order, often across several accessories of the same unit.
// Writes made to a device within a short window are merged into one batch,
// conflicts between them are resolved with fixed rules (so the result
// doesn't depend on the order of the writes), and the batch is written in a
// single request. Every write calls back once its batch has been written to
// the unit (or failed), so HomeKit sees the real outcome.
//
// Writes to one device are never sent concurrently: a batch is only written
// once the previous one for the same device is done.

const constants = require('./airstage/constants');
const temperature = require('./mappings/temperature');

const CELSIUS = constants.TEMPERATURE_SCALE_CELSIUS;

function toggleField(parameter, getterName, setterName) {
    return {
        'parameter': parameter,
        'toParameterValue': (value) => constants.TOGGLE_TO_PARAMETER_VALUE_MAP[value],
        'get': (client, deviceId, callback) => client[getterName](deviceId, callback),
        'set': (client, deviceId, value, callback) => client[setterName](deviceId, value, callback)
    };
}

// Every value that can be written, in the order they are written when they
// have to be written one at a time (power first, so the unit is on before
// the rest is applied)
const FIELDS = {
    'power': toggleField(
        constants.PARAMETER_ON_OFF,
        'getPowerState',
        'setPowerState'
    ),
    'operationMode': {
        'parameter': constants.PARAMETER_OPERATION_MODE,
        'toParameterValue': (value) => constants.OPERATION_MODE_TO_PARAMETER_VALUE_MAP[value],
        'get': (client, deviceId, callback) => client.getOperationMode(deviceId, callback),
        'set': (client, deviceId, value, callback) => client.setOperationMode(deviceId, value, callback)
    },
    'targetTemperature': {
        'parameter': constants.PARAMETER_SET_TEMPERATURE,
        'normalize': (value) => temperature.closestValidTemperature(value),
        'toParameterValue': (value) => Math.round(temperature.closestValidTemperature(value) * 10).toString(),
        'get': (client, deviceId, callback) => client.getTargetTemperature(deviceId, CELSIUS, callback),
        'set': (client, deviceId, value, callback) => client.setTargetTemperature(deviceId, value, CELSIUS, callback)
    },
    'fanSpeed': {
        'parameter': constants.PARAMETER_FAN_SPEED,
        'toParameterValue': (value) => constants.FAN_SPEED_TO_PARAMETER_VALUE_MAP[value],
        'get': (client, deviceId, callback) => client.getFanSpeed(deviceId, callback),
        'set': (client, deviceId, value, callback) => client.setFanSpeed(deviceId, value, callback)
    },
    'swing': toggleField(
        constants.PARAMETER_AIRFLOW_VERTICAL_SWING,
        'getAirflowVerticalSwingState',
        'setAirflowVerticalSwingState'
    ),
    'verticalDirection': {
        'parameter': constants.PARAMETER_AIRFLOW_VERTICAL_DIRECTION,
        'normalize': (value) => Math.min(
            Math.max(value, constants.MIN_AIRFLOW_VERTICAL_DIRECTION),
            constants.MAX_AIRFLOW_VERTICAL_DIRECTION
        ),
        'toParameterValue': (value) => FIELDS.verticalDirection.normalize(value).toString(),
        'get': (client, deviceId, callback) => client.getAirflowVerticalDirection(deviceId, callback),
        'set': (client, deviceId, value, callback) => client.setAirflowVerticalDirection(deviceId, value, callback)
    },
    'economy': toggleField(
        constants.PARAMETER_ECONOMY,
        'getEconomyState',
        'setEconomyState'
    ),
    'powerful': toggleField(
        constants.PARAMETER_POWERFUL,
        'getPowerfulState',
        'setPowerfulState'
    ),
    'energySavingFan': toggleField(
        constants.PARAMETER_ENERGY_SAVING_FAN,
        'getEnergySavingFanState',
        'setEnergySavingFanState'
    )
};

const FIELD_NAMES = Object.keys(FIELDS);

class DeviceWriteCoordinator {

    // windowMs: how long to wait for more writes after the last one
    // maxDelayMs: how long a write can wait at most (a slider being dragged
    // keeps writing)
    constructor(log, windowMs = 300, maxDelayMs = 1000) {
        this._log = log;
        this._windowMs = windowMs;
        this._maxDelayMs = maxDelayMs;
        this._devices = new Map();
    }

    // Adds changes (e.g. { 'power': TOGGLE_ON, 'economy': TOGGLE_ON }) to the
    // device's next batch. callback(error) is called once the batch has been
    // written to the unit.
    //
    // Besides the fields above, changes can hold values that are resolved
    // when the batch is written:
    // - fanAuto: true selects the "Auto" fan speed (TargetFanState / Auto fan
    //   speed switch), and beats any manual fan speed in the same batch
    // - coolingThreshold / heatingThreshold: Heater Cooler thresholds, turned
    //   into a target temperature according to the batch's operation mode
    write(client, deviceId, changes, callback) {
        const device = this._getDevice(deviceId);

        if (device.pending === null) {
            device.pending = {
                'client': client,
                'changes': {},
                'fanAuto': false,
                'thresholds': {},
                'callbacks': [],
                'firstWriteAt': Date.now()
            };
        }

        const pending = device.pending;

        Object.keys(changes).forEach(function(name) {
            const value = changes[name];

            if (name === 'fanAuto') {
                pending.fanAuto = (pending.fanAuto || value === true);
            } else if (name === 'coolingThreshold') {
                pending.thresholds.cooling = value;
            } else if (name === 'heatingThreshold') {
                pending.thresholds.heating = value;
            } else if (name === 'power') {
                // Turning the unit off wins over turning it on (see R1),
                // whatever the order of the writes
                pending.changes.power = (
                    pending.changes.power === constants.TOGGLE_OFF ?
                        constants.TOGGLE_OFF :
                        value
                );
            } else if (FIELDS[name] !== undefined) {
                pending.changes[name] = value;
            } else {
                throw new Error('Unknown change: ' + name);
            }
        });

        pending.callbacks.push(callback);

        this._schedule(deviceId, device);
    }

    // Conflict rules, applied to the merged batch in this order. `current`
    // holds the unit's current value for each field (undefined when unknown).
    // Returns the fields to write.
    resolve(batch, current) {
        const changes = Object.assign({}, batch.changes);

        // R1: turning the unit off wins, everything else is dropped ("turn
        // off" scenes must turn the unit off, whatever else they replay)
        if (changes.power === constants.TOGGLE_OFF) {
            return this._withoutUnchangedFields(
                { 'power': constants.TOGGLE_OFF },
                current
            );
        }

        // R3: "Auto" fan speed beats a manual fan speed
        if (batch.fanAuto) {
            changes.fanSpeed = constants.FAN_SPEED_AUTO;
        }

        // R4: vertical swing beats a fixed vertical direction (they're
        // mutually exclusive on the unit)
        if (changes.swing === constants.TOGGLE_ON) {
            delete changes.verticalDirection;
        }

        // R5: Heater Cooler thresholds are turned into a target temperature
        // using the operation mode of the batch when it changes it (not the
        // unit's current one). An explicit target temperature (Thermostat)
        // in the same batch wins.
        if (
            Object.keys(batch.thresholds).length > 0 &&
            changes.targetTemperature === undefined
        ) {
            const operationMode = (
                changes.operationMode !== undefined ?
                    changes.operationMode :
                    current.operationMode
            );
            const targetTemperature = temperature.targetTemperatureForThresholdTemperatures(
                operationMode,
                current.targetTemperature,
                batch.thresholds
            );

            if (targetTemperature !== null) {
                changes.targetTemperature = targetTemperature;
            }
        }

        // R6: values the unit already has are dropped
        return this._withoutUnchangedFields(changes, current);
    }

    _withoutUnchangedFields(changes, current) {
        const result = {};

        FIELD_NAMES.forEach(function(name) {
            if (changes[name] === undefined) {
                return;
            }

            const normalize = FIELDS[name].normalize || ((value) => value);

            if (
                current[name] === undefined ||
                normalize(changes[name]) !== current[name]
            ) {
                result[name] = changes[name];
            }
        });

        return result;
    }

    _getDevice(deviceId) {
        if (!this._devices.has(deviceId)) {
            this._devices.set(deviceId, {
                'pending': null,
                'timer': null,
                'writing': false,
                'flushWhenDone': false
            });
        }

        return this._devices.get(deviceId);
    }

    _schedule(deviceId, device) {
        if (device.timer !== null) {
            clearTimeout(device.timer);
        }

        const waited = (Date.now() - device.pending.firstWriteAt);
        const delay = Math.max(
            0,
            Math.min(this._windowMs, (this._maxDelayMs - waited))
        );

        device.timer = setTimeout(
            (function() {
                device.timer = null;

                this._flush(deviceId, device);
            }).bind(this),
            delay
        );
    }

    _flush(deviceId, device) {
        if (device.writing) {
            // Written once the batch being written is done
            device.flushWhenDone = true;

            return;
        }

        const batch = device.pending;

        if (batch === null) {
            return;
        }

        device.pending = null;
        device.writing = true;

        this._writeBatch(deviceId, batch, (function(error) {
            device.writing = false;

            batch.callbacks.forEach(function(callback) {
                callback(error);
            });

            if (device.flushWhenDone) {
                device.flushWhenDone = false;

                this._flush(deviceId, device);
            }
        }).bind(this));
    }

    _writeBatch(deviceId, batch, callback) {
        const client = batch.client;

        this._readCurrentValues(client, deviceId, batch, (function(error, current) {
            if (error) {
                return callback(error);
            }

            const changes = this.resolve(batch, current);
            const names = FIELD_NAMES.filter((name) => changes[name] !== undefined);

            // R7: nothing to write, no request
            if (names.length === 0) {
                this._log.debug(
                    '[DeviceWriteCoordinator] ' + deviceId + ': nothing to write'
                );

                return callback(null);
            }

            this._log.debug(
                '[DeviceWriteCoordinator] ' + deviceId + ': writing ' + JSON.stringify(changes)
            );

            if (names.length === 1) {
                return FIELDS[names[0]].set(
                    client,
                    deviceId,
                    changes[names[0]],
                    (error) => callback(error || null)
                );
            }

            const parameters = {};

            names.forEach(function(name) {
                parameters[FIELDS[name].parameter] = FIELDS[name].toParameterValue(changes[name]);
            });

            client.setParameters(deviceId, parameters, (function(error) {
                if (!error) {
                    return callback(null);
                }

                // Fall back to one request per value, e.g. if the unit (or
                // the cloud API) doesn't accept several parameters at once
                this._log.warn(
                    '[DeviceWriteCoordinator] ' + deviceId + ': writing ' +
                    JSON.stringify(parameters) + ' in one request failed (' +
                    error + '), writing them one at a time'
                );

                this._writeOneAtATime(client, deviceId, names, changes, callback);
            }).bind(this));
        }).bind(this));
    }

    _writeOneAtATime(client, deviceId, names, changes, callback) {
        if (names.length === 0) {
            return callback(null);
        }

        const name = names[0];

        FIELDS[name].set(client, deviceId, changes[name], (function(error) {
            if (error) {
                return callback(error);
            }

            this._writeOneAtATime(client, deviceId, names.slice(1), changes, callback);
        }).bind(this));
    }

    // Reads the current value of every field the batch may write (the
    // clients serve them from their cache). A field that can't be read is
    // left undefined, so it's written anyway; the operation mode and target
    // temperature are required to resolve threshold temperatures though.
    _readCurrentValues(client, deviceId, batch, callback) {
        const names = new Set(Object.keys(batch.changes));
        const hasThresholds = (Object.keys(batch.thresholds).length > 0);

        if (batch.fanAuto) {
            names.add('fanSpeed');
        }

        if (hasThresholds) {
            names.add('operationMode');
            names.add('targetTemperature');
        }

        const current = {};
        const errors = {};
        const remaining = FIELD_NAMES.filter((name) => names.has(name));

        const readNext = (function() {
            if (remaining.length === 0) {
                if (hasThresholds && batch.changes.targetTemperature === undefined) {
                    const requiredError = (
                        (batch.changes.operationMode === undefined && errors.operationMode) ||
                        errors.targetTemperature
                    );

                    if (requiredError) {
                        return callback(requiredError, null);
                    }
                }

                return callback(null, current);
            }

            const name = remaining.shift();

            FIELDS[name].get(client, deviceId, function(error, value) {
                if (error) {
                    errors[name] = error;
                } else if (value !== null && value !== undefined) {
                    current[name] = value;
                }

                readNext();
            });
        }).bind(this);

        readNext();
    }
}

DeviceWriteCoordinator.FIELD_NAMES = FIELD_NAMES;

module.exports = DeviceWriteCoordinator;
