'use strict';

const Accessory = require('./accessory');
const airstage = require('./../airstage');

class HeaterCoolerAccessory extends Accessory {

    constructor(platform, accessory) {
        super(platform, accessory);

        this.service = (
            this.accessory.getService(this.Service.HeaterCooler) ||
            this.accessory.addService(this.Service.HeaterCooler)
        );

        this.dynamicServiceCharacteristics.push(this.Characteristic.Active);
        this.service.getCharacteristic(this.Characteristic.Active)
            .on('get', this.getActive.bind(this))
            .on('set', this.setActive.bind(this));

        this.dynamicServiceCharacteristics.push(this.Characteristic.CurrentHeaterCoolerState);
        this.service.getCharacteristic(this.Characteristic.CurrentHeaterCoolerState)
            .on('get', this.getCurrentHeaterCoolerState.bind(this));

        this.dynamicServiceCharacteristics.push(this.Characteristic.TargetHeaterCoolerState);
        this.service.getCharacteristic(this.Characteristic.TargetHeaterCoolerState)
            .on('get', this.getTargetHeaterCoolerState.bind(this))
            .on('set', this.setTargetHeaterCoolerState.bind(this));

        this.dynamicServiceCharacteristics.push(this.Characteristic.CurrentTemperature);
        this.service.getCharacteristic(this.Characteristic.CurrentTemperature)
            .on('get', this.getCurrentTemperature.bind(this));

        this.dynamicServiceCharacteristics.push(this.Characteristic.CoolingThresholdTemperature);
        this.service.getCharacteristic(this.Characteristic.CoolingThresholdTemperature)
            // Half degrees, like the setpoint. In auto mode the thresholds are
            // the setpoint (10 to 30) +/- 0.5, otherwise the setpoint itself
            .setProps({
                'minValue': 10,
                'maxValue': 30.5,
                'minStep': 0.5
            })
            .on('get', this.getCoolingThresholdTemperature.bind(this))
            .on('set', this.setCoolingThresholdTemperature.bind(this));

        this.dynamicServiceCharacteristics.push(this.Characteristic.HeatingThresholdTemperature);
        this.service.getCharacteristic(this.Characteristic.HeatingThresholdTemperature)
            // HomeKit's default maximum (25) is below the setpoints the unit
            // accepts
            .setProps({
                'minValue': 9.5,
                'maxValue': 30,
                'minStep': 0.5
            })
            .on('get', this.getHeatingThresholdTemperature.bind(this))
            .on('set', this.setHeatingThresholdTemperature.bind(this));

        this.service.getCharacteristic(this.Characteristic.TemperatureDisplayUnits)
            .on('get', this.getTemperatureDisplayUnits.bind(this))
            .on('set', this.setTemperatureDisplayUnits.bind(this));

        this.service.getCharacteristic(this.Characteristic.Name)
            .on('get', this.getName.bind(this));

        this.dynamicServiceCharacteristics.push(this.Characteristic.RotationSpeed);
        this.service.getCharacteristic(this.Characteristic.RotationSpeed)
            // One step per fan speed: 0 = Auto, 25 = Quiet, 50 = Low,
            // 75 = Medium, 100 = High
            .setProps({
                'minValue': 0,
                'maxValue': 100,
                'minStep': 25
            })
            .on('get', this.getRotationSpeed.bind(this))
            .on('set', this.setRotationSpeed.bind(this));

        this.dynamicServiceCharacteristics.push(this.Characteristic.SwingMode);
        this.service.getCharacteristic(this.Characteristic.SwingMode)
            .on('get', this.getSwingMode.bind(this))
            .on('set', this.setSwingMode.bind(this));

        this._pendingThresholdTemperatures = null;

        this._setFanSpeedHandle = null;
    }

    getActive(callback) {
        const methodName = this.getActive.name;

        this._logMethodCall(methodName);

        this.airstageClient.getPowerState(
            this.deviceId,
            (function(error, powerState) {
                let value = null;

                if (error) {
                    this._logMethodCallResult(methodName, error);

                    return callback(error, null);
                }

                if (powerState === airstage.constants.TOGGLE_ON) {
                    value = this.Characteristic.Active.ACTIVE;
                } else if (powerState === airstage.constants.TOGGLE_OFF) {
                    value = this.Characteristic.Active.INACTIVE;
                }

                this._logMethodCallResult(methodName, null, value);

                callback(null, value);
            }).bind(this)
        );
    }

