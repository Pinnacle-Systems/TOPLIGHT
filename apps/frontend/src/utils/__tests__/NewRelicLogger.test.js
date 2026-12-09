jest.mock('react-native', () => ({
    Platform: { OS: 'android' },
}));

jest.mock('@react-native-async-storage/async-storage', () => ({
    __esModule: true,
    default: { getItem: jest.fn().mockResolvedValue(null) },
}));

jest.mock('newrelic-react-native-agent', () => ({
    __esModule: true,
    default: { recordCustomEvent: jest.fn() },
}));

jest.mock('react-native-device-info', () => ({
    __esModule: true,
    default: {
        getModel: () => 'Pixel',
        getSystemVersion: () => '16',
        getVersion: () => '1.2.0',
        getBuildNumber: () => '42',
    },
}));

global.IS_REACT_ACT_ENVIRONMENT = true;

import React from 'react';
import TestRenderer from 'react-test-renderer';
import NewRelic from 'newrelic-react-native-agent';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
    recordNewRelicErrorEvent,
    setNewRelicUserContext,
    useRecordNewRelicQueryError,
} from '../NewRelicLogger';

function QueryErrorReporter({ error }) {
    useRecordNewRelicQueryError('RoleAllocation.useGetCreatedRolesOnPageQuery', error);
    return null;
}

describe('recordNewRelicErrorEvent', () => {
    beforeEach(() => {
        jest.clearAllMocks();
        setNewRelicUserContext(false);
        AsyncStorage.getItem.mockResolvedValue(null);
    });

    it('records sanitized exception messages and stack frames with app/device context', async () => {
        const error = new TypeError('Failed for user@example.com password=secret');
        error.stack = 'TypeError: Failed\n    at login (C:\\repo\\src\\LoginScreen.js:12:3)';
        setNewRelicUserContext(true);

        await recordNewRelicErrorEvent('LoginScreen.handleLogin', error);

        const [eventType, eventName, attributes] = NewRelic.recordCustomEvent.mock.calls[0];
        expect(eventType).toBe('ApplicationError');
        expect(eventName).toBe('LoginScreen.handleLogin');
        expect(attributes).toMatchObject({
            functionName: 'LoginScreen.handleLogin',
            errorName: 'TypeError',
            errorType: 'runtime_error',
            errorStatus: 'unknown',
            errorMessage: 'Failed for [redacted-email] password=[redacted]',
            errorStack: expect.stringContaining('[source]:12:3'),
            userContextPresent: true,
            deviceCategory: 'mobile',
            deviceModel: 'Pixel',
            osVersion: '16',
            appVersion: '1.2.0',
            appBuild: '42',
            platform: 'android',
        });
        expect(attributes.timestamp).toMatch(/^\d{4}-\d{2}-\d{2}T/);
        expect(attributes.errorStack).not.toContain('C:\\repo');
        expect(attributes).not.toHaveProperty('userdetails');
    });

    it('does not include response bodies in API error messages', async () => {
        const error = {
            status: 503,
            data: { message: 'Failure for user@example.com' },
        };

        await recordNewRelicErrorEvent('AttendanceScreen.handlePunch', error);

        const [, , attributes] = NewRelic.recordCustomEvent.mock.calls[0];
        expect(attributes).toMatchObject({
            errorType: 'api_error',
            errorStatus: 503,
            errorMessage: 'API request failed with HTTP status 503',
            errorStack: 'unavailable',
        });
        expect(JSON.stringify(attributes)).not.toContain('user@example.com');
    });

    it('redacts employee identifiers and coordinates from exception messages', async () => {
        const error = new Error(
            'Failure for employee name: Jordan, idcard: E12345 at coordinates 12.3456, -98.7654',
        );

        await recordNewRelicErrorEvent('OndutyScreen.handleSubmit', error);

        const [, , attributes] = NewRelic.recordCustomEvent.mock.calls[0];
        expect(attributes.errorMessage).not.toContain('Jordan');
        expect(attributes.errorMessage).not.toContain('E12345');
        expect(attributes.errorMessage).not.toContain('12.3456');
        expect(attributes.errorMessage).toContain('[redacted-coordinates]');
    });

    it('never reads or sends the serialized account object', async () => {
        AsyncStorage.getItem.mockImplementation(async key =>
            key === 'userName' ? '{"userName":"Jordan","Id":"E12345"}' : null,
        );

        await recordNewRelicErrorEvent('LoginScreen.handleLogin', new Error('Login failed'));

        expect(AsyncStorage.getItem).toHaveBeenCalledWith('firstlogged');
        expect(AsyncStorage.getItem).not.toHaveBeenCalledWith('userName');
        expect(NewRelic.recordCustomEvent.mock.calls[0][2]).not.toHaveProperty('userdetails');
    });

    it('reads and includes the validated first login timestamp from AsyncStorage', async () => {
        AsyncStorage.getItem.mockResolvedValue('2026-12-08T10:00:00.000Z');

        await recordNewRelicErrorEvent('LoginScreen.handleLogin', new Error('Login failed'));
        await recordNewRelicErrorEvent('LoginScreen.finalizeLogin', new Error('Notification setup failed'));

        expect(NewRelic.recordCustomEvent.mock.calls[0][2].firstlogged).toBe('2026-12-08T10:00:00.000Z');
        expect(NewRelic.recordCustomEvent.mock.calls[1][2].firstlogged).toBe('2026-12-08T10:00:00.000Z');
        expect(AsyncStorage.getItem).toHaveBeenCalledWith('firstlogged');
        expect(AsyncStorage.getItem).toHaveBeenCalledTimes(1);
    });

    it('records query errors through the hook when an error is present', async () => {
        const error = new Error('Query failed');

        await TestRenderer.act(async () => {
            TestRenderer.create(React.createElement(QueryErrorReporter, { error }));
            await new Promise(resolve => setImmediate(resolve));
        });

        expect(NewRelic.recordCustomEvent).toHaveBeenCalledWith(
            'ApplicationError',
            'RoleAllocation.useGetCreatedRolesOnPageQuery',
            expect.objectContaining({ functionName: 'RoleAllocation.useGetCreatedRolesOnPageQuery' }),
        );
    });
});
