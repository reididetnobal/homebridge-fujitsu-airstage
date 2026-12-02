'use strict';

const Accessory = require('./accessory');
const airstage = require('./../airstage');

class FanModeSwitchAccessory extends Accessory {

    constructor(platform, accessory) {
        super(platform, accessory);

        this.lastKnownFanSpeed = null;

        this.service = (
            this.accessory.getService(this.Service.Switch) ||
            this.accessory.addService(this.Service.Switch)
        );

        this.service.getCharacteristic(this.Characteristic.On)
            .on('get', this.getOn.bind(this))
            .on('set', this.setOn.bind(this));

        this.service.getCharacteristic(this.Characteristic.Name)
            .on('get', this.getName.bind(this));
    }

    getOn(callback) {
        const methodName = this.getOn.name;

        this._logMethodCall(methodName);

        this.airstageClient.getPowerState(
            this.deviceId,
            (function(error, powerState) {
                let value = null;

                if (error) {
                    this._logMethodCallResult(methodName, error);

                    return callback(error, null);
                }

                if (powerState === airstage.constants.TOGGLE_OFF) {
                    value = false;

                    this._logMethodCallResult(methodName, null, value);

                    return callback(null, value);
                }

                this.airstageClient.getFanSpeed(
                    this.deviceId,
                    (function(error, fanSpeed) {
                        let value = null;

                        if (error) {
                            this._logMethodCallResult(methodName, error);

                            return callback(error, null);
                        }

                        value = (fanSpeed === airstage.constants.FAN_SPEED_AUTO);

                        this._logMethodCallResult(methodName, null, value);

                        callback(null, value);
                    }).bind(this)
                );
            }).bind(this)
        );
    }

    setOn(value, callback) {
        const methodName = this.setOn.name;

        this._logMethodCall(methodName, value);

        let fanSpeed = null;

        if (value) {
            fanSpeed = airstage.constants.FAN_SPEED_AUTO;
        } else {
            if (this.lastKnownFanSpeed !== null) {
                fanSpeed = this.lastKnownFanSpeed;
            } else {
                fanSpeed = airstage.constants.FAN_SPEED_LOW;
            }
        }

        this.airstageClient.getPowerState(
            this.deviceId,
            (function(error, powerState) {
                if (error) {
                    this._logMethodCallResult(methodName, error);

                    return callback(error);
                }

                // Turning this off is already satisfied while the unit is
                // off: don't power the unit on just to switch it off (HomeKit
                // scenes captured with the unit off replay "off" here)
                if (powerState === airstage.constants.TOGGLE_OFF && !value) {
                    return this._completeWithoutChange(methodName, callback);
                }

                this._setFanSpeed(
                    methodName,
                    fanSpeed,
                    powerState,
                    callback
                );
            }).bind(this)
        );
    }

    getName(callback) {
        const methodName = this.getName.name;

        this._logMethodCall(methodName);

        this.airstageClient.getName(
            this.deviceId,
            (function(error, name) {
                if (error) {
                    this._logMethodCallResult(methodName, error);

                    return callback(error, null);
                }

                const value = name + ' Auto Fan Speed Switch';

                this._logMethodCallResult(methodName, null, value);

                callback(null, value);
            }).bind(this)
        );
    }

    _setFanSpeed(methodName, fanSpeed, powerState, callback) {
        this.airstageClient.getFanSpeed(
            this.deviceId,
            (function(error, currentFanSpeed) {
                if (error) {
                    this._logMethodCallResult(methodName, error);

                    return callback(error);
                }

                const isAuto = (fanSpeed === airstage.constants.FAN_SPEED_AUTO);

                // The switch is on when the unit is on and the fan speed is
                // Auto: nothing to write when it's already in the requested
                // state (turning the switch off while the fan has a manual
                // speed would otherwise change it to the last known speed or
                // Low)
                if (
                    powerState === airstage.constants.TOGGLE_ON &&
                    (currentFanSpeed === airstage.constants.FAN_SPEED_AUTO) === isAuto
                ) {
                    return this._completeWithoutChange(methodName, callback);
                }

                if (currentFanSpeed !== airstage.constants.FAN_SPEED_AUTO) {
                    this.lastKnownFanSpeed = currentFanSpeed;
                }

                // "fanAuto" beats a manual fan speed written at the same time
                // (e.g. by the Fan accessory in the same HomeKit scene)
                const changes = (isAuto ? { 'fanAuto': true } : { 'fanSpeed': fanSpeed });

                // Turning this on while the unit is off powers the unit on
                // (in the same write)
                if (powerState === airstage.constants.TOGGLE_OFF) {
                    changes.power = airstage.constants.TOGGLE_ON;
                }

                this._write(methodName, changes, callback);
            }).bind(this)
        );
    }

    _refreshRelatedAccessoryCharacteristics() {
        const accessoryManager = this.platform.accessoryManager;

        accessoryManager.refreshHeaterCoolerAccessoryCharacteristics(this.deviceId);
        accessoryManager.refreshThermostatAccessoryCharacteristics(this.deviceId);
        accessoryManager.refreshTemperatureAccessoryCharacteristics(this.deviceId);
        accessoryManager.refreshFanAccessoryCharacteristics(this.deviceId);
        accessoryManager.refreshVerticalAirflowDirectionAccessoryCharacteristics(this.deviceId);
        accessoryManager.refreshDryModeSwitchAccessoryCharacteristics(this.deviceId);
        accessoryManager.refreshEconomySwitchAccessoryCharacteristics(this.deviceId);
        accessoryManager.refreshEnergySavingFanSwitchAccessoryCharacteristics(this.deviceId);
        accessoryManager.refreshMinimumHeatModeSwitchAccessoryCharacteristics(this.deviceId);
        accessoryManager.refreshPowerfulSwitchAccessoryCharacteristics(this.deviceId);
    }
}

module.exports = FanModeSwitchAccessory;