    setActive(value, callback) {
        const methodName = this.setActive.name;

        this._logMethodCall(methodName, value);

        let powerState = null;

        if (value === this.Characteristic.Active.ACTIVE) {
            powerState = airstage.constants.TOGGLE_ON;
        } else if (value === this.Characteristic.Active.INACTIVE) {
            powerState = airstage.constants.TOGGLE_OFF;
        }

        this._writeIfChanged(
            methodName,
            this.airstageClient.getPowerState.bind(
                this.airstageClient,
                this.deviceId
            ),
            powerState,
            callback,
            this._setPowerState.bind(this, methodName, powerState, callback)
        );
    }

    getCurrentHeaterCoolerState(callback) {
        const methodName = this.getCurrentHeaterCoolerState.name;

        this._logMethodCall(methodName);

        this.airstageClient.getPowerState(
            this.deviceId,
            (function(error, powerState) {
                if (error) {
                    this._logMethodCallResult(methodName, error);

                    return callback(error, null);
                }

                if (powerState === airstage.constants.TOGGLE_OFF) {
                    return callback(
                        null,
                        this.Characteristic.CurrentHeaterCoolerState.INACTIVE
                    );
                }

                this.airstageClient.getOperationMode(
                    this.deviceId,
                    (function(error, operationMode) {
                        let currentHeaterCoolerState = null;

                        if (error) {
                            this._logMethodCallResult(methodName, error);

                            return callback(error, null);
                        }

                        this.airstageClient.getTemperatureDelta(
                            this.deviceId,
                            airstage.constants.TEMPERATURE_SCALE_CELSIUS,
                            (function(error, temperatureDelta) {
                                if (error) {
                                    this._logMethodCallResult(methodName, error);

                                    return callback(error, null);
                                }

                                if (this._isOperationModeAuto(operationMode)) {
                                    if (temperatureDelta > 0) {
                                        currentHeaterCoolerState = this.Characteristic.CurrentHeaterCoolerState.COOLING;
                                    } else if (temperatureDelta < 0) {
                                        currentHeaterCoolerState = this.Characteristic.CurrentHeaterCoolerState.HEATING;
                                    } else {
                                        currentHeaterCoolerState = this.Characteristic.CurrentHeaterCoolerState.IDLE;
                                    }
                                } else if (this._isOperationModeCooling(operationMode)) {
                                    if (temperatureDelta > 0) {
                                        currentHeaterCoolerState = this.Characteristic.CurrentHeaterCoolerState.COOLING;
                                    } else {
                                        currentHeaterCoolerState = this.Characteristic.CurrentHeaterCoolerState.IDLE;
                                    }
                                } else if (this._isOperationModeHeating(operationMode)) {
                                    if (temperatureDelta < 0) {
                                        currentHeaterCoolerState = this.Characteristic.CurrentHeaterCoolerState.HEATING;
                                    } else {
                                        currentHeaterCoolerState = this.Characteristic.CurrentHeaterCoolerState.IDLE;
                                    }
                                } else {
                                    currentHeaterCoolerState = this.Characteristic.CurrentHeaterCoolerState.INACTIVE;
                                }

                                this._logMethodCallResult(methodName, null, currentHeaterCoolerState);

                                callback(null, currentHeaterCoolerState);
                            }).bind(this)
                        );
                    }).bind(this)
                );
            }).bind(this)
        );
    }

    getTargetHeaterCoolerState(callback) {
        const methodName = this.getTargetHeaterCoolerState.name;

        this._logMethodCall(methodName);

        this.airstageClient.getOperationMode(
            this.deviceId,
            (function(error, operationMode) {
                let targetHeaterCoolerState = null;

                if (error) {
                    this._logMethodCallResult(methodName, error);

                    return callback(error, null);
                }

                if (this._isOperationModeAuto(operationMode)) {
                    targetHeaterCoolerState = this.Characteristic.TargetHeaterCoolerState.AUTO;
                } else if (this._isOperationModeCooling(operationMode)) {
                    targetHeaterCoolerState = this.Characteristic.TargetHeaterCoolerState.COOL;
                } else if (this._isOperationModeHeating(operationMode)) {
                    targetHeaterCoolerState = this.Characteristic.TargetHeaterCoolerState.HEAT;
                }

                this._logMethodCallResult(methodName, null, targetHeaterCoolerState);

                callback(null, targetHeaterCoolerState);
            }).bind(this)
        );
    }

