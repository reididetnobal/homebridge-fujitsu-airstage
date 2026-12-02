'use strict';

const ConfigManager = require('./config-manager');
const PlatformAccessoryManager = require('./platform-accessory-manager');
const DeviceWriteCoordinator = require('./device-write-coordinator');
const capabilities = require('./capabilities');
const constants = require('./constants');
const accessories = require('./accessories');
const airstage = require('./airstage');
const settings = require('./settings');

class Platform {
    accessories = [];
    lanDeviceIds = [];
    airstageCloudClient = null;
    airstageLanClient = null;

    constructor(log, config, api, withSetInterval = true) {
        this.log = log;
        this.config = config;
        this.api = api;

        // Polyfill for Homebridge < 1.8.0
        if (!this.log.success) {
            this.log.success = this.log.info;
        }

        // Initialize platform Airstage clients and accessories
        this._init(withSetInterval);
    }

    _init(withSetInterval) {
        this.Service = this.api.hap.Service;
        this.Characteristic = this.api.hap.Characteristic;

        this.configManager = new ConfigManager(this.config, this.api);
        this.accessoryManager = new PlatformAccessoryManager(this);
        this.writeCoordinator = new DeviceWriteCoordinator(this.log);

        const tokens = this.configManager.getTokens();

        if (this.config.enableCloudControl) {
            this.airstageCloudClient = new airstage.cloud.Client(
                this.config.region,
                this.config.country,
                this.config.language,
                this.config.email || null,
                this.config.password || null,
                null,
                null,
                tokens.accessToken || null,
                tokens.accessTokenExpiry || null,
                tokens.refreshToken || null
            );

            if (withSetInterval) {
                const cloudPollingInterval = ((this.config.cloudPollingInterval * 1000) * 60);

                if (cloudPollingInterval > 0) {
                    setInterval(
                        this._refreshAirstageCloudClientCache.bind(this),
                        cloudPollingInterval
                    );
                }

                setInterval(
                    this._refreshAirstageCloudClientTokenOrAuthenticate.bind(this),
                    (50 * 60 * 1000) // 50 minutes
                );
            }
        }

        if (this.config.enableLanControl) {
            this.airstageLanClient = new airstage.lan.Client(
                this.config.lanDevices || [],
                this.config.lanTemperatureScale
            );

            if (withSetInterval) {
                const lanPollingIntervalUnits = this.config.lanPollingIntervalUnits ?? 'm';
                const lanPollingIntervalValue = this.config.lanPollingInterval;

                let lanPollingInterval = 0;

                if (lanPollingIntervalUnits === 'm') {
                    // Minutes
                    lanPollingInterval = (lanPollingIntervalValue * 60 * 1000);
                } else if (lanPollingIntervalUnits === 's') {
                    // Seconds
                    lanPollingInterval = (lanPollingIntervalValue * 1000);
                }

                if (lanPollingInterval > 0) {
                    setInterval(
                        this._refreshAirstageLanClientCache.bind(this),
                        lanPollingInterval
                    );
                }
            }
        }

        this.api.on('didFinishLaunching', this.discoverDevices.bind(this));
    }

    configureAccessory(accessory) {
        this.accessories.push(accessory);
    }

    discoverDevices(callback = null) {
        if (this.config.enableLanControl) {
            this._discoverAirstageLanDevices((function(error) {
                if (error) {
                    if (callback !== null) {
                        return callback(error);
                    }
                }

                if (this.config.enableCloudControl) {
                    this._discoverAirstageCloudDevices((function(error) {
                        if (error) {
                            if (callback !== null) {
                                return callback(error);
                            }
                        }

                        if (callback !== null) {
                            callback(null);
                        }
                    }).bind(this));
                } else {
                    if (callback !== null) {
                        callback(null);
                    }
                }
            }).bind(this));
        } else if (this.config.enableCloudControl) {
            this._discoverAirstageCloudDevices((function(error) {
                if (error) {
                    if (callback !== null) {
                        return callback(error);
                    }
                }

                if (callback !== null) {
                    callback(null);
                }
            }).bind(this));
        } else {
            if (callback !== null) {
                callback(null);
            }
        }
    }

    _discoverAirstageLanDevices(callback = null) {
        this.airstageLanClient.getDevices(null, (function(error, devices) {
            if (error) {
                if (callback !== null) {
                    callback(error);
                }

                return this.log.error('Error when attempting to communicate with Airstage LAN:', error);
            }

            const deviceIds = Object.keys(devices.parameters);
            this.lanDeviceIds = deviceIds;

            this._configureAirstageLanDevices(callback);
        }).bind(this));
    }

