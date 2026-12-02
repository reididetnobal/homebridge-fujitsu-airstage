'use strict';

// Values of the HomeKit characteristics the plugin maps, as defined by the
// HomeKit Accessory Protocol (they never change). Kept here so the mappings
// don't depend on HAP-NodeJS; the tests check them against it.

module.exports.Active = {
    'INACTIVE': 0,
    'ACTIVE': 1
};

module.exports.SwingMode = {
    'SWING_DISABLED': 0,
    'SWING_ENABLED': 1
};

module.exports.TargetHeatingCoolingState = {
    'OFF': 0,
    'HEAT': 1,
    'COOL': 2,
    'AUTO': 3
};

module.exports.CurrentHeatingCoolingState = {
    'OFF': 0,
    'HEAT': 1,
    'COOL': 2
};

module.exports.TargetHeaterCoolerState = {
    'AUTO': 0,
    'HEAT': 1,
    'COOL': 2
};

module.exports.CurrentHeaterCoolerState = {
    'INACTIVE': 0,
    'IDLE': 1,
    'HEATING': 2,
    'COOLING': 3
};

module.exports.TemperatureDisplayUnits = {
    'CELSIUS': 0,
    'FAHRENHEIT': 1
};
