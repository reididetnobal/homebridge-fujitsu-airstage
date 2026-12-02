'use strict';

const Accessory = require('./accessory');
const airstage = require('./../airstage');
const operationModeMapping = require('./../mappings/operation-mode');
const temperature = require('./../mappings/temperature');

class TemperatureAccessory extends Accessory {

    constructor(platform, accessory) {
        super(platform, accessory);

        this.service = (
            this.accessory.getService(this.Service.Thermostat) ||
            this.accessory.addService(this.Service.Thermostat)
        );

        this.dynamicServiceCharacteristics.push(this.Characteristic.CurrentHeatingCoolingState);
        this.service.getCharacteristic(this.Characteristic.CurrentHeatingCoolingState)
            .on('get', this.getCurrentHeatingCoolingState.bind(this));

        this.dynamicServiceCharacteristics.push(this.Characteristic.TargetHeatingCoolingState);
        this.service.getCharacteristic(this.Characteristic.TargetHeatingCoolingState)
            .on('get', this.getTargetHeatingCoolingState.bind(this))
            .on('set', this.setTargetHeatingCoolingState.bind(this))

        this.dynamicServiceCharacteristics.push(this.Characteristic.CurrentTemperature);
        this.service.getCharacteristic(this.Characteristic.CurrentTemperature)
            .on('get', this.getCurrentTemperature.bind(this));

        this.dynamicServiceCharacteristics.push(this.Characteristic.TargetTemperature);
        this.service.getCharacteristic(this.Characteristic.TargetTemperature)
            // The setpoints the unit accepts: 10 (minimum heat), then 16 to
            // 30 in half degrees (HomeKit's default is 10 to 38 in 0.1)
            .setProps({
                'minValue': 10,
                'maxValue': 30,
                'minStep': 0.5
            })
            .on('get', this.getTargetTemperature.bind(this))
            .on('set', this.setTargetTemperature.bind(this));

        this.service.getCharacteristic(this.Characteristic.TemperatureDisplayUnits)
            .on('get', this.getTemperatureDisplayUnits.bind(this))
            .on('set', this.setTemperatureDisplayUnits.bind(this))

        this.service.getCharacteristic(this.Characteristic.Name)
            .on('get', this.getName.bind(this));
    }

    getCurrentHeatingCoolingState(callback) {
        const methodName = this.getCurrentHeatingCoolingState.name;

        this._logMethodCall(methodName);

        this.airstageClient.getPowerState(
            this.deviceId,
            (function(error, powerState) {
                if (error) {
                    this._logMethodCallResult(methodName, error);

                    return callback(error, null);
                }

                if (powerState === airstage.constants.TOGGLE_OFF) {
                    this._logMethodCallResult(
                        methodName,
                        null,
                        this.Characteristic.CurrentHeatingCoolingState.OFF
                    );

                    return callback(
                        null,
                        this.Characteristic.CurrentHeatingCoolingState.OFF
                    );
                }

                this.airstageClient.getOperationMode(
                    this.deviceId,
                    (function(error, operationMode) {
                        let currentHeatingCoolingState = null;

                        if (error) {
                            this._logMethodCallResult(methodName, error);

                            return callback(error, null);
                        }

                        if (operationMode === airstage.constants.OPERATION_MODE_AUTO) {
                            return this.airstageClient.getTemperatureDelta(
                                this.deviceId,
                                airstage.constants.TEMPERATURE_SCALE_CELSIUS,
                                (function(error, temperatureDelta) {
                                    if (error) {
                                        this._logMethodCallResult(methodName, error);

                                        return callback(error, null);
                                    }

                                    currentHeatingCoolingState = operationModeMapping.temperature.currentState(
                                        operationMode,
                                        temperatureDelta
                                    );

                                    this._logMethodCallResult(methodName, null, currentHeatingCoolingState);

                                    callback(null, currentHeatingCoolingState);
                                }).bind(this)
                            );
                        }

                        currentHeatingCoolingState = operationModeMapping.temperature.currentState(operationMode);

                        this._logMethodCallResult(methodName, null, currentHeatingCoolingState);

                        callback(null, currentHeatingCoolingState);
                    }).bind(this)
                );
            }).bind(this)
        );
    }

    getTargetHeatingCoolingState(callback) {
        const methodName = this.getTargetHeatingCoolingState.name;

        this._logMethodCall(methodName);

        this.airstageClient.getPowerState(
            this.deviceId,
            (function(error, powerState) {
                if (error) {
                    this._logMethodCallResult(methodName, error);

                    return callback(error, null);
                }

                if (powerState === airstage.constants.TOGGLE_OFF) {
                    this._logMethodCallResult(
                        methodName,
                        null,
                        this.Characteristic.TargetHeatingCoolingState.OFF
                    );

                    return callback(
                        null,
                        this.Characteristic.TargetHeatingCoolingState.OFF
                    );
                }

                this.airstageClient.getOperationMode(
                    this.deviceId,
                    (function(error, operationMode) {
                        let targetHeatingCoolingState = null;

                        if (error) {
                            this._logMethodCallResult(methodName, error, null);

                            return callback(error, null);
                        }

                        targetHeatingCoolingState = operationModeMapping.temperature.toHomeKit(operationMode);

                        this._logMethodCallResult(methodName, null, targetHeatingCoolingState);

                        callback(null, targetHeatingCoolingState);
                    }).bind(this)
                );
            }).bind(this)
        );
    }