    _configureAirstageLanDevices(callback = null) {
        this.airstageLanClient.getDevices(null, (function(error, devices) {
            if (error) {
                if (callback !== null) {
                    callback(error);
                }

                return this.log.error('Error when attempting to communicate with Airstage LAN:', error);
            }

            const deviceIds = Object.keys(devices.parameters);

            deviceIds.forEach(function(deviceId) {
                const deviceParameters = devices.parameters[deviceId];

                this.airstageLanClient.getName(deviceId, (function(error, deviceName) {
                    if (error !== null) {
                        this.log.error('Error when attempting to communicate with Airstage LAN:', error);
                        // Fallback to using the device ID for the display name
                        deviceName = deviceId;
                    }

                    const model = deviceParameters[airstage.constants.PARAMETER_MODEL] || 'Airstage';

                    this._configureAirstageDevice(
                        deviceId,
                        deviceName,
                        model,
                        deviceParameters
                    );
                }).bind(this));
            }, this);

            if (callback !== null) {
                callback(null);
            }
        }).bind(this));
    }

    _discoverAirstageCloudDevices(callback = null) {
        this.airstageCloudClient.refreshTokenOrAuthenticate((function(error) {
            if (error) {
                if (callback !== null) {
                    callback(error);
                }

                if (error === 'Invalid access token') {
                    this._unsetAccessTokenInConfig();
                }

                return this.log.error('Error when attempting to authenticate with Airstage Cloud:', error);
            }

            this._updateConfigWithAccessToken();
            this._configureAirstageCloudDevices(callback);
        }).bind(this));
    }

    _updateConfigWithAccessToken() {
        this.configManager.saveTokens(
            this.airstageCloudClient.getAccessToken(),
            this.airstageCloudClient.getAccessTokenExpiry(),
            this.airstageCloudClient.getRefreshToken()
        );
    }

    _unsetAccessTokenInConfig() {
        this.configManager.saveTokens(null, null, null);
    }

    _configureAirstageCloudDevices(callback) {
        this.airstageCloudClient.getUserMetadata((function(error) {
            if (error) {
                if (callback !== null) {
                    callback(error);
                }

                return this.log.error('Error when attempting to communicate with Airstage Cloud:', error);
            }

            this.airstageCloudClient.getDevices(null, (function(error, devices) {
                if (error) {
                    if (callback !== null) {
                        callback(error);
                    }

                    return this.log.error('Error when attempting to communicate with Airstage Cloud:', error);
                }

                const deviceIds = Object.keys(devices.parameters);

                deviceIds.forEach(function(deviceId) {
                    const deviceMetadata = devices.metadata[deviceId];
                    const deviceParameters = devices.parameters[deviceId];
                    const deviceName = deviceMetadata.deviceName;
                    const model = deviceParameters[airstage.constants.PARAMETER_MODEL] || 'Airstage';

                    if (this.lanDeviceIds.includes(deviceId) === false) {
                        this._configureAirstageDevice(
                            deviceId,
                            deviceName,
                            model,
                            deviceParameters
                        );
                    }
                }, this);

                if (callback !== null) {
                    callback(null);
                }
            }).bind(this));
        }).bind(this));
    }

