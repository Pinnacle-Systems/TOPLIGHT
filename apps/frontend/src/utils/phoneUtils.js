import { Linking } from 'react-native';
import { showMessage } from 'react-native-flash-message';
import { recordNewRelicErrorEvent } from './NewRelicLogger';

/**
 * Sanitizes a phone string and opens the device dialer with consistent toast/error reporting.
 */
export async function callEmployeePhone({
    phone,
    logContext = 'callEmployeePhone',
    emptyDescription = 'No phone number available for this employee.',
} = {}) {
    const number = String(phone || '').replace(/[^\d+]/g, '');
    if (!number) {
        showMessage({
            message: 'Cannot start call',
            description: emptyDescription,
            type: 'warning',
        });
        return false;
    }

    try {
        await Linking.openURL(`tel:${number}`);
        return true;
    } catch (error) {
        recordNewRelicErrorEvent(logContext, error);
        showMessage({
            message: 'Unable to start a call',
            description: error?.message || 'Could not open phone dialer on this device.',
            type: 'danger',
        });
        return false;
    }
}
