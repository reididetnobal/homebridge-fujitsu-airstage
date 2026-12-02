'use strict';

const assert = require('node:assert');
const { test } = require('node:test');
const hap = require('hap-nodejs');
const homekit = require('../../src/mappings/homekit');

// The mappings use the HomeKit values without depending on HAP-NodeJS:
// check they're the same
Object.keys(homekit).forEach((characteristicName) => {
    test('mappings.homekit.' + characteristicName + ' matches HAP-NodeJS', () => {
        Object.keys(homekit[characteristicName]).forEach((valueName) => {
            assert.strictEqual(
                homekit[characteristicName][valueName],
                hap.Characteristic[characteristicName][valueName],
                characteristicName + '.' + valueName
            );
        });
    });
});
