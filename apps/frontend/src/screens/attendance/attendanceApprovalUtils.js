import moment from 'moment';
import {
    formatDateInIST,
    formatDateOnly,
    getCurrentIstDateString,
} from '../../utils/istDateUtils';

export const getPunchDirection = (punch) => {
    const rawInout = punch?.inout;
    if (rawInout !== null && rawInout !== undefined && String(rawInout).trim() !== '') {
        const inout = Number(rawInout);
        if (inout === 0 || inout === 1) return inout;
    }

    const pmno = Number(punch?.pmno);
    if (pmno === 1) return 1;
    if (pmno === 2) return 0;
    return null;
};

export const normalizeLatestPunchDirection = (value) => {
    if (value === null || value === undefined || String(value).trim() === '') return null;
    const direction = Number(value);
    return direction === 0 || direction === 1 ? direction : null;
};

export const parsePunchTime = (value) => {
    const match = String(value || '').trim().match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM)?$/i);
    if (!match) return null;

    let hours = Number(match[1]);
    const minutes = Number(match[2]);
    const seconds = Number(match[3] || 0);
    const meridiem = match[4]?.toUpperCase();
    if (meridiem) {
        if (hours < 1 || hours > 12) return null;
        hours = (hours % 12) + (meridiem === 'PM' ? 12 : 0);
    }
    if (hours > 23 || minutes > 59 || seconds > 59) return null;
    return (hours * 3600) + (minutes * 60) + seconds;
};

export const comparePunches = (a, b) => {
    const aTime = parsePunchTime(a?.atttime);
    const bTime = parsePunchTime(b?.atttime);
    if (aTime === null && bTime !== null) return -1;
    if (aTime !== null && bTime === null) return 1;
    if (aTime !== bTime) return (aTime || 0) - (bTime || 0);
    return String(a?.unqid || '').localeCompare(String(b?.unqid || ''), undefined, { numeric: true });
};

export const getAttendanceItemDate = (item) => (
    item?.dateStr || item?.attDateStr || item?.date ||
    item?.docdate || item?.docDate || item?.createdAt || ''
);

export const formatAttendanceDisplayDate = (date) => {
    if (!date) return 'Today';
    const dateString = formatDateInIST(date);
    const parsedDate = dateString ? moment(dateString, 'YYYY-MM-DD', true) : null;
    if (!parsedDate?.isValid()) return String(date);
    if (dateString === getCurrentIstDateString()) return `Today, ${parsedDate.format('DD MMM')}`;
    if (dateString === moment(getCurrentIstDateString(), 'YYYY-MM-DD').subtract(1, 'day').format('YYYY-MM-DD')) {
        return `Yesterday, ${parsedDate.format('DD MMM')}`;
    }
    return parsedDate.format('DD MMM YYYY');
};

export const filterAttendanceApprovalItems = (
    items,
    { searchQuery = '', selectedDate = null, selectedEmployeeId = null } = {},
) => {
    const search = String(searchQuery).trim().toLowerCase();
    const selectedDateString = selectedDate ? formatDateOnly(selectedDate) : null;

    return items.filter(item => {
        const employeeId = String(
            item?.idcard || item?.idCard || item?.IDCARD || item?.userId || '',
        ).trim();
        if (
            selectedEmployeeId &&
            selectedEmployeeId !== 'ALL' &&
            employeeId.toLowerCase() !== String(selectedEmployeeId).toLowerCase()
        ) {
            return false;
        }

        const rawDate = getAttendanceItemDate(item);
        const itemDateString = rawDate ? formatDateInIST(rawDate) : '';
        if (selectedDateString && itemDateString !== selectedDateString) return false;
        if (!search) return true;

        const empName = String(item?.empname || item?.empName || item?.userName || '').toLowerCase();
        const empId = employeeId.toLowerCase();
        const comp = String(item?.compcode || item?.COMPCODE || '').toLowerCase();
        const department = String(item?.deptname || item?.deptName || item?.DEPTNAME || '').trim().toLowerCase();
        const dateString = String(item?.dateStr || item?.attDateStr || '').toLowerCase();
        const formattedDate = rawDate ? formatAttendanceDisplayDate(rawDate).toLowerCase() : '';

        return (
            empName.includes(search) ||
            empId.includes(search) ||
            comp.includes(search) ||
            department.includes(search) ||
            dateString.includes(search) ||
            formattedDate.includes(search)
        );
    });
};

export const filterAttendanceApprovalByTab = (items, selectedTab = 'all', now = new Date()) => {
    const today = formatDateInIST(now);
    return items.filter(item => {
        const status = normalizeLatestPunchDirection(item?.lastInout);
        const department = String(item?.deptname || item?.deptName || item?.DEPTNAME || '').trim();
        const rawDate = getAttendanceItemDate(item);
        const isToday = Boolean(rawDate) && formatDateInIST(rawDate) === today;

        if (selectedTab === 'in') return status === 1;
        if (selectedTab === 'out') return status === 0;
        if (selectedTab === 'today') return isToday;
        if (selectedTab !== 'all' && department !== selectedTab) return false;
        return true;
    });
};

export const getAttendanceApprovalCounts = (items, now = new Date()) => {
    const today = formatDateInIST(now);
    return {
        all: items.length,
        today: items.filter(item => {
            const rawDate = getAttendanceItemDate(item);
            return Boolean(rawDate) && formatDateInIST(rawDate) === today;
        }).length,
        punchedIn: items.filter(item => normalizeLatestPunchDirection(item?.lastInout) === 1).length,
        punchedOut: items.filter(item => normalizeLatestPunchDirection(item?.lastInout) === 0).length,
    };
};