    // deviceParameters: the parameters the unit reported when it was
    // discovered, used to only add optional accessories it supports
    _configureAirstageDevice(
        deviceId,
        deviceName,
        model,
        deviceParameters = null
    ) {
        // Heater Cooler
        if (this.config.enableHeaterCooler) {
            this.accessoryManager.registerHeaterCoolerAccessory(
                deviceId,
                deviceName,
                model
            );
        } else {
            this.accessoryManager.unregisterHeaterCoolerAccessory(
                deviceId,
                deviceName
            );
        }

        // Thermostat
        if (this.config.enableThermostat) {
            this.accessoryManager.registerThermostatAccessory(
                deviceId,
                deviceName,
                model
            );
        } else {
            this.accessoryManager.unregisterThermostatAccessory(
                deviceId,
                deviceName
            );
        }

        // Temperature
        if (this.config.enableTemperature) {
            this.accessoryManager.registerTemperatureAccessory(
                deviceId,
                deviceName,
                model
            );
        } else {
            this.accessoryManager.unregisterTemperatureAccessory(
                deviceId,
                deviceName
            );
        }

        // Outdoor temperature
        if (this.config.enableOutdoorTemperature) {
            this._configureOutdoorTemperatureAccessory(
                deviceId,
                deviceName,
                model
            );
        } else {
            this.accessoryManager.unregisterOutdoorTemperatureAccessory(
                deviceId,
                deviceName
            );
        }

        // Fan
        if (this.config.enableFan) {
            this.accessoryManager.registerFanAccessory(
                deviceId,
                deviceName,
                model
            );
        } else {
            this.accessoryManager.unregisterFanAccessory(
                deviceId,
                deviceName
            );
        }

        // Deprecated: the VerticalSlatsAccessory was replaced by the
        // VerticalAirflowDirectionAccessory
        this.accessoryManager.unregisterVerticalSlatsAccessory(
            deviceId,
            deviceName
        );

        // Vertical airflow direction
        if (this.config.enableVerticalAirflowDirection) {
            this._registerIfSupported(
                constants.ACCESSORY_SUFFIX_VERTICAL_AIRFLOW_DIRECTION,
                deviceId,
                deviceName,
                deviceParameters,
                this.accessoryManager.registerVerticalAirflowDirectionAccessory.bind(
                    this.accessoryManager,
                    deviceId,
                    deviceName,
                    model
                )
            );
        } else {
            this.accessoryManager.unregisterVerticalAirflowDirectionAccessory(
                deviceId,
                deviceName
            );
        }

        // "Auto Fan Speed" switch
        if (this.config.enableAutoFanSpeedSwitch) {
            this.accessoryManager.registerAutoFanSpeedSwitchAccessory(
                deviceId,
                deviceName,
                model
            );
        } else {
            this.accessoryManager.unregisterAutoFanSpeedSwitchAccessory(
                deviceId,
                deviceName
            );
        }

        // "Dry Mode" switch
        if (this.config.enableDryModeSwitch) {
            this.accessoryManager.registerDryModeSwitchAccessory(
                deviceId,
                deviceName,
                model
            );
        } else {
            this.accessoryManager.unregisterDryModeSwitchAccessory(
                deviceId,
                deviceName
            );
        }

        // "Economy" switch
        if (this.config.enableEconomySwitch) {
            this._registerIfSupported(
                constants.ACCESSORY_SUFFIX_ECONOMY_SWITCH,
                deviceId,
                deviceName,
                deviceParameters,
                this.accessoryManager.registerEconomySwitchAccessory.bind(
                    this.accessoryManager,
                    deviceId,
                    deviceName,
                    model
                )
            );
        } else {
            this.accessoryManager.unregisterEconomySwitchAccessory(
                deviceId,
                deviceName
            );
        }

        // "Energy Saving Fan" switch
        if (this.config.enableEnergySavingFanSwitch) {
            this._registerIfSupported(
                constants.ACCESSORY_SUFFIX_ENERGY_SAVING_FAN_SWITCH,
                deviceId,
                deviceName,
                deviceParameters,
                this.accessoryManager.registerEnergySavingFanSwitchAccessory.bind(
                    this.accessoryManager,
                    deviceId,
                    deviceName,
                    model
                )
            );
        } else {
            this.accessoryManager.unregisterEnergySavingFanSwitchAccessory(
                deviceId,
                deviceName
            );
        }

        // "Fan Mode" switch
        if (this.config.enableFanModeSwitch) {
            this.accessoryManager.registerFanModeSwitchAccessory(
                deviceId,
                deviceName,
                model
            );
        } else {
            this.accessoryManager.unregisterFanModeSwitchAccessory(
                deviceId,
                deviceName
            );
        }

        // "Minimum Heat Mode" switch
        if (this.config.enableMinimumHeatModeSwitch) {
            this._registerIfSupported(
                constants.ACCESSORY_SUFFIX_MINIMUM_HEAT_MODE_SWITCH,
                deviceId,
                deviceName,
                deviceParameters,
                this.accessoryManager.registerMinimumHeatModeSwitchAccessory.bind(
                    this.accessoryManager,
                    deviceId,
                    deviceName,
                    model
                )
            );
        } else {
            this.accessoryManager.unregisterMinimumHeatModeSwitchAccessory(
                deviceId,
                deviceName
            );
        }

        // "Powerful" switch
        if (this.config.enablePowerfulSwitch) {
            this._registerIfSupported(
                constants.ACCESSORY_SUFFIX_POWERFUL_SWITCH,
                deviceId,
                deviceName,
                deviceParameters,
                this.accessoryManager.registerPowerfulSwitchAccessory.bind(
                    this.accessoryManager,
                    deviceId,
                    deviceName,
                    model
                )
            );
        } else {
            this.accessoryManager.unregisterPowerfulSwitchAccessory(
                deviceId,
                deviceName
            );
        }
    }

