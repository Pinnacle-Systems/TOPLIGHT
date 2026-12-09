import { useEffect } from 'react';
import { Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import NewRelic from 'newrelic-react-native-agent';
import DeviceInfo from 'react-native-device-info';

const MAX_ERROR_TEXT_LENGTH = 2000;
const KNOWN_ERROR_NAMES = ['Error', 'TypeError', 'RangeError', 'ReferenceError', 'SyntaxError', 'AbortError'];
let userContextPresent = false;
let cachedUsername = null;
let usernameReadPromise = null;

export const setNewRelicUserContext = (isPresent) => {
    userContextPresent = Boolean(isPresent);
};

// Call on login and logout so a new user doesn't inherit the previous username
export const resetUsernameCache = () => {
    cachedUsername = null;
    usernameReadPromise = null;
};

const getUsername = () => {
    if (cachedUsername) return Promise.resolve(cachedUsername);
    if (usernameReadPromise) return usernameReadPromise;

    const readPromise = Promise.resolve()
        .then(() => AsyncStorage.getItem('userName'))
        .then((storedUsername) => {
            cachedUsername = typeof storedUsername === 'string' && storedUsername.trim()
                ? storedUsername.trim()
                : null;
            return cachedUsername;
        });

    usernameReadPromise = readPromise.finally(() => {
        usernameReadPromise = null;
    });
    return usernameReadPromise;
};

const redactSensitiveText = (value) => value
    .replace(/\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi, '[redacted-email]')
    .replace(/\b(?:\+?\d[\d\s().-]{6,}\d)\b/g, '[redacted-phone]')
    .replace(/\b(?:\d{1,3}\.){3}\d{1,3}\b/g, '[redacted-ip]')
    .replace(/[-+]?\d{1,3}\.\d{4,}\s*,\s*[-+]?\d{1,3}\.\d{4,}/g, '[redacted-coordinates]')
    .replace(/(https?:\/\/[^\s?]+)\?[^\s]+/gi, '$1?[redacted-query]')
    .replace(/["']?\b(password|passcode|token|authorization|api[-_ ]?key|secret|idcard|username|user(?:[\s_-]?(?:name|id))?|emp(?:[\s_-]?(?:name|id))?|employee(?:[\s_-]?(?:name|id))?|docid|company(?:[\s_-]?(?:name|code|id))?|compcode|vehicle(?:[\s_-]?(?:no|number))?|mobile|phone|email|latitude|longitude|lat|lng|coordinates?|location|address|reason|reject(?:[\s_-]?(?:reason|remark)))\b["']?\s*[:=]\s*("[^"]*"|'[^']*'|[^,\s}]+)/gi, '$1=[redacted]')
    .slice(0, MAX_ERROR_TEXT_LENGTH);

const recordNewRelicEvent = (eventType, eventName, attributes = {}) => {
    try {
        NewRelic.recordCustomEvent(eventType, eventName, {
            step: eventName,
            platform: Platform.OS,
            ...attributes,
        });
    } catch (loggingError) {
        console.warn(`[New Relic] Failed to record ${eventType} event "${eventName}":`, loggingError);
    }
};

export const recordNewRelicErrorEvent = (functionName, error) => {
    const status = error?.status;
    const knownStatuses = ['FETCH_ERROR', 'TIMEOUT_ERROR', 'PARSING_ERROR', 'CUSTOM_ERROR'];
    const errorStatus = typeof status === 'number'
        ? status
        : knownStatuses.includes(status)
            ? status
            : 'unknown';
    const errorType = status === 'FETCH_ERROR'
        ? 'network'
        : status === 'TIMEOUT_ERROR'
            ? 'timeout'
            : typeof status === 'number' || knownStatuses.includes(status)
                ? 'api_error'
                : 'runtime_error';
    const rawMessage = error instanceof Error
        ? error.message
        : typeof error?.error === 'string'
            ? error.error
            : typeof status === 'number'
                ? `API request failed with HTTP status ${status}`
                : `API request failed (${errorStatus})`;
    const errorMessage = redactSensitiveText(rawMessage);
    const errorStack = typeof error?.stack === 'string'
        ? redactSensitiveText(error.stack
            .split('\n')
            .slice(0, 12)
            .map((frame) => frame.replace(/(?:[A-Za-z]:\\|\/)[^()\s]*?(?=:\d+:\d+|$)/g, '[source]'))
            .join('\n'))
        : 'unavailable';
    const errorName = error instanceof Error && KNOWN_ERROR_NAMES.includes(error.name)
        ? error.name
        : 'ApiError';

    const attributes = {
        functionName,
        timestamp: new Date().toISOString(),
        errorName,
        errorMessage,
        errorStack,
        errorType,
        errorStatus,
        userContextPresent,
        deviceCategory: 'mobile',
        deviceModel: DeviceInfo.getModel(),
        osVersion: DeviceInfo.getSystemVersion(),
        appVersion: DeviceInfo.getVersion(),
        appBuild: DeviceInfo.getBuildNumber(),
    };

    return getUsername()
        .then((username) => {
            recordNewRelicEvent('ApplicationError', functionName, {
                ...attributes,
                userdetails: username,
            });
        })
        .catch((storageError) => {
            console.warn('[New Relic] Failed to read username from AsyncStorage:', storageError);
            recordNewRelicEvent('ApplicationError', functionName, {
                ...attributes,
                userdetails: null,
            });
        });
};

export const useRecordNewRelicQueryError = (functionName, error) => {
    useEffect(() => {
        if (error) {
            recordNewRelicErrorEvent(functionName, error);
        }
    }, [functionName, error]);
};