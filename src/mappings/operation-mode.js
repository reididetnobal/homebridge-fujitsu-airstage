'use strict';

// Operation mode <-> HomeKit heating/cooling states. The power state is
// handled by the accessories (a unit that is off is OFF / INACTIVE whatever
// its mode); these only map the mode of a unit that is on.

const constants = require('../airstage/constants');
const homekit = require('./homekit');

function isAuto(operationMode) {
    return operationMode === constants.OPERATION_MODE_AUTO;
}

// Dry mode cools
function isCooling(operationMode) {
    return (
        operationMode === constants.OPERATION_MODE_COOL ||
        operationMode === constants.OPERATION_MODE_DRY
    );
}

function isHeating(operationMode) {
    return operationMode === constants.OPERATION_MODE_HEAT;
}

// Thermostat: TargetHeatingCoolingState. Dry is shown as COOL and Fan as OFF
// (HomeKit has no such modes), so those two don't map back.
const thermostat = {
    toHomeKit(operationMode) {
        if (isAuto(operationMode)) {
            return homekit.TargetHeatingCoolingState.AUTO;
        } else if (isCooling(operationMode)) {
            return homekit.TargetHeatingCoolingState.COOL;
        } else if (isHeating(operationMode)) {
            return homekit.TargetHeatingCoolingState.HEAT;
        } else if (operationMode === constants.OPERATION_MODE_FAN) {
            return homekit.TargetHeatingCoolingState.OFF;
        }

        return null;
    },

    // Null for OFF, which is a power state rather than a mode
    fromHomeKit(targetHeatingCoolingState) {
        if (targetHeatingCoolingState === homekit.TargetHeatingCoolingState.AUTO) {
            return constants.OPERATION_MODE_AUTO;
        } else if (targetHeatingCoolingState === homekit.TargetHeatingCoolingState.COOL) {
            return constants.OPERATION_MODE_COOL;
        } else if (targetHeatingCoolingState === homekit.TargetHeatingCoolingState.HEAT) {
            return constants.OPERATION_MODE_HEAT;
        }

        return null;
    },

    // CurrentHeatingCoolingState. In Auto, whether the unit heats or cools is
    // derived from temperatureDelta (indoor - target temperature), which is
    // only needed in Auto.
    currentState(operationMode, temperatureDelta = null) {
        if (isAuto(operationMode)) {
            if (temperatureDelta > 0) {
                return homekit.CurrentHeatingCoolingState.COOL;
            } else if (temperatureDelta < 0) {
                return homekit.CurrentHeatingCoolingState.HEAT;
            }

            return homekit.CurrentHeatingCoolingState.OFF;
        } else if (isCooling(operationMode)) {
            return homekit.CurrentHeatingCoolingState.COOL;
        } else if (isHeating(operationMode)) {
            return homekit.CurrentHeatingCoolingState.HEAT;
        } else if (operationMode === constants.OPERATION_MODE_FAN) {
            return homekit.CurrentHeatingCoolingState.OFF;
        }

        return null;
    }
};

// Temperature accessory: only shows whether the unit heats or cools (OFF in
// Fan mode, AUTO otherwise); it never changes the mode
const temperature = {
    toHomeKit(operationMode) {
        if (operationMode === constants.OPERATION_MODE_FAN) {
            return homekit.TargetHeatingCoolingState.OFF;
        }

        return homekit.TargetHeatingCoolingState.AUTO;
    },

    currentState: thermostat.currentState
};

// Heater Cooler: TargetHeaterCoolerState. Dry is shown as COOL; Fan has no
// value.
const heaterCooler = {
    toHomeKit(operationMode) {
        if (isAuto(operationMode)) {
            return homekit.TargetHeaterCoolerState.AUTO;
        } else if (isCooling(operationMode)) {
            return homekit.TargetHeaterCoolerState.COOL;
        } else if (isHeating(operationMode)) {
            return homekit.TargetHeaterCoolerState.HEAT;
        }

        return null;
    },

    fromHomeKit(targetHeaterCoolerState) {
        if (targetHeaterCoolerState === homekit.TargetHeaterCoolerState.AUTO) {
            return constants.OPERATION_MODE_AUTO;
        } else if (targetHeaterCoolerState === homekit.TargetHeaterCoolerState.COOL) {
            return constants.OPERATION_MODE_COOL;
        } else if (targetHeaterCoolerState === homekit.TargetHeaterCoolerState.HEAT) {
            return constants.OPERATION_MODE_HEAT;
        }

        return null;
    },

    // CurrentHeaterCoolerState, from temperatureDelta (indoor - target
    // temperature): IDLE when the unit doesn't need to heat or cool
    currentState(operationMode, temperatureDelta) {
        if (isAuto(operationMode)) {
            if (temperatureDelta > 0) {
                return homekit.CurrentHeaterCoolerState.COOLING;
            } else if (temperatureDelta < 0) {
                return homekit.CurrentHeaterCoolerState.HEATING;
            }

            return homekit.CurrentHeaterCoolerState.IDLE;
        } else if (isCooling(operationMode)) {
            if (temperatureDelta > 0) {
                return homekit.CurrentHeaterCoolerState.COOLING;
            }

            return homekit.CurrentHeaterCoolerState.IDLE;
        } else if (isHeating(operationMode)) {
            if (temperatureDelta < 0) {
                return homekit.CurrentHeaterCoolerState.HEATING;
            }

            return homekit.CurrentHeaterCoolerState.IDLE;
        }

        return homekit.CurrentHeaterCoolerState.INACTIVE;
    }
};

module.exports = {
    isAuto,
    isCooling,
    isHeating,
    thermostat,
    temperature,
    heaterCooler
};
