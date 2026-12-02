'use strict';

// Airflow direction and swing <-> HomeKit.

const constants = require('../airstage/constants');
const homekit = require('./homekit');

// Swing state <-> SwingMode (Fan and Heater Cooler accessories)
const swingMode = {
    toHomeKit(swingState) {
        if (swingState === constants.TOGGLE_ON) {
            return homekit.SwingMode.SWING_ENABLED;
        } else if (swingState === constants.TOGGLE_OFF) {
            return homekit.SwingMode.SWING_DISABLED;
        }

        return null;
    },

    fromHomeKit(value) {
        if (value === homekit.SwingMode.SWING_ENABLED) {
            return constants.TOGGLE_ON;
        } else if (value === homekit.SwingMode.SWING_DISABLED) {
            return constants.TOGGLE_OFF;
        }

        return null;
    }
};

// Vertical Airflow Direction accessory (a Fanv2, since Apple Home doesn't
// support the Slats service): RotationSpeed is the position of the vertical
// slats, 25 per position (1 = 25 ... 4 = 100).
const vertical = {
    toHomeKit(position) {
        if (
            Number.isInteger(position) &&
            position >= constants.MIN_AIRFLOW_VERTICAL_DIRECTION &&
            position <= constants.MAX_AIRFLOW_VERTICAL_DIRECTION
        ) {
            return (position * 25);
        }

        return null;
    },

    // Values between two steps go to the step above. 0 isn't a position
    // (it's what the accessory reports while the unit is off), so it's null:
    // nothing to write.
    fromHomeKit(rotationSpeed) {
        if (rotationSpeed > 0 && rotationSpeed <= 100) {
            return Math.ceil(rotationSpeed / 25);
        }

        return null;
    },

    // Active is inverted: the accessory is "active" (blowing in a fixed
    // direction) when the slats don't swing
    activeToHomeKit(swingState) {
        if (swingState === constants.TOGGLE_ON) {
            return homekit.Active.INACTIVE;
        } else if (swingState === constants.TOGGLE_OFF) {
            return homekit.Active.ACTIVE;
        }

        return null;
    },

    swingStateFromActive(active) {
        if (active === homekit.Active.ACTIVE) {
            return constants.TOGGLE_OFF;
        } else if (active === homekit.Active.INACTIVE) {
            return constants.TOGGLE_ON;
        }

        return null;
    }
};

module.exports = {
    swingMode,
    vertical
};
