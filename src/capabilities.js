'use strict';

// Optional accessories that need the unit to support a feature, and the
// parameters the unit must report for them.
//
// A unit reports a parameter it doesn't support either not at all (over LAN,
// names a unit doesn't know are left out of its response) or as 65535 ("not
// available"), which the clients turn into null.

const airstageConstants = require('./airstage/constants');
const constants = require('./constants');

const REQUIRED_PARAMETERS = {};

REQUIRED_PARAMETERS[constants.ACCESSORY_SUFFIX_VERTICAL_AIRFLOW_DIRECTION] = [
    airstageConstants.PARAMETER_AIRFLOW_VERTICAL_DIRECTION,
    airstageConstants.PARAMETER_AIRFLOW_VERTICAL_SWING
];
REQUIRED_PARAMETERS[constants.ACCESSORY_SUFFIX_ECONOMY_SWITCH] = [
    airstageConstants.PARAMETER_ECONOMY
];
REQUIRED_PARAMETERS[constants.ACCESSORY_SUFFIX_ENERGY_SAVING_FAN_SWITCH] = [
    airstageConstants.PARAMETER_ENERGY_SAVING_FAN
];
REQUIRED_PARAMETERS[constants.ACCESSORY_SUFFIX_MINIMUM_HEAT_MODE_SWITCH] = [
    airstageConstants.PARAMETER_MINIMUM_HEAT
];
REQUIRED_PARAMETERS[constants.ACCESSORY_SUFFIX_POWERFUL_SWITCH] = [
    airstageConstants.PARAMETER_POWERFUL
];

// The parameters an accessory needs that the unit doesn't report (empty when
// it supports the accessory, or when its parameters aren't known)
function getUnsupportedParameters(accessorySuffix, deviceParameters) {
    const requiredParameters = (REQUIRED_PARAMETERS[accessorySuffix] || []);

    if (deviceParameters === null || deviceParameters === undefined) {
        return [];
    }

    return requiredParameters.filter(function(name) {
        return (deviceParameters[name] === undefined || deviceParameters[name] === null);
    });
}

module.exports = {
    REQUIRED_PARAMETERS,
    getUnsupportedParameters
};
