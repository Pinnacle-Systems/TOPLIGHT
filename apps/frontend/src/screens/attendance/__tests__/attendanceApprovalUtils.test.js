import {
    comparePunches,
    filterAttendanceApprovalByTab,
    filterAttendanceApprovalItems,
    getAttendanceApprovalCounts,
    getPunchDirection,
    normalizeLatestPunchDirection,
} from '../attendanceApprovalUtils';
import { getIstDatePickerValue } from '../../../utils/istDateUtils';

describe('attendance approval punch status', () => {
    it('uses valid INOUT values and falls back to PMNO only when needed', () => {
        expect(getPunchDirection({ inout: 1, pmno: 2 })).toBe(1);
        expect(getPunchDirection({ inout: null, pmno: 1 })).toBe(1);
        expect(getPunchDirection({ inout: null, pmno: 2 })).toBe(0);
        expect(getPunchDirection({ inout: null, pmno: 9 })).toBeNull();
        expect(getPunchDirection({ inout: 'invalid', pmno: null })).toBeNull();
    });

    it('does not classify a missing or invalid latest punch direction', () => {
        expect(normalizeLatestPunchDirection(1)).toBe(1);
        expect(normalizeLatestPunchDirection('0')).toBe(0);
        expect(normalizeLatestPunchDirection(null)).toBeNull();
        expect(normalizeLatestPunchDirection(2)).toBeNull();
    });

    it('sorts punches by actual time and resolves duplicate-time records by ID', () => {
        const punches = [
            { atttime: '08:00:00', unqid: '11' },
            { atttime: '08:00:00', unqid: '12' },
            { atttime: '18:30:00', unqid: '13' },
            { atttime: 'invalid', unqid: '14' },
        ];

        expect(punches.sort(comparePunches).map(punch => punch.unqid))
            .toEqual(['14', '11', '12', '13']);
    });

    it('uses the same employee, date, and search-filtered rows for table tabs and counts', () => {
        const rows = [
            { idcard: 'E1', empname: 'Alice Adams', dateStr: '2026-12-15', lastInout: 1 },
            { idcard: 'E1', empname: 'Alice Adams', dateStr: '2026-12-15', lastInout: null },
            { idcard: 'E1', empname: 'Alice Adams', dateStr: '2026-12-14', lastInout: 0 },
            { idcard: 'E2', empname: 'Bob Brown', dateStr: '2026-12-15', lastInout: 0 },
        ];
        const filtered = filterAttendanceApprovalItems(rows, {
            searchQuery: 'alice',
            selectedDate: getIstDatePickerValue('2026-12-15'),
            selectedEmployeeId: 'E1',
        });

        expect(filtered).toHaveLength(2);
        expect(getAttendanceApprovalCounts(filtered, new Date('2026-12-15T12:00:00+05:30'))).toEqual({
            all: 2,
            today: 2,
            punchedIn: 1,
            punchedOut: 0,
        });
        expect(filterAttendanceApprovalByTab(filtered, 'in')).toEqual([rows[0]]);
        expect(filterAttendanceApprovalByTab(filtered, 'out')).toEqual([]);
    });

    it('returns zero counts when no rows match the active filters', () => {
        const filtered = filterAttendanceApprovalItems([
            { idcard: 'E1', empname: 'Alice', dateStr: '2026-12-14', lastInout: 1 },
        ], {
            searchQuery: 'nobody',
            selectedDate: getIstDatePickerValue('2026-12-15'),
            selectedEmployeeId: 'E1',
        });

        expect(getAttendanceApprovalCounts(filtered, new Date('2026-12-15T12:00:00+05:30'))).toEqual({
            all: 0,
            today: 0,
            punchedIn: 0,
            punchedOut: 0,
        });
    });

    it('filters backend timestamps by their IST calendar date', () => {
        const rows = [
            { idcard: 'E1', dateStr: '2026-12-24T18:30:00.000Z', lastInout: 1 },
            { idcard: 'E2', dateStr: '2026-12-24T18:29:59.999Z', lastInout: 0 },
        ];
        const selectedDate = getIstDatePickerValue('2026-12-25');
        const now = new Date('2026-12-24T19:00:00.000Z');

        const filtered = filterAttendanceApprovalItems(rows, { selectedDate });

        expect(filtered).toEqual([rows[0]]);
        expect(filterAttendanceApprovalByTab(rows, 'today', now)).toEqual([rows[0]]);
        expect(getAttendanceApprovalCounts(rows, now).today).toBe(1);
    });
});
