import {
    comparePunches,
    filterAttendanceApprovalByTab,
    filterAttendanceApprovalItems,
    getAttendanceApprovalCounts,
    getPunchDirection,
    normalizeLatestPunchDirection,
} from '../attendanceApprovalUtils';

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
            selectedDate: new Date(2026, 11, 15),
            selectedEmployeeId: 'E1',
        });

        expect(filtered).toHaveLength(2);
        expect(getAttendanceApprovalCounts(filtered, new Date(2026, 11, 15, 12))).toEqual({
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
            selectedDate: new Date(2026, 11, 15),
            selectedEmployeeId: 'E1',
        });

        expect(getAttendanceApprovalCounts(filtered, new Date(2026, 11, 15, 12))).toEqual({
            all: 0,
            today: 0,
            punchedIn: 0,
            punchedOut: 0,
        });
    });
});
