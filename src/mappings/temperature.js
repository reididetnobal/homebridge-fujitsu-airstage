'use strict';

// Pure temperature mappings between HomeKit and the unit (no I/O). All
// temperatures are in Celsius.

const constants = require('../airstage/constants');
const homekit = require('./homekit');
const operationMode = require('./operation-mode');

// Temperature scale <-> HomeKit TemperatureDisplayUnits
const displayUnits = {
    toHomeKit(scale) {
        if (scale === constants.TEMPERATURE_SCALE_CELSIUS) {
            return homekit.TemperatureDisplayUnits.CELSIUS;
        } else if (scale === constants.TEMPERATURE_SCALE_FAHRENHEIT) {
            return homekit.TemperatureDisplayUnits.FAHRENHEIT;
        }

        return null;
    },

    fromHomeKit(value) {
        if (value === homekit.TemperatureDisplayUnits.CELSIUS) {
            return constants.TEMPERATURE_SCALE_CELSIUS;
        } else if (value === homekit.TemperatureDisplayUnits.FAHRENHEIT) {
            return constants.TEMPERATURE_SCALE_FAHRENHEIT;
        }

        return null;
    }
};

// Rounds to the nearest half degree
function roundToHalfDegree(temperature) {
    // Strip floating point noise (e.g. 21.1 + 22.9 = 43.99999...)
    const doubled = (Math.round(temperature * 2 * 1000) / 1000);

    return (Math.round(doubled) / 2);
}

// The setpoint the unit accepts that is closest to the given temperature
function closestValidTemperature(temperature) {
    return constants.VALID_CELSIUS_VALUES.reduce(function(x, y) {
        return (Math.abs(y - temperature) < Math.abs(x - temperature) ? y : x);
    });
}

// The unit only has a single setpoint, so the threshold temperatures
// HomeKit shows are always derived from it:
// - In auto mode they form a 1 degree range centered on the setpoint
// - In every other mode they are both equal to the setpoint
function thresholdTemperaturesForTargetTemperature(mode, targetTemperature) {
    if (operationMode.isAuto(mode)) {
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

// The setpoint to write for the given threshold temperatures (either may be
// null when it wasn't written), or null when none of them is used by the
// operation mode
function targetTemperatureForThresholdTemperatures(mode, currentTargetTemperature, thresholds) {
    const cooling = (thresholds.cooling === undefined ? null : thresholds.cooling);
    const heating = (thresholds.heating === undefined ? null : thresholds.heating);

    if (operationMode.isAuto(mode)) {
        // The thresholds are the setpoint +/- 0.5. The setpoint follows the
        // threshold that moved, so that it stays where it was dragged; only
        // when both moved (the whole range was dragged) is it their
        // midpoint. Rounded to the nearest half degree: HomeKit can send any
        // step while a threshold is dragged.
        const current = thresholdTemperaturesForTargetTemperature(
            mode,
            currentTargetTemperature
        );
        const coolingMoved = (cooling !== null && cooling !== current.cooling);
        const heatingMoved = (heating !== null && heating !== current.heating);

        if (coolingMoved && heatingMoved) {
            return roundToHalfDegree((cooling + heating) / 2);
        } else if (coolingMoved) {
            return roundToHalfDegree(cooling - 0.5);
        } else if (heatingMoved) {
            return roundToHalfDegree(heating + 0.5);
        }

        return currentTargetTemperature;
    } else if (operationMode.isCooling(mode)) {
        return cooling;
    } else if (operationMode.isHeating(mode)) {
        return heating;
    }

    return null;
}

module.exports = {
    displayUnits,
    roundToHalfDegree,
    closestValidTemperature,
    thresholdTemperaturesForTargetTemperature,
    targetTemperatureForThresholdTemperatures
};
