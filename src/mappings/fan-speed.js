'use strict';

// Fan speed <-> HomeKit RotationSpeed (Fan and Heater Cooler accessories).
// One step per speed: 0 = Auto, 25 = Quiet, 50 = Low, 75 = Medium,
// 100 = High.

const constants = require('../airstage/constants');

const ROTATION_SPEEDS = {};
ROTATION_SPEEDS[constants.FAN_SPEED_AUTO] = 0;
ROTATION_SPEEDS[constants.FAN_SPEED_QUIET] = 25;
ROTATION_SPEEDS[constants.FAN_SPEED_LOW] = 50;
ROTATION_SPEEDS[constants.FAN_SPEED_MEDIUM] = 75;
ROTATION_SPEEDS[constants.FAN_SPEED_HIGH] = 100;

// The rotation speed for a fan speed (null when unknown)
function toHomeKit(fanSpeed) {
    const rotationSpeed = ROTATION_SPEEDS[fanSpeed];

    return (rotationSpeed === undefined ? null : rotationSpeed);
}

// The fan speed for a rotation speed: values between two steps go to the
// step above. 0 is Auto, since it's what toHomeKit reports for Auto (a scene
// captured in Auto replays 0). Null when out of range.
function fromHomeKit(rotationSpeed) {
    if (rotationSpeed === 0) {
        return constants.FAN_SPEED_AUTO;
    } else if (rotationSpeed > 0 && rotationSpeed <= 25) {
        return constants.FAN_SPEED_QUIET;
    } else if (rotationSpeed > 25 && rotationSpeed <= 50) {
        return constants.FAN_SPEED_LOW;
    } else if (rotationSpeed > 50 && rotationSpeed <= 75) {
        return constants.FAN_SPEED_MEDIUM;
    } else if (rotationSpeed > 75 && rotationSpeed <= 100) {
        return constants.FAN_SPEED_HIGH;
    }

    return null;
}

module.exports = {
    toHomeKit,
    fromHomeKit
};
