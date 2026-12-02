'use strict';

const assert = require('node:assert');
const { test } = require('node:test');
const capabilities = require('../src/capabilities');
const constants = require('../src/constants');

test('capabilities#getUnsupportedParameters returns the required parameters the unit does not report', () => {
    const suffix = constants.ACCESSORY_SUFFIX_VERTICAL_AIRFLOW_DIRECTION;

    assert.deepStrictEqual(
        capabilities.getUnsupportedParameters(suffix, { 'iu_af_dir_vrt': '1', 'iu_af_swg_vrt': '0' }),
        []
    );
    // "0" is a value, not a missing parameter
    assert.deepStrictEqual(
        capabilities.getUnsupportedParameters(constants.ACCESSORY_SUFFIX_ECONOMY_SWITCH, { 'iu_economy': '0' }),
        []
    );
    // Missing (LAN leaves out unknown names) or null (65535)
    assert.deepStrictEqual(
        capabilities.getUnsupportedParameters(suffix, { 'iu_af_dir_vrt': null }),
        ['iu_af_dir_vrt', 'iu_af_swg_vrt']
    );
});

test('capabilities#getUnsupportedParameters assumes support when the parameters are unknown', () => {
    assert.deepStrictEqual(
        capabilities.getUnsupportedParameters(constants.ACCESSORY_SUFFIX_ECONOMY_SWITCH, null),
        []
    );
    assert.deepStrictEqual(
        capabilities.getUnsupportedParameters(constants.ACCESSORY_SUFFIX_ECONOMY_SWITCH, undefined),
        []
    );
});

test('capabilities#getUnsupportedParameters: accessories without requirements are always supported', () => {
    assert.deepStrictEqual(
        capabilities.getUnsupportedParameters(constants.ACCESSORY_SUFFIX_THERMOSTAT, {}),
        []
    );
});