    setTargetHeaterCoolerState(value, callback) {
        const methodName = this.setTargetHeaterCoolerState.name;

        this._logMethodCall(methodName, value);

        let operationMode = null;

        if (value === this.Characteristic.TargetHeaterCoolerState.AUTO) {
            operationMode = airstage.constants.OPERATION_MODE_AUTO;
        } else if (value === this.Characteristic.TargetHeaterCoolerState.COOL) {
            operationMode = airstage.constants.OPERATION_MODE_COOL;
        } else if (value === this.Characteristic.TargetHeaterCoolerState.HEAT) {
            operationMode = airstage.constants.OPERATION_MODE_HEAT;
        }

        // When the unit already has this mode there's nothing to write, and
        // the unit isn't powered on either: this accessory reports the mode
        // while the unit is off, so a HomeKit scene that turns the unit off
        // (Active = INACTIVE) also replays the mode, and must not turn it
        // back on. Power is controlled by Active.
        this._writeIfChanged(
            methodName,
            this.getTargetHeaterCoolerState.bind(this),
            value,
            callback,
            (function() {
                this.airstageClient.getPowerState(
                    this.deviceId,
                    (function(error, powerState) {
                        if (error) {
                            this._logMethodCallResult(methodName, error);

                            return callback(error);
                        }

                        if (powerState === airstage.constants.TOGGLE_OFF) {
                            this.airstageClient.setPowerState(
                                this.deviceId,
                                airstage.constants.TOGGLE_ON,
                                (function(error) {
                                    if (error) {
                                        this._logMethodCallResult(methodName, error);

                                        return callback(error);
                                    }

                                    this._setOperationMode(
                                        methodName,
                                        operationMode,
                                        callback
                                    );
                                }).bind(this)
                            );
                        } else if (powerState === airstage.constants.TOGGLE_ON) {
                            this._setOperationMode(
                                methodName,
                                operationMode,
                                callback
                            );
                        }
                    }).bind(this)
                );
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

    getCoolingThresholdTemperature(callback) {
        const methodName = this.getCoolingThresholdTemperature.name;

        this._logMethodCall(methodName);

        this._getThresholdTemperatures(
            (function(error, thresholdTemperatures) {
                if (error) {
                    this._logMethodCallResult(methodName, error);

                    return callback(error, null);
                }

                this._logMethodCallResult(methodName, null, thresholdTemperatures.cooling);

                callback(null, thresholdTemperatures.cooling);
            }).bind(this)
        );
    }

    setCoolingThresholdTemperature(value, callback) {
        const methodName = this.setCoolingThresholdTemperature.name;

        this._logMethodCall(methodName, value);

        this._queueThresholdTemperature('cooling', value, methodName, callback);
    }

    getHeatingThresholdTemperature(callback) {
        const methodName = this.getHeatingThresholdTemperature.name;

        this._logMethodCall(methodName);

        this._getThresholdTemperatures(
            (function(error, thresholdTemperatures) {
                if (error) {
                    this._logMethodCallResult(methodName, error);

                    return callback(error, null);
                }

                this._logMethodCallResult(methodName, null, thresholdTemperatures.heating);

                callback(null, thresholdTemperatures.heating);
            }).bind(this)
        );
    }

    setHeatingThresholdTemperature(value, callback) {
        const methodName = this.setHeatingThresholdTemperature.name;

        this._logMethodCall(methodName, value);

        this._queueThresholdTemperature('heating', value, methodName, callback);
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

                if (temperatureScale === airstage.constants.TEMPERATURE_SCALE_CELSIUS) {
                    temperatureDisplayUnits = this.Characteristic.TemperatureDisplayUnits.CELSIUS;
                } else if (temperatureScale === airstage.constants.TEMPERATURE_SCALE_FAHRENHEIT) {
                    temperatureDisplayUnits = this.Characteristic.TemperatureDisplayUnits.FAHRENHEIT;
                }

                this._logMethodCallResult(methodName, null, temperatureDisplayUnits);

                callback(null, temperatureDisplayUnits);
            }).bind(this)
        );
    }

    setTemperatureDisplayUnits(value, callback) {
        const methodName = this.setTemperatureDisplayUnits.name;

        this._logMethodCall(methodName, value);

        let temperatureScale = null;

        if (value === this.Characteristic.TemperatureDisplayUnits.FAHRENHEIT) {
            temperatureScale = airstage.constants.TEMPERATURE_SCALE_FAHRENHEIT;
        } else if (value === this.Characteristic.TemperatureDisplayUnits.CELSIUS) {
            temperatureScale = airstage.constants.TEMPERATURE_SCALE_CELSIUS;
        }

        this.airstageClient.setTemperatureScale(
            temperatureScale,
            (function(error) {
                if (error) {
                    this._logMethodCallResult(methodName, error);

                    return callback(error);
                }

                this._logMethodCallResult(methodName, null, null);

                this._refreshRelatedAccessoryCharacteristics();

                callback(null);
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

                const value = name + ' Heater Cooler';

                this._logMethodCallResult(methodName, null, value);

                callback(null, value);
            }).bind(this)
        );
    }

    getRotationSpeed(callback) {
        const methodName = this.getRotationSpeed.name;

        this._logMethodCall(methodName);

        this.airstageClient.getFanSpeed(
            this.deviceId,
            (function(error, fanSpeed) {
                let value = null;

                if (error) {
                    this._logMethodCallResult(methodName, error);

                    return callback(error, null);
                }

                if (fanSpeed === airstage.constants.FAN_SPEED_AUTO) {
                    value = 0;
                } else if (fanSpeed === airstage.constants.FAN_SPEED_QUIET) {
                    value = 25;
                } else if (fanSpeed === airstage.constants.FAN_SPEED_LOW) {
                    value = 50;
                } else if (fanSpeed === airstage.constants.FAN_SPEED_MEDIUM) {
                    value = 75;
                } else if (fanSpeed === airstage.constants.FAN_SPEED_HIGH) {
                    value = 100;
                }

                this._logMethodCallResult(methodName, null, value);

                callback(null, value);
            }).bind(this)
        );
    }

    setRotationSpeed(value, callback, withSetTimeout = true) {
        const methodName = this.setRotationSpeed.name;

        this._logMethodCall(methodName, value);

        let fanSpeed = null;

        // 0 is what getRotationSpeed reports for Auto, so it must map back to
        // Auto (otherwise a scene captured in Auto would switch to Quiet)
        if (value === 0) {
            fanSpeed = airstage.constants.FAN_SPEED_AUTO;
        } else if (value <= 25) {
            fanSpeed = airstage.constants.FAN_SPEED_QUIET;
        } else if (value <= 50) {
            fanSpeed = airstage.constants.FAN_SPEED_LOW;
        } else if (value <= 75) {
            fanSpeed = airstage.constants.FAN_SPEED_MEDIUM;
        } else if (value <= 100) {
            fanSpeed = airstage.constants.FAN_SPEED_HIGH;
        }

        if (withSetTimeout) {
            if (this._setFanSpeedHandle !== null) {
                clearTimeout(this._setFanSpeedHandle);
                this._setFanSpeedHandle = null;
            }

            this._setFanSpeedHandle = setTimeout(
                (function() {
                    this._setFanSpeedHandle = null;

                    this._setFanSpeed(methodName, fanSpeed);
                }).bind(this),
                500
            );

            callback(null);
        } else {
            this._setFanSpeed(methodName, fanSpeed, callback);
        }
    }

    getSwingMode(callback) {
        const methodName = this.getSwingMode.name;

        this._logMethodCall(methodName);

        this.airstageClient.getAirflowVerticalSwingState(
            this.deviceId,
            (function(error, swingState) {
                let value = null;

                if (error) {
                    this._logMethodCallResult(methodName, error);

                    return callback(error, null);
                }

                if (swingState === airstage.constants.TOGGLE_ON) {
                    value = this.Characteristic.SwingMode.SWING_ENABLED;
                } else if (swingState === airstage.constants.TOGGLE_OFF) {
                    value = this.Characteristic.SwingMode.SWING_DISABLED;
                }

                this._logMethodCallResult(methodName, null, value);

                callback(null, value);
            }).bind(this)
        );
    }

    setSwingMode(value, callback) {
        const methodName = this.setSwingMode.name;

        this._logMethodCall(methodName, value);

        let swingState = null;

        if (value === this.Characteristic.SwingMode.SWING_ENABLED) {
            swingState = airstage.constants.TOGGLE_ON;
        } else if (value === this.Characteristic.SwingMode.SWING_DISABLED) {
            swingState = airstage.constants.TOGGLE_OFF;
        }

        this._writeIfChanged(
            methodName,
            this.airstageClient.getAirflowVerticalSwingState.bind(
                this.airstageClient,
                this.deviceId
            ),
            swingState,
            callback,
            (function() {
                this.airstageClient.setAirflowVerticalSwingState(
                    this.deviceId,
                    swingState,
                    (function(error) {
                        if (error) {
                            this._logMethodCallResult(methodName, error);

                            return callback(error);
                        }

                        this._logMethodCallResult(methodName, null, null);

                        this._refreshRelatedAccessoryCharacteristics();

                        callback(null);
                    }).bind(this)
                );
            }).bind(this)
        );
    }

    // The unit only has a single setpoint, so the threshold temperatures
    // HomeKit shows are always derived from it:
    // - In auto mode they form a 1 degree range centered on the setpoint
    // - In every other mode they are both equal to the setpoint
    _getThresholdTemperatures(callback) {
        this.airstageClient.getOperationMode(
            this.deviceId,
            (function(error, operationMode) {
                if (error) {
                    return callback(error, null);
                }

                this.airstageClient.getTargetTemperature(
                    this.deviceId,
                    airstage.constants.TEMPERATURE_SCALE_CELSIUS,
                    (function(error, targetTemperature) {
                        if (error) {
                            return callback(error, null);
                        }

                        callback(null, {
                            'operationMode': operationMode,
                            'targetTemperature': targetTemperature,
                            ...this._thresholdTemperaturesForTargetTemperature(
                                operationMode,
                                targetTemperature
                            )
                        });
                    }).bind(this)
                );
            }).bind(this)
        );
    }

    _thresholdTemperaturesForTargetTemperature(operationMode, targetTemperature) {
        if (this._isOperationModeAuto(operationMode)) {
            return {
                'cooling': (targetTemperature + 0.5),
                'heating': (targetTemperature - 0.5)
            };
        }

        return {
            'cooling': targetTemperature,
            'heating': targetTemperature
        };
    }

    // HomeKit may write both thresholds in a single request (e.g. when
    // dragging a range), so writes made in the same tick are combined into a
    // single setpoint change
    _queueThresholdTemperature(name, value, methodName, callback) {
        if (this._pendingThresholdTemperatures === null) {
            this._pendingThresholdTemperatures = {
                'cooling': null,
                'heating': null,
                'callers': []
            };

            setImmediate(this._flushThresholdTemperatures.bind(this));
        }

        this._pendingThresholdTemperatures[name] = value;
        this._pendingThresholdTemperatures.callers.push({
            'methodName': methodName,
            'callback': callback
        });
    }

    _flushThresholdTemperatures() {
        const pending = this._pendingThresholdTemperatures;

        this._pendingThresholdTemperatures = null;

        const finish = (function(error) {
            pending.callers.forEach(function(caller) {
                this._logMethodCallResult(caller.methodName, error, null);

                caller.callback(error);
            }, this);
        }).bind(this);

        this._getThresholdTemperatures(
            (function(error, current) {
                let targetTemperature = null;

                if (error) {
                    return finish(error);
                }

                if (this._isOperationModeAuto(current.operationMode)) {
                    targetTemperature = this._targetTemperatureForAutoThresholds(
                        pending,
                        current
                    );
                } else if (this._isOperationModeCooling(current.operationMode)) {
                    targetTemperature = pending.cooling;
                } else if (this._isOperationModeHeating(current.operationMode)) {
                    targetTemperature = pending.heating;
                }

                // Nothing to do when only the threshold that isn't used by
                // the current operation mode was written, or when the unit
                // already has this setpoint
                if (
                    targetTemperature === null ||
                    targetTemperature === current.targetTemperature
                ) {
                    this._refreshDynamicServiceCharacteristics();

                    return finish(null);
                }

                this.airstageClient.setTargetTemperature(
                    this.deviceId,
                    targetTemperature,
                    airstage.constants.TEMPERATURE_SCALE_CELSIUS,
                    (function(error) {
                        if (error) {
                            return finish(error);
                        }

                        this._refreshDynamicServiceCharacteristics();
                        this._refreshRelatedAccessoryCharacteristics();

                        finish(null);
                    }).bind(this)
                );
            }).bind(this)
        );
    }

    _setPowerState(methodName, powerState, callback) {
        this.airstageClient.setPowerState(
            this.deviceId,
            powerState,
            (function(error) {
                if (error) {
                    this._logMethodCallResult(methodName, error);

                    return callback(error);
                }

                this._refreshDynamicServiceCharacteristics();
                this._refreshRelatedAccessoryCharacteristics();

                callback(null);
            }).bind(this)
        );
    }

    // Without a callback (delayed write from setRotationSpeed), the result
    // is only logged
    _setFanSpeed(methodName, fanSpeed, callback = null) {
        if (callback === null) {
            callback = function() {};
        }

        // Checked when the write actually happens, so that a delayed write
        // compares against the speed the unit has at that point
        this._writeIfChanged(
            methodName,
            this.airstageClient.getFanSpeed.bind(
                this.airstageClient,
                this.deviceId
            ),
            fanSpeed,
            callback,
            (function() {
                this.airstageClient.setFanSpeed(
                    this.deviceId,
                    fanSpeed,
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
            }).bind(this)
        );
    }

    _setOperationMode(methodName, operationMode, callback) {
        this.airstageClient.setOperationMode(
            this.deviceId,
            operationMode,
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

    // In auto mode the thresholds are the setpoint +/- 0.5. The setpoint
    // follows the threshold that was moved, so that it stays where it was
    // dragged; only when both moved (the whole range was dragged) is it
    // their midpoint. Rounded to the nearest half degree: HomeKit can send
    // any step while a threshold is dragged.
    _targetTemperatureForAutoThresholds(pending, current) {
        const coolingMoved = (pending.cooling !== null && pending.cooling !== current.cooling);
        const heatingMoved = (pending.heating !== null && pending.heating !== current.heating);

        if (coolingMoved && heatingMoved) {
            return this._roundToHalfDegree((pending.cooling + pending.heating) / 2);
        } else if (coolingMoved) {
            return this._roundToHalfDegree(pending.cooling - 0.5);
        } else if (heatingMoved) {
            return this._roundToHalfDegree(pending.heating + 0.5);
        }

        return current.targetTemperature;
    }

    _roundToHalfDegree(temperature) {
        // Strip floating point noise (e.g. 21.1 + 22.9 = 43.99999...)
        const doubled = (Math.round(temperature * 2 * 1000) / 1000);

        return (Math.round(doubled) / 2);
    }

    _isOperationModeAuto(operationMode) {
        return operationMode === airstage.constants.OPERATION_MODE_AUTO;
    }

    _isOperationModeCooling(operationMode) {
        return (
            operationMode === airstage.constants.OPERATION_MODE_COOL ||
            operationMode === airstage.constants.OPERATION_MODE_DRY
        );
    }

    _isOperationModeHeating(operationMode) {
        return operationMode === airstage.constants.OPERATION_MODE_HEAT;
    }

    _refreshRelatedAccessoryCharacteristics() {
        const accessoryManager = this.platform.accessoryManager;

        accessoryManager.refreshThermostatAccessoryCharacteristics(this.deviceId);
        accessoryManager.refreshTemperatureAccessoryCharacteristics(this.deviceId);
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

module.exports = HeaterCoolerAccessory;