    setTargetHeatingCoolingState(value, callback) {
        const methodName = this.setTargetHeatingCoolingState.name;

        this._logMethodCall(methodName, value);

        // Setting the target heating cooling state itself is a no-op - we
        // only set the target temperature in this accessory. However, we can
        // allow for toggling the power on and off based on the value given.
        this.airstageClient.getPowerState(
            this.deviceId,
            (function(error, powerState) {
                if (error) {
                    this._logMethodCallResult(methodName, error);

                    return callback(error);
                }

                if (value === this.Characteristic.TargetHeatingCoolingState.OFF) {
                    if (powerState === airstage.constants.TOGGLE_ON) {
                        this._write(
                            methodName,
                            { 'power': airstage.constants.TOGGLE_OFF },
                            callback
                        );
                    } else if (powerState === airstage.constants.TOGGLE_OFF) {
                        this._logMethodCallResult(methodName, null, null);

                        this._refreshDynamicServiceCharacteristics();
                        this._refreshRelatedAccessoryCharacteristics();

                        callback(null);
                    }
                } else {
                    if (powerState === airstage.constants.TOGGLE_OFF) {
                        this._write(
                            methodName,
                            { 'power': airstage.constants.TOGGLE_ON },
                            callback
                        );
                    } else if (powerState === airstage.constants.TOGGLE_ON) {
                        this._logMethodCallResult(methodName, null, null);

                        this._refreshDynamicServiceCharacteristics();
                        this._refreshRelatedAccessoryCharacteristics();

                        callback(null);
                    }
                }
            }).bind(this)
        );
    }

    getCurrentTemperature(callback) {
        const methodName = this.getCurrentTemperature.name;

        this._logMethodCall(methodName);

        this.airstageClient.getIndoorTemperature(
            this.deviceId,
            airstage.constants.TEMPERATURE_SCALE_CELSIUS,
            (function (error, indoorTemperature) {
                if (error) {
                    this._logMethodCallResult(methodName, error);

                    return callback(error, null);
                }

                this._logMethodCallResult(methodName, null, indoorTemperature);

                callback(null, indoorTemperature);
            }).bind(this)
        );
    }

    getTargetTemperature(callback) {
        const methodName = this.getTargetTemperature.name;

        this._logMethodCall(methodName);

        this.airstageClient.getTargetTemperature(
            this.deviceId,
            airstage.constants.TEMPERATURE_SCALE_CELSIUS,
            (function (error, targetTemperature) {
                if (error) {
                    this._logMethodCallResult(methodName, error);

                    return callback(error, null);
                }

                this._logMethodCallResult(methodName, null, targetTemperature);

                callback(null, targetTemperature);
            }).bind(this)
        );
    }

    setTargetTemperature(value, callback) {
        const methodName = this.setTargetTemperature.name;

        this._logMethodCall(methodName, value);

        this._write(methodName, { 'targetTemperature': value }, callback);
    }

    getTemperatureDisplayUnits(callback) {
        const methodName = this.getTemperatureDisplayUnits.name;

        this._logMethodCall(methodName);

        this.airstageClient.getTemperatureScale(
            (function (error, temperatureScale) {
                let temperatureDisplayUnits = null;

                if (error) {
                    this._logMethodCallResult(methodName, error);

                    return callback(error, null);
                }

                temperatureDisplayUnits = temperature.displayUnits.toHomeKit(temperatureScale);

                this._logMethodCallResult(methodName, null, temperatureDisplayUnits);

                callback(null, temperatureDisplayUnits);
            }).bind(this)
        );
    }

    setTemperatureDisplayUnits(value, callback) {
        const methodName = this.setTemperatureDisplayUnits.name;

        this._logMethodCall(methodName, value);

        // This is a no-op - we only set target temperature in this accessory
        this._logMethodCallResult(methodName, null, null);

        callback(null);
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

                const value = name + ' Temperature';

                this._logMethodCallResult(methodName, null, value);

                callback(null, value);
            }).bind(this)
        );
    }

    _refreshRelatedAccessoryCharacteristics() {
        const accessoryManager = this.platform.accessoryManager;

        accessoryManager.refreshHeaterCoolerAccessoryCharacteristics(this.deviceId);
        accessoryManager.refreshThermostatAccessoryCharacteristics(this.deviceId);
        accessoryManager.refreshFanAccessoryCharacteristics(this.deviceId);
        accessoryManager.refreshVerticalAirflowDirectionAccessoryCharacteristics(this.deviceId);
        accessoryManager.refreshAutoFanSpeedSwitchAccessoryCharacteristics(this.deviceId);
        accessoryManager.refreshDryModeSwitchAccessoryCharacteristics(this.deviceId);
        accessoryManager.refreshEconomySwitchAccessoryCharacteristics(this.deviceId);
        accessoryManager.refreshEnergySavingFanSwitchAccessoryCharacteristics(this.deviceId);
        accessoryManager.refreshFanModeSwitchAccessoryCharacteristics(this.deviceId);
        accessoryManager.refreshMinimumHeatModeSwitchAccessoryCharacteristics(this.deviceId);
        accessoryManager.refreshPowerfulSwitchAccessoryCharacteristics(this.deviceId);
    }
}

module.exports = TemperatureAccessory;
