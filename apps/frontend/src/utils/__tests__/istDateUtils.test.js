import {
    formatDateInIST,
    formatDateOnly,
    formatDateTimeInIST,
    getCurrentIstDatePickerValue,
    getCurrentIstDateString,
    getIstDatePickerValue,
} from '../istDateUtils';

describe('IST date utilities', () => {
    it('keeps picker dates as calendar dates and preserves date-only strings', () => {
        expect(formatDateOnly(getIstDatePickerValue('2026-12-24'))).toBe('2026-12-24');
        expect(formatDateOnly('2026-12-24')).toBe('2026-12-24');
    });

    it('converts instants to the correct IST calendar date at midnight', () => {
        expect(formatDateInIST('2026-12-24T18:29:59.999Z')).toBe('2026-12-24');
        expect(formatDateInIST('2026-12-24T18:30:00.000Z')).toBe('2026-12-25');
        expect(formatDateInIST('2026-12-31T18:30:00.000Z')).toBe('2027-01-01');
    });

    it('keeps timezone-less backend date-times in their supplied calendar date', () => {
        expect(formatDateInIST('2026-12-24T23:59:59')).toBe('2026-12-24');
        expect(formatDateTimeInIST('2026-02-30T12:00:00')).toBeNull();
        expect(formatDateTimeInIST('2026-12-24T25:00:00')).toBeNull();
    });

    it('formats instants as explicit IST timestamps without emitting UTC ISO values', () => {
        expect(formatDateTimeInIST(new Date('2026-12-24T18:30:00.123Z')))
            .toBe('2026-12-25T00:00:00.123+05:30');
        expect(formatDateTimeInIST('2026-12-24'))
            .toBe('2026-12-24T00:00:00.000+05:30');
        expect(formatDateTimeInIST('2026-12-24T23:00:00Z'))
            .toBe('2026-12-25T04:30:00.000+05:30');
        expect(formatDateTimeInIST('12/24/2026')).toBeNull();
    });

    it('derives the current IST date and date-picker value from the same instant', () => {
        const instant = new Date('2026-12-24T19:00:00.000Z');
        const pickerDate = getCurrentIstDatePickerValue(instant);

        expect(getCurrentIstDateString(instant)).toBe('2026-12-25');
        expect(formatDateOnly(pickerDate)).toBe('2026-12-25');
    });
});