    // Optional accessories are only added when the unit supports them (see
    // capabilities.js). An existing accessory is kept even when the unit
    // doesn't seem to support it: removing it would lose its HomeKit room,
    // name and automations.
    _registerIfSupported(suffix, deviceId, deviceName, deviceParameters, register) {
        const unsupportedParameters = capabilities.getUnsupportedParameters(
            suffix,
            deviceParameters
        );

        if (unsupportedParameters.length === 0) {
            return register();
        }

        const accessoryName = this.accessoryManager.getAccessoryName(deviceName, suffix);

        if (this.accessoryManager.hasAccessory(deviceId, suffix)) {
            this.log.warn(
                accessoryName + ' may not work: the unit does not report ' +
                unsupportedParameters.join(', ') + '. Keeping the accessory; ' +
                'disable it in the config to remove it.'
            );

            return register();
        }

        this.log.info(
            'Not adding accessory because the unit does not support it (it does not report ' +
            unsupportedParameters.join(', ') + '):',
            accessoryName
        );
    }

    // Not every unit reports an outdoor temperature. The accessory is only
    // removed when the unit's (successful) response shows it doesn't, never
    // because a request failed: removing it would lose its HomeKit room,
    // name and automations.
    _configureOutdoorTemperatureAccessory(deviceId, deviceName, model) {
        const airstageClient = this._getAirstageClient(deviceId);

        airstageClient.hasOutdoorTemperature(deviceId, (function(error, isSupported) {
            if (error) {
                if (this.accessoryManager.hasOutdoorTemperatureAccessory(deviceId)) {
                    this.log.warn(
                        'Could not check outdoor temperature support for ' + deviceName +
                        ', keeping the existing accessory:',
                        error
                    );

                    return this.accessoryManager.registerOutdoorTemperatureAccessory(
                        deviceId,
                        deviceName,
                        model
                    );
                }

                return this.log.warn(
                    'Could not check outdoor temperature support for ' + deviceName +
                    ', not adding the accessory until the next restart:',
                    error
                );
            }

            if (isSupported) {
                return this.accessoryManager.registerOutdoorTemperatureAccessory(
                    deviceId,
                    deviceName,
                    model
                );
            }

            this.log.info(
                'Not adding outdoor temperature accessory because the unit does not report it:',
                deviceName
            );

            this.accessoryManager.unregisterOutdoorTemperatureAccessory(
                deviceId,
                deviceName,
                false
            );
        }).bind(this));
    }

    _getAirstageClient(deviceId) {
        if (this.lanDeviceIds.includes(deviceId)) {
            return this.airstageLanClient;
        }

        return this.airstageCloudClient;
    }

    _refreshAirstageCloudClientTokenOrAuthenticate() {
        this.airstageCloudClient.refreshTokenOrAuthenticate((function(error) {
            if (error) {
                if (error === 'Invalid access token') {
                    this._unsetAccessTokenInConfig();
                }

                return this.log.error('Error when attempting to authenticate with Airstage Cloud:', error);
            }

            this._updateConfigWithAccessToken();

            this.log.debug('Refreshed Airstage Cloud authentication');
        }).bind(this));
    }

    _refreshAirstageCloudClientCache() {
        this.airstageCloudClient.refreshUserMetadataCache(
            (function(error) {
                if (error) {
                    return this.log.error('Error when attempting to communicate with Airstage Cloud:', error);
                }

                this.log.debug('Refreshed Airstage Cloud client user metadata cache');

                this.airstageCloudClient.refreshDeviceCache(
                    (function(error, devices) {
                        if (error) {
                            return this.log.error('Error when attempting to communicate with Airstage Cloud:', error);
                        }

                        this.log.debug('Refreshed Airstage Cloud client device cache');

                        const deviceIds = Object.keys(devices.parameters);

                        deviceIds.forEach(function(deviceId) {
                            this.accessoryManager.refreshAllAccessoryCharacteristics(deviceId);
                        }, this);
                    }).bind(this)
                );
            }).bind(this)
        );
    }

    _refreshAirstageLanClientCache() {
        this.airstageLanClient.refreshDeviceCache(
            (function(error, devices) {
                if (error) {
                    return this.log.error('Error when attempting to communicate with Airstage LAN:', error);
                }

                this.log.debug('Refreshed Airstage LAN client device cache');

                const deviceIds = Object.keys(devices.parameters);

                deviceIds.forEach(function(deviceId) {
                    this.accessoryManager.refreshAllAccessoryCharacteristics(deviceId);
                }, this);
            }).bind(this)
        );
    }
}

module.exports = Platform;
