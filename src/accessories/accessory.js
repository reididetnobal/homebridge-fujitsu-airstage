'use strict';

const airstage = require('./../airstage');

class Accessory {

    constructor(platform, accessory) {
        this.platform = platform;
        this.accessory = accessory;
        this.dynamicServiceCharacteristics = [];

        this.Service = this.platform.Service;
        this.Characteristic = this.platform.Characteristic;

        this.deviceId = this.accessory.context.deviceId;
        this.airstageClient = this.accessory.context.airstageClient;

        this.accessory.getService(this.Service.AccessoryInformation)
            .setCharacteristic(this.Characteristic.Manufacturer, airstage.constants.MANUFACTURER_FUJITSU)
            .setCharacteristic(this.Characteristic.Model, this.accessory.context.model)
            .setCharacteristic(this.Characteristic.SerialNumber, this.accessory.context.deviceId);
    }

    _refreshDynamicServiceCharacteristics() {
        this.platform.accessoryManager.refreshServiceCharacteristics(
            this.service,
            this.dynamicServiceCharacteristics
        );
    }

    // Completes a set call without writing anything to the unit, because it
    // is already in the requested state
    _completeWithoutChange(methodName, callback) {
        this.platform.log.debug(
            '[' + this.constructor.name + '] call to ' + methodName +
            ' successful, already in the requested state: nothing to change'
        );

        callback(null);
    }

    // Writes changes (e.g. { 'power': TOGGLE_ON, 'economy': TOGGLE_ON }) to
    // the unit through the platform's DeviceWriteCoordinator, which batches
    // them with the other writes made to the same unit at the same time and
    // skips values the unit already has. Calls back once the batch has been
    // written to the unit.
    _write(methodName, changes, callback) {
        this.platform.writeCoordinator.write(
            this.airstageClient,
            this.deviceId,
            changes,
            (function(error) {
                if (error) {
                    this._logMethodCallResult(methodName, error);

                    return callback(error);
                }

                this._logMethodCallResult(methodName, null, null);

                this._refreshDynamicServiceCharacteristics();
                this._refreshRelatedAccessoryCharacteristics();

                callback(null);
            }).bind(this)
        );
    }

    // Calls `write` unless `read` reports that the unit already has `value`.
    // HomeKit scenes write back every value they captured, so a scene that
    // matches the current state shouldn't change anything. If `read` fails,
    // the value is written anyway (as before this check existed).
    _writeIfChanged(methodName, read, value, callback, write) {
        read((function(error, currentValue) {
            if (!error && currentValue === value) {
                return this._completeWithoutChange(methodName, callback);
            }

            write();
        }).bind(this));
    }

    _logMethodCall(methodName, value) {
        let logMessage = '[' + this.constructor.name + '] called ' + methodName;

        if (value) {
            logMessage = logMessage + ' with value: ' + value;
        }

        this.platform.log.debug(logMessage);
    }

    _logMethodCallResult(methodName, error, value) {
        let logMessage = '[' + this.constructor.name + '] call to ' + methodName;

        if (error) {
            logMessage = logMessage + ' unsuccessful, resulted in error: ' + error;
            this.platform.log.error(logMessage);
        } else {
            logMessage = logMessage + ' successful';
            if (value !== null) {
                logMessage = logMessage + ', resulted in value: ' + value;
            }

            this.platform.log.debug(logMessage);
        }
    }
}

module.exports = Accessory;
