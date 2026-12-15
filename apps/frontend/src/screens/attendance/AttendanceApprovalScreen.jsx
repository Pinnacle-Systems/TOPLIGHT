import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
    ActivityIndicator,
    FlatList,
    Linking,
    Modal,
    Platform,
    RefreshControl,
    StyleSheet,
    Text,
    TextInput,
    TouchableOpacity,
    TouchableWithoutFeedback,
    View,
} from 'react-native';
import moment from 'moment';
import MaterialCommunityIcons from 'react-native-vector-icons/MaterialCommunityIcons';
import { useSelector } from 'react-redux';
import { showMessage } from 'react-native-flash-message';
import { Dropdown } from 'react-native-element-dropdown';
import DateTimePicker from '@react-native-community/datetimepicker';
import { useGetEmployeeIdsWithAttQuery } from '../../store/api/userApi';
import { useGetAttendanceApprovalListQuery, useRequestAttendance_ApprovalMutation } from '../../store/api/attendanceApi';
import { useAppTheme } from '../../theme';
import SwipeableCard from '../../components/common/SwipeableCard';
import socket from '../../utils/Socket';
import {
    recordNewRelicErrorEvent,
    setNewRelicUserContext,
} from '../../utils/NewRelicLogger';
import {
    comparePunches,
    filterAttendanceApprovalByTab,
    filterAttendanceApprovalItems,
    formatAttendanceDisplayDate,
    getAttendanceApprovalCounts,
    getPunchDirection,
    normalizeLatestPunchDirection,
    parsePunchTime,
} from './attendanceApprovalUtils';

const formatTimeIST = (val) => {
    if (!val || val === '--:--' || val === '-' || val === 'null' || val === 'undefined') return '--:--';
    const str = String(val).trim();
    if (/am|pm/i.test(str)) return str.toUpperCase();
    const parts = str.split(':');
    if (parts.length >= 2) {
        let h = parseInt(parts[0], 10);
        const m = String(parts[1]).padStart(2, '0');
        if (isNaN(h)) return str;
        const ampm = h >= 12 ? 'PM' : 'AM';
        h = h % 12;
        if (h === 0) h = 12;
        return `${String(h).padStart(2, '0')}:${m} ${ampm}`;
    }
    const parsed = moment(str, [
        'HH:mm:ss',
        'HH:mm',
        'H:m:s',
        'H:m',
        'YYYY-MM-DD HH:mm:ss',
        'YYYY-MM-DDTHH:mm:ss',
        moment.ISO_8601,
    ]);
    if (parsed.isValid()) {
        return parsed.format('hh:mm A');
    }
    return str;
};

const formatHumanDuration = (val, totalPunches = 1) => {
    if (!val || val === '--:--' || val === '-' || val === 'null' || val === 'undefined') {
        return totalPunches === 0 ? '--' : '0m';
    }
    let totalSec = 0;
    if (typeof val === 'number') {
        totalSec = val;
    } else if (typeof val === 'string') {
        const trimmed = val.trim();
        if (/[hm]/i.test(trimmed) && !trimmed.includes(':')) return trimmed;
        const parts = trimmed.split(':').map(Number);
        if (parts.length === 3) {
            totalSec = (parts[0] || 0) * 3600 + (parts[1] || 0) * 60 + (parts[2] || 0);
        } else if (parts.length === 2) {
            totalSec = (parts[0] || 0) * 3600 + (parts[1] || 0) * 60;
        } else {
            const num = Number(trimmed);
            if (!isNaN(num)) totalSec = num;
        }
    }
    if (totalSec <= 0) return totalPunches === 0 ? '--' : '0m';
    const h = Math.floor(totalSec / 3600);
    const m = Math.floor((totalSec % 3600) / 60);
    const s = totalSec % 60;
    if (h > 0 && m > 0) return `${h}h ${m}m`;
    if (h > 0 && m === 0) return `${h}h 0m`;
    if (m > 0) return `${m}m`;
    return `${s}s`;
};

const displayTime = (val) => formatTimeIST(val);

// ── Attendance Item Card ────────────────────────────────────────────────────
function AttendanceCard({
    item,
    isBusy,
    onApprove,
    onReject,
    onCall,
    styles,
    theme,
}) {
    const [expanded, setExpanded] = useState(false);

    const employeeName =
        item?.empname ||
        item?.empName ||
        item?.userName ||
        item?.username ||
        item?.userdata?.username ||
        item?.userdata?.userName ||
        'Employee';

    const employeeId =
        item?.idcard ||
        item?.idCard ||
        item?.IDCARD ||
        item?.userId ||
        '—';

    const deptName = item?.deptname || item?.deptName || item?.DEPTNAME || '';
    const compCode = item?.compcode || item?.compCode || item?.COMPCODE || '';
    const punches = Array.isArray(item?.punches) ? item.punches : [];
    const lastInout = item?.lastInout == null ? null : String(item.lastInout);
    const isPunchedIn = lastInout === '1';
    const isPunchedOut = lastInout === '0';

    const statusText = isPunchedIn
        ? 'PUNCHED IN'
        : isPunchedOut
            ? 'PUNCHED OUT'
            : punches.length > 0 ? 'NO VALID PUNCH' : 'NO PUNCHES';

    const statusBg = isPunchedIn
        ? theme.colors.successSoft
        : isPunchedOut
            ? theme.colors.warningSoft
            : theme.colors.surfaceSunken;

    const statusColor = isPunchedIn
        ? theme.colors.success
        : isPunchedOut
            ? theme.colors.warning
            : theme.colors.textMuted;

    const totalPunches = Number(item?.totalPunches ?? punches.length);
    const punchIn = formatTimeIST(item?.punchIn || item?.PUNCHIN || item?.inTime);
    const punchOut = formatTimeIST(item?.punchOut || item?.PUNCHOUT || item?.outTime);
    const totalTime = formatHumanDuration(item?.totalTimeFormatted || '00:00', totalPunches);
    const phone = item?.phone || item?.mobile || item?.userdata?.phone || item?.userdata?.mobile;
    const displayDate = formatAttendanceDisplayDate(
        item?.dateStr || item?.attDateStr || item?.date || item?.docdate || item?.docDate || item?.createdAt
    );

    return (
        <SwipeableCard
            disabled={isBusy}
            onSwipeRight={onApprove}
            onSwipeLeft={onReject}
        >
            <View style={styles.card}>
                {/* 1. Header: Avatar + Employee Name + ID + Department + Date + Status Badge */}
                <View style={styles.cardHeader}>
                    <View style={styles.avatar}>
                        <MaterialCommunityIcons name="account" size={18} color={theme.colors.brandContrast} />
                    </View>
                    <View style={styles.headerInfo}>
                        <Text style={styles.employeeName} numberOfLines={1}>{employeeName}</Text>
                        <View style={styles.subInfoRow}>
                            <Text style={styles.employeeId}>
                                {employeeId}{compCode ? ` · ${compCode}` : ''}
                            </Text>
                            <View style={styles.dateBadge}>
                                <MaterialCommunityIcons name="calendar-clock" size={12} color={theme.colors.brand} />
                                <Text style={styles.dateBadgeText}>{displayDate}</Text>
                            </View>
                        </View>
                    </View>

                    <View style={[styles.statusBadge, { backgroundColor: statusBg }]}>
                        <View style={[styles.statusDot, { backgroundColor: statusColor }]} />
                        <Text style={[styles.statusText, { color: statusColor }]}>{statusText}</Text>
                    </View>
                </View>

                {/* 2. Compact Metrics Grid: In, Out, Total Worked, Punches */}
                <View style={styles.infoGrid}>
                    <View style={styles.gridRow}>
                        <View style={styles.gridCol}>
                            <MaterialCommunityIcons name="clock-in" size={15} color={theme.colors.success} />
                            <Text style={styles.gridLabel}>In:</Text>
                            <Text style={styles.gridValue} numberOfLines={1}>{punchIn}</Text>
                        </View>
                        <View style={styles.gridCol}>
                            <MaterialCommunityIcons name="clock-out" size={15} color={theme.colors.danger} />
                            <Text style={styles.gridLabel}>Out:</Text>
                            <Text style={styles.gridValue} numberOfLines={1}>{punchOut}</Text>
                        </View>
                    </View>

                    <View style={styles.gridRow}>
                        <View style={styles.gridCol}>
                            <MaterialCommunityIcons name="timer-outline" size={15} color={theme.colors.brand} />
                            <Text style={styles.gridLabel}>Worked:</Text>
                            <Text style={styles.durationText} numberOfLines={1}>{totalTime}</Text>
                        </View>
                    </View>

                    {/* Expandable Punches Breakdown */}
                    {punches.length > 0 && (
                        <TouchableOpacity
                            style={styles.expandHeader}
                            onPress={() => setExpanded(!expanded)}
                            activeOpacity={0.7}
                        >
                            <Text style={styles.expandHeaderText}>
                                {expanded ? 'Hide Punch Log' : `View Punch Log (${punches.length})`}
                            </Text>
                            <MaterialCommunityIcons
                                name={expanded ? 'chevron-up' : 'chevron-down'}
                                size={16}
                                color={theme.colors.brand}
                            />
                        </TouchableOpacity>
                    )}

                    {expanded && punches.length > 0 && (
                        <View style={styles.punchesContainer}>
                            {punches.map((p, idx) => {
                                const direction = getPunchDirection(p);
                                const isPunchIn = direction === 1;
                                const isPunchOut = direction === 0;
                                const punchColor = isPunchIn
                                    ? theme.colors.success
                                    : isPunchOut ? theme.colors.danger : theme.colors.textMuted;
                                return (
                                    <View key={idx} style={styles.punchItem}>
                                        <View style={styles.punchTypeWrap}>
                                            <MaterialCommunityIcons
                                                name={isPunchIn ? 'login' : isPunchOut ? 'logout' : 'help-circle-outline'}
                                                size={13}
                                                color={punchColor}
                                            />
                                            <Text
                                                style={[
                                                    styles.punchTypeText,
                                                    { color: punchColor },
                                                ]}
                                            >
                                                {isPunchIn ? 'IN' : isPunchOut ? 'OUT' : 'UNKNOWN'}
                                            </Text>
                                        </View>
                                        <Text style={styles.punchTimeText}>{formatTimeIST(p?.atttime)}</Text>
                                    </View>
                                );
                            })}
                        </View>
                    )}
                </View>

                {/* 3. Action Bar: Approve, Reject, Call */}
                <View style={styles.actionBar}>
                    <TouchableOpacity
                        style={[styles.btnApprove, isBusy && styles.btnDisabled]}
                        onPress={onApprove}
                        disabled={isBusy}
                        activeOpacity={0.85}
                    >
                        {isBusy ? (
                            <ActivityIndicator size="small" color="#FFFFFF" />
                        ) : (
                            <>
                                <MaterialCommunityIcons name="check" size={16} color="#FFFFFF" />
                                <Text style={styles.btnApproveText}>Approve</Text>
                            </>
                        )}
                    </TouchableOpacity>

                    <TouchableOpacity
                        style={[styles.btnReject, isBusy && styles.btnDisabled]}
                        onPress={onReject}
                        disabled={isBusy}
                        activeOpacity={0.85}
                    >
                        <MaterialCommunityIcons name="close" size={16} color="#FFFFFF" />
                        <Text style={styles.btnRejectText}>Reject</Text>
                    </TouchableOpacity>

                    {!!phone && (
                        <TouchableOpacity
                            style={styles.btnIcon}
                            onPress={onCall}
                            activeOpacity={0.7}
                            accessibilityLabel="Call employee"
                        >
                            <MaterialCommunityIcons name="phone-outline" size={18} color={theme.colors.success} />
                        </TouchableOpacity>
                    )}
                </View>
            </View>
        </SwipeableCard>
    );
}

// ── Main Attendance Approval Screen ─────────────────────────────────────────
export default function AttendanceApprovalScreen({ navigation }) {
    const user = useSelector(state => state?.UserDetails);
    const { theme } = useAppTheme();
    const styles = useMemo(() => createStyles(theme), [theme]);

    const [searchQuery, setSearchQuery] = useState('');
    const [selectedTab, setSelectedTab] = useState('all'); // 'all' | 'in' | 'out' | deptName
    const [selectedDate, setSelectedDate] = useState(null);
    const [showDatePicker, setShowDatePicker] = useState(false);
    const [selectedEmployeeId, setSelectedEmployeeId] = useState(null);
    const [isEmployeeDropdownFocus, setIsEmployeeDropdownFocus] = useState(false);
    const [processingId, setProcessingId] = useState(null);

    // Reject Modal state
    const [rejectModalVisible, setRejectModalVisible] = useState(false);
    const [rejectTargetItem, setRejectTargetItem] = useState(null);
    const [rejectReason, setRejectReason] = useState('');
    const [rejectReasonError, setRejectReasonError] = useState(false);

    const userIdcard = user?.IDCARD || user?.UserId || user?.Id;

    useEffect(() => {
        setNewRelicUserContext(Boolean(userIdcard));
    }, [userIdcard]);

    const approvalListRequesterId = String(userIdcard || '');
    const approvalListCompanyCode = String(user?.GCOMPCODE || '').trim().toUpperCase();
    const approvalListQueryArgs = {
        requesterId: approvalListRequesterId,
        compCode: approvalListCompanyCode,
    };

    const {
        currentData: attendanceApprovalData,
        isFetching,
        isLoading,
        isUninitialized,
        isError: approvalListHasError,
        error: approvalListError,
        refetch,
    } = useGetAttendanceApprovalListQuery(approvalListQueryArgs, {
        refetchOnMountOrArgChange: true,
        skip: !approvalListRequesterId || !approvalListCompanyCode,
    });

    useEffect(() => {
        setSelectedEmployeeId(null);
        setSelectedDate(null);
        setSearchQuery('');
    }, [approvalListRequesterId, approvalListCompanyCode]);

    const [updateAttendanceApproval, { isLoading: isApprovalSubmitting }] = useRequestAttendance_ApprovalMutation();

    const {
        data: employeeAttendanceData,
        isError: employeeAttendanceHasError,
        error: employeeAttendanceError,
    } = useGetEmployeeIdsWithAttQuery(
        { hod: userIdcard, hr: userIdcard },
        { skip: !userIdcard }
    );

    useEffect(() => {
        if (!approvalListHasError) return;

        recordNewRelicErrorEvent(
            'AttendanceApprovalScreen.useGetAttendanceApprovalListQuery',
            approvalListError,
        );
    }, [approvalListHasError, approvalListError, userIdcard]);

    useEffect(() => {
        if (!employeeAttendanceHasError) return;

        recordNewRelicErrorEvent(
            'AttendanceApprovalScreen.useGetEmployeeIdsWithAttQuery',
            employeeAttendanceError,
        );
    }, [employeeAttendanceHasError, employeeAttendanceError, userIdcard]);

    const attendanceApprovalRecords = useMemo(() => (
        !isUninitialized && !isFetching && !approvalListHasError &&
        attendanceApprovalData?.status === 1 && Array.isArray(attendanceApprovalData?.data)
            ? attendanceApprovalData.data
            : []
    ), [attendanceApprovalData, isFetching, isUninitialized, approvalListHasError]);

    // Consolidate only the authorized approval-list response by employee and date.
    const consolidatedList = useMemo(() => {
        const grouped = {};
        attendanceApprovalRecords.forEach(item => {
            if (!item) return;
            const empId = String(item.idcard || item.idCard || item.IDCARD || item.userId || '').trim();
            if (!empId) return;

            // Normalize date to YYYY-MM-DD
            const rawDate = item.dateStr || item.attDateStr || item.date || item.docdate || item.docDate || item.createdAt;
            const dateStr = rawDate ? moment(rawDate).format('YYYY-MM-DD') : moment().format('YYYY-MM-DD');
            const groupKey = `${empId}_${dateStr}`;

            if (!grouped[groupKey]) {
                grouped[groupKey] = {
                    ...item,
                    id: item.id || `ATT-${empId}-${dateStr}`,
                    docid: item.docid || item.docId || `ATT-${empId}-${dateStr}`,
                    idcard: empId,
                    idCard: empId,
                    dateStr: dateStr,
                    attDateStr: dateStr,
                    docdate: item.docdate || dateStr,
                    punches: Array.isArray(item.punches) ? [...item.punches] : [],
                };
            } else {
                // Merge punches if any
                const existingPunches = grouped[groupKey].punches || [];
                const newPunches = Array.isArray(item.punches) ? item.punches : [];
                const getPunchKey = punch => {
                    const unqid = String(punch?.unqid || '').trim();
                    if (unqid) return `id:${unqid}`;
                    return `punch:${punch?.atttime || ''}_${getPunchDirection(punch)}`;
                };
                const seenPunch = new Set(existingPunches.map(getPunchKey));
                newPunches.forEach(p => {
                    const pk = getPunchKey(p);
                    if (!seenPunch.has(pk)) {
                        seenPunch.add(pk);
                        existingPunches.push(p);
                    }
                });
                grouped[groupKey].punches = existingPunches;
            }
        });

        // Helper: sum all IN->OUT punch pair durations
        const calcWorkedFromPunches = (sortedPunches) => {
            let totalSec = 0;
            let lastIn = null;
            for (const p of sortedPunches) {
                const direction = getPunchDirection(p);
                const isIn = direction === 1;
                const isOut = direction === 0;
                const tSec = parsePunchTime(p.atttime);
                if (tSec === null) continue;
                if (isIn) {
                    lastIn = tSec;
                } else if (isOut && lastIn !== null) {
                    const diff = tSec - lastIn;
                    if (diff > 0) totalSec += diff;
                    lastIn = null;
                }
            }
            return totalSec;
        };

        const list = Object.values(grouped).map(item => {
            const punches = item.punches || [];
            punches.sort(comparePunches);

            const firstIn = punches.find(p => getPunchDirection(p) === 1);
            const lastOut = [...punches].reverse().find(p => getPunchDirection(p) === 0);

            if (firstIn && (!item.punchIn || item.punchIn === '--:--')) item.punchIn = firstIn.atttime;
            if (!firstIn && (!item.punchIn || item.punchIn === '--:--')) item.punchIn = '--:--';
            if (lastOut && (!item.punchOut || item.punchOut === '--:--')) item.punchOut = lastOut.atttime;
            if (!lastOut && (!item.punchOut || item.punchOut === '--:--')) item.punchOut = '--:--';
            item.lastInout = normalizeLatestPunchDirection(item.latestInout);
            item.totalPunches = punches.length;

            // Calculate worked hours from IN->OUT pairs (not first-punch to last-punch)
            const workedSec = calcWorkedFromPunches(punches);
            const wH = Math.floor(workedSec / 3600);
            const wM = Math.floor((workedSec % 3600) / 60);
            const wS = workedSec % 60;
            item.totalTimeFormatted = `${String(wH).padStart(2, '0')}:${String(wM).padStart(2, '0')}:${String(wS).padStart(2, '0')}`;

            return item;
        });

        // Sort by date DESC, then employee name / id
        list.sort((a, b) => {
            const dA = a.dateStr || a.attDateStr || '';
            const dB = b.dateStr || b.attDateStr || '';
            if (dA !== dB) return dB.localeCompare(dA);
            return String(a.empname || a.idcard).localeCompare(String(b.empname || b.idcard));
        });

        return list;
    }, [attendanceApprovalRecords]);

    const pendingList = consolidatedList;

    // Unique departments for filter chips
    const departments = useMemo(() => {
        const set = new Set();
        pendingList.forEach(item => {
            const d = item?.deptname || item?.deptName || item?.DEPTNAME;
            if (d && String(d).trim()) set.add(String(d).trim());
        });
        return Array.from(set);
    }, [pendingList]);

    // Unique employees for employee filter dropdown
    const employeeOptions = useMemo(() => {
        const map = new Map();
        pendingList.forEach(item => {
            const id = String(item?.idcard || item?.idCard || item?.IDCARD || item?.userId || '').trim();
            const name = item?.empname || item?.empName || item?.userName || item?.username || id;
            const dept = item?.deptname || item?.deptName || item?.DEPTNAME || '';
            const comp = item?.compcode || item?.COMPCODE || '';
            if (id && !map.has(id.toUpperCase())) {
                map.set(id.toUpperCase(), {
                    label: `${name} (${id})`,
                    value: id,
                    name,
                    id,
                    dept,
                    comp,
                });
            }
        });

        if (Array.isArray(employeeAttendanceData?.data)) {
            employeeAttendanceData.data.forEach(item => {
                const id = String(item?.idcard || item?.idCard || item?.IDCARD || '').trim();
                const name = item?.empname || item?.empName || item?.username || id;
                const comp = item?.compcode || item?.COMPCODE || '';
                if (id && !map.has(id.toUpperCase())) {
                    map.set(id.toUpperCase(), {
                        label: `${name} (${id})`,
                        value: id,
                        name,
                        id,
                        comp,
                    });
                }
            });
        }

        const list = Array.from(map.values()).sort((a, b) => a.name.localeCompare(b.name));
        return [
            { label: 'All Employees', value: 'ALL', isAll: true },
            ...list,
        ];
    }, [pendingList, employeeAttendanceData?.data]);

    // Table and summary counts share this employee/date/search-filtered dataset.
    const filteredBySelection = useMemo(
        () => filterAttendanceApprovalItems(pendingList, {
            searchQuery,
            selectedDate,
            selectedEmployeeId,
        }),
        [pendingList, searchQuery, selectedDate, selectedEmployeeId],
    );

    const summaryCounts = useMemo(() => {
        if (isUninitialized || isFetching || approvalListHasError) return null;
        return getAttendanceApprovalCounts(filteredBySelection);
    }, [filteredBySelection, isFetching, isUninitialized, approvalListHasError]);

    // The table adds its active status tab to the same filtered dataset used by counts.
    const filteredList = useMemo(() => {
        return filterAttendanceApprovalByTab(filteredBySelection, selectedTab);
    }, [filteredBySelection, selectedTab]);

    // Handle Approve Action (Updates APPROVAL_STATUS in PSSATT)
    const handleApprove = useCallback(async (item) => {
        const idKey = String(item?.id || item?.idcard || item?.docid || '').trim();
        if (!idKey) return;

        setProcessingId(idKey);
        try {
            const punchUnqids = (item?.punches || []).map(p => p.unqid).filter(Boolean);
            const approverIdcard = String(user?.IDCARD || user?.UserId || user?.idCard || user?.Id || '').trim();
            await updateAttendanceApproval({
                idcard: item?.idcard || item?.idCard,
                attdate: item?.dateStr || item?.attDateStr || item?.docdate,
                unqids: punchUnqids,
                approval: 'approved',
                approvedBy: approverIdcard || user?.userName || 'Approver',
                compcode: user?.GCOMPCODE || item?.compcode,
            }).unwrap();

            const empName = item?.empname || item?.empName || item?.idcard || 'Employee';
            showMessage({
                message: 'Attendance Approved',
                description: `Attendance record approved for ${empName}`,
                type: 'success',
                backgroundColor: theme.colors.success,
                color: '#FFFFFF',
                icon: { icon: 'success', position: 'left' },
                duration: 3500,
            });

            // Emit socket if available
            try {
                socket.emit('Attendance_Approval_Response', {
                    Idcard: item?.idcard,
                    compcode: user?.GCOMPCODE,
                    status: 'approved',
                    approved: true,
                });
            } catch (err) {
                recordNewRelicErrorEvent('AttendanceApprovalScreen.handleApprove.socketEmit', err);
                console.warn('[AttendanceApprovalScreen] Socket emit error:', err);
            }
        } catch (err) {
            recordNewRelicErrorEvent('AttendanceApprovalScreen.handleApprove', err);
            console.error('[AttendanceApprovalScreen] Approve error:', err);
            showMessage({
                message: 'Approval Failed',
                description: err?.data?.message || err?.message || 'Could not update approval status.',
                type: 'danger',
            });
        } finally {
            setProcessingId(null);
        }
    }, [theme, user, updateAttendanceApproval]);

    // Open Reject Modal
    const handleOpenRejectModal = useCallback((item) => {
        setRejectTargetItem(item);
        setRejectReason('');
        setRejectReasonError(false);
        setRejectModalVisible(true);
    }, []);

    // Confirm Rejection (Updates APPROVAL_STATUS and REJECTED_REASON in PSSATT)
    const handleConfirmReject = useCallback(async () => {
        if (!rejectTargetItem) return;
        if (!rejectReason.trim()) { setRejectReasonError(true); return; }
        setRejectReasonError(false);
        const idKey = String(rejectTargetItem?.id || rejectTargetItem?.idcard || rejectTargetItem?.docid || '').trim();
        if (!idKey) return;

        const empName = rejectTargetItem?.empname || rejectTargetItem?.empName || rejectTargetItem?.idcard || 'Employee';
        setRejectModalVisible(false);
        setProcessingId(idKey);

        try {
            const punchUnqids = (rejectTargetItem?.punches || []).map(p => p.unqid).filter(Boolean);
            const rejecterIdcard = String(user?.IDCARD || user?.UserId || user?.idCard || user?.Id || '').trim();
            await updateAttendanceApproval({
                idcard: rejectTargetItem?.idcard || rejectTargetItem?.idCard,
                attdate: rejectTargetItem?.dateStr || rejectTargetItem?.attDateStr || rejectTargetItem?.docdate,
                unqids: punchUnqids,
                approval: 'rejected',
                rejectBy: rejecterIdcard || user?.userName || 'Approver',
                rejectRemark: rejectReason || 'Rejected by supervisor',
                compcode: user?.GCOMPCODE || rejectTargetItem?.compcode,
            }).unwrap();

            showMessage({
                message: 'Attendance Rejected',
                description: `Attendance record rejected for ${empName}${rejectReason ? `: ${rejectReason}` : ''}`,
                type: 'danger',
                backgroundColor: theme.colors.danger,
                color: '#FFFFFF',
                icon: { icon: 'danger', position: 'left' },
                duration: 3500,
            });

            // Emit socket if available
            try {
                socket.emit('Attendance_Approval_Response', {
                    Idcard: rejectTargetItem?.idcard,
                    compcode: user?.GCOMPCODE,
                    status: 'rejected',
                    approved: false,
                    reason: rejectReason,
                });
            } catch (err) {
                recordNewRelicErrorEvent('AttendanceApprovalScreen.handleConfirmReject.socketEmit', err);
                console.warn('[AttendanceApprovalScreen] Socket emit error:', err);
            }
        } catch (err) {
            recordNewRelicErrorEvent('AttendanceApprovalScreen.handleConfirmReject', err);
            console.error('[AttendanceApprovalScreen] Reject error:', err);
            showMessage({
                message: 'Rejection Failed',
                description: err?.data?.message || err?.message || 'Could not update rejection status.',
                type: 'danger',
            });
        } finally {
            setProcessingId(null);
            setRejectTargetItem(null);
            setRejectReason('');
        }
    }, [rejectTargetItem, rejectReason, theme, user, updateAttendanceApproval]);

    // Handle Phone Call
    const handleCall = useCallback((phone) => {
        if (!phone) return;
        Linking.openURL(`tel:${phone}`).catch((error) => {
            recordNewRelicErrorEvent('AttendanceApprovalScreen.handleCall', error);
            showMessage({
                message: 'Unable to Call',
                description: 'Could not open phone dialer on this device.',
                type: 'warning',
            });
        });
    }, [userIdcard]);

    const renderItem = ({ item }) => {
        const idKey = String(item?.id || item?.idcard || item?.docid || '').trim();
        const isBusy = processingId === idKey;
        const phone = item?.phone || item?.mobile || item?.userdata?.phone || item?.userdata?.mobile;

        return (
            <AttendanceCard
                item={item}
                isBusy={isBusy}
                onApprove={() => handleApprove(item)}
                onReject={() => handleOpenRejectModal(item)}
                onCall={() => handleCall(phone)}
                styles={styles}
                theme={theme}
            />
        );
    };

    return (
        <View style={styles.container}>
            {/* 1. Header Bar */}
            <View style={styles.header}>
                <TouchableOpacity
                    style={styles.backBtn}
                    onPress={() => navigation.goBack()}
                    activeOpacity={0.7}
                    accessibilityLabel="Go back"
                >
                    <MaterialCommunityIcons name="arrow-left" size={20} color={theme.colors.text} />
                </TouchableOpacity>
                <View style={styles.headerIcon}>
                    <MaterialCommunityIcons name="fingerprint" size={20} color={theme.colors.brand} />
                </View>
                <View style={styles.headerText}>
                    <Text style={styles.title}>Attendance Approval</Text>
                    <Text style={styles.subtitle}>
                        {summaryCounts ? summaryCounts.all : '...'} {summaryCounts?.all === 1 ? 'record' : 'records'} pending · Swipe right to approve
                    </Text>
                </View>
                <TouchableOpacity
                    style={styles.refreshBtn}
                    onPress={() => {
                        refetch?.();
                    }}
                    activeOpacity={0.7}
                    accessibilityLabel="Refresh"
                >
                    <MaterialCommunityIcons name="refresh" size={20} color={theme.colors.brand} />
                </TouchableOpacity>
            </View>

            {/* 2. Search & Filter Bar */}
            <View style={styles.filterSection}>
                <View style={styles.searchBox}>
                    <MaterialCommunityIcons
                        name="magnify"
                        size={18}
                        color={theme.colors.textMuted}
                        style={styles.searchIcon}
                    />
                    <TextInput
                        style={styles.searchInput}
                        placeholder="Search name, ID, date..."
                        placeholderTextColor={theme.colors.textMuted}
                        value={searchQuery}
                        onChangeText={setSearchQuery}
                        clearButtonMode="while-editing"
                    />
                    {!!searchQuery && (
                        <TouchableOpacity onPress={() => setSearchQuery('')} style={styles.clearBtn}>
                            <MaterialCommunityIcons name="close-circle" size={16} color={theme.colors.textMuted} />
                        </TouchableOpacity>
                    )}
                </View>

                {/* Date & Employee Filter Controls */}
                <View style={styles.filterControlsRow}>
                    {/* Employee Dropdown */}
                    <View style={styles.filterCol}>
                        <Dropdown
                            style={[
                                styles.dropdownControl,
                                isEmployeeDropdownFocus && styles.dropdownControlFocus,
                                selectedEmployeeId && styles.dropdownControlActive,
                            ]}
                            placeholderStyle={styles.dropdownPlaceholder}
                            selectedTextStyle={styles.dropdownSelectedText}
                            inputSearchStyle={styles.dropdownSearchInput}
                            data={employeeOptions}
                            search
                            maxHeight={300}
                            labelField="label"
                            valueField="value"
                            placeholder="All Employees"
                            searchPlaceholder="Search employee..."
                            value={selectedEmployeeId || 'ALL'}
                            onFocus={() => setIsEmployeeDropdownFocus(true)}
                            onBlur={() => setIsEmployeeDropdownFocus(false)}
                            onChange={item => {
                                setSelectedEmployeeId(item.isAll ? null : item.value);
                                setIsEmployeeDropdownFocus(false);
                            }}
                            renderLeftIcon={() => (
                                <MaterialCommunityIcons
                                    name={selectedEmployeeId ? "account-check" : "account-outline"}
                                    size={16}
                                    color={selectedEmployeeId ? theme.colors.brand : theme.colors.textMuted}
                                    style={{ marginRight: 6 }}
                                />
                            )}
                            renderRightIcon={() => (
                                selectedEmployeeId ? (
                                    <TouchableOpacity
                                        onPress={() => setSelectedEmployeeId(null)}
                                        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                                    >
                                        <MaterialCommunityIcons name="close-circle" size={15} color={theme.colors.textMuted} />
                                    </TouchableOpacity>
                                ) : (
                                    <MaterialCommunityIcons name="chevron-down" size={16} color={theme.colors.textMuted} />
                                )
                            )}
                        />
                    </View>

                    {/* Date Picker Button */}
                    <View style={styles.filterCol}>
                        <TouchableOpacity
                            style={[styles.datePickerBtn, selectedDate && styles.datePickerBtnActive]}
                            onPress={() => setShowDatePicker(true)}
                            activeOpacity={0.7}
                        >
                            <MaterialCommunityIcons
                                name="calendar-month-outline"
                                size={16}
                                color={selectedDate ? theme.colors.brand : theme.colors.textMuted}
                            />
                            <Text
                                style={[styles.datePickerText, selectedDate && styles.datePickerTextActive]}
                                numberOfLines={1}
                            >
                                {selectedDate ? moment(selectedDate).format('DD MMM YYYY') : 'All Dates'}
                            </Text>
                            {selectedDate ? (
                                <TouchableOpacity
                                    onPress={(e) => {
                                        e.stopPropagation?.();
                                        setSelectedDate(null);
                                    }}
                                    hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                                >
                                    <MaterialCommunityIcons name="close-circle" size={15} color={theme.colors.textMuted} />
                                </TouchableOpacity>
                            ) : (
                                <MaterialCommunityIcons name="chevron-down" size={16} color={theme.colors.textMuted} />
                            )}
                        </TouchableOpacity>
                    </View>
                </View>

                {showDatePicker && (
                    <DateTimePicker
                        value={selectedDate || new Date()}
                        mode="date"
                        display={Platform.OS === 'ios' ? 'spinner' : 'default'}
                        onChange={(event, date) => {
                            setShowDatePicker(false);
                            if (event?.type === 'set' && date) {
                                setSelectedDate(date);
                            }
                        }}
                    />
                )}

                {/* Filter Chips */}
                <View style={styles.filterChipsRow}>
                    {(selectedDate || selectedEmployeeId || searchQuery) && (
                        <TouchableOpacity
                            style={[styles.chip, styles.chipReset]}
                            onPress={() => {
                                setSelectedDate(null);
                                setSelectedEmployeeId(null);
                                setSearchQuery('');
                            }}
                            activeOpacity={0.7}
                        >
                            <MaterialCommunityIcons name="filter-remove-outline" size={12} color={theme.colors.danger} style={{ marginRight: 3 }} />
                            <Text style={[styles.chipText, { color: theme.colors.danger }]}>Clear Filters</Text>
                        </TouchableOpacity>
                    )}
                    <TouchableOpacity
                        style={[styles.chip, selectedTab === 'all' && styles.chipActive]}
                        onPress={() => setSelectedTab('all')}
                        activeOpacity={0.7}
                    >
                        <Text style={[styles.chipText, selectedTab === 'all' && styles.chipTextActive]}>
                            All ({summaryCounts ? summaryCounts.all : '...'})
                        </Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                        style={[styles.chip, selectedTab === 'today' && styles.chipActive]}
                        onPress={() => setSelectedTab('today')}
                        activeOpacity={0.7}
                    >
                        <Text style={[styles.chipText, selectedTab === 'today' && styles.chipTextActive]}>
                            Today ({summaryCounts ? summaryCounts.today : '...'})
                        </Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                        style={[styles.chip, selectedTab === 'in' && styles.chipActive]}
                        onPress={() => setSelectedTab('in')}
                        activeOpacity={0.7}
                    >
                        <Text style={[styles.chipText, selectedTab === 'in' && styles.chipTextActive]}>
                            Punched In ({summaryCounts ? summaryCounts.punchedIn : '...'})
                        </Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                        style={[styles.chip, selectedTab === 'out' && styles.chipActive]}
                        onPress={() => setSelectedTab('out')}
                        activeOpacity={0.7}
                    >
                        <Text style={[styles.chipText, selectedTab === 'out' && styles.chipTextActive]}>
                            Punched Out ({summaryCounts ? summaryCounts.punchedOut : '...'})
                        </Text>
                    </TouchableOpacity>


                </View>
            </View>

            {/* 3. List or Empty State */}
            {isLoading || isFetching || isUninitialized ? (
                <View style={styles.loadingWrap}>
                    <ActivityIndicator size="large" color={theme.colors.brand} />
                    <Text style={styles.loadingText}>Fetching attendance records...</Text>
                </View>
            ) : (
                <FlatList
                    data={filteredList}
                    renderItem={renderItem}
                    keyExtractor={(item, index) => String(item?.id || item?.idcard || item?.docid || index)}
                    contentContainerStyle={filteredList.length === 0 ? styles.emptyContent : styles.listContent}
                    showsVerticalScrollIndicator={false}
                    refreshControl={
                        <RefreshControl
                            refreshing={isFetching}
                            onRefresh={() => refetch?.()}
                            colors={[theme.colors.brand]}
                            tintColor={theme.colors.brand}
                        />
                    }
                    ListEmptyComponent={
                        <View style={styles.emptyState}>
                            <MaterialCommunityIcons
                                name="check-decagram-outline"
                                size={56}
                                color={theme.colors.brandSoft}
                            />
                            <Text style={styles.emptyTitle}>All Caught Up!</Text>
                            <Text style={styles.emptySubtitle}>
                                {approvalListHasError
                                    ? 'Unable to load attendance records. Pull to retry.'
                                    : searchQuery || selectedTab !== 'all'
                                    ? 'No attendance records match your search or filter.'
                                    : 'There are no attendance records awaiting your review.'}
                            </Text>
                        </View>
                    }
                />
            )}

            {/* 4. Reject Confirmation Modal */}
            <Modal
                visible={rejectModalVisible}
                transparent={true}
                animationType="fade"
                onRequestClose={() => setRejectModalVisible(false)}
            >
                <TouchableWithoutFeedback onPress={() => setRejectModalVisible(false)}>
                    <View style={styles.modalBackdrop}>
                        <TouchableWithoutFeedback>
                            <View style={styles.modalCard}>
                                <View style={styles.modalHeader}>
                                    <MaterialCommunityIcons
                                        name="alert-circle-outline"
                                        size={24}
                                        color={theme.colors.danger}
                                        style={styles.modalHeaderIcon}
                                    />
                                    <Text style={styles.modalTitle}>Reject Attendance Request</Text>
                                </View>
                                <Text style={styles.modalSubtitle}>
                                    Please specify why you are rejecting attendance for{' '}
                                    <Text style={{ fontWeight: 'bold' }}>
                                        {rejectTargetItem?.empname || rejectTargetItem?.empName || rejectTargetItem?.idcard || 'this employee'}
                                    </Text>
                                    :
                                </Text>
                                <TextInput
                                    style={[styles.modalTextInput, rejectReasonError && { borderColor: '#E53935', borderWidth: 1.5 }]}
                                    placeholder="Remarks"
                                    placeholderTextColor={theme.colors.textMuted}
                                    multiline={true}
                                    numberOfLines={3}
                                    value={rejectReason}
                                    onChangeText={(t) => { setRejectReason(t); if (t.trim()) setRejectReasonError(false); }}
                                    textAlignVertical="top"
                                    autoFocus={true}
                                />
                                {rejectReasonError && (
                                    <Text style={{ color: '#E53935', fontSize: 12, marginTop: 2, marginBottom: 8 }}>
                                        ⚠ Remarks is required before rejecting.
                                    </Text>
                                )}
                                <View style={styles.modalActions}>
                                    <TouchableOpacity
                                        style={styles.modalCancelBtn}
                                        onPress={() => setRejectModalVisible(false)}
                                        activeOpacity={0.7}
                                    >
                                        <Text style={styles.modalCancelText}>Cancel</Text>
                                    </TouchableOpacity>
                                    <TouchableOpacity
                                        style={styles.modalConfirmBtn}
                                        onPress={handleConfirmReject}
                                        activeOpacity={0.7}
                                    >
                                        <Text style={styles.modalConfirmText}>Confirm Reject</Text>
                                    </TouchableOpacity>
                                </View>
                            </View>
                        </TouchableWithoutFeedback>
                    </View>
                </TouchableWithoutFeedback>
            </Modal>
        </View>
    );
}

// ── Stylesheet ──────────────────────────────────────────────────────────────
const createStyles = theme =>
    StyleSheet.create({
        container: {
            flex: 1,
            backgroundColor: theme.colors.background,
        },
        header: {
            backgroundColor: theme.colors.surface,
            flexDirection: 'row',
            alignItems: 'center',
            paddingHorizontal: 16,
            paddingVertical: 12,
            borderBottomWidth: 1,
            borderBottomColor: theme.colors.borderSubtle,
        },
        backBtn: {
            width: 36,
            height: 36,
            borderRadius: 18,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: theme.colors.surfaceSunken,
            marginRight: 10,
        },
        headerIcon: {
            width: 36,
            height: 36,
            borderRadius: 18,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: theme.colors.brandSoft,
            marginRight: 10,
        },
        headerText: { flex: 1 },
        title: {
            fontSize: 17,
            fontWeight: '700',
            color: theme.colors.text,
        },
        subtitle: {
            fontSize: 11.5,
            color: theme.colors.textSecondary,
            marginTop: 1,
        },
        refreshBtn: {
            width: 36,
            height: 36,
            borderRadius: 18,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: theme.colors.surfaceSunken,
        },

        // Filter Section
        filterSection: {
            backgroundColor: theme.colors.surface,
            paddingHorizontal: theme.layout?.screenGutter || 16,
            paddingTop: theme.spacing.sm,
            paddingBottom: theme.spacing.sm,
            borderBottomWidth: 1,
            borderBottomColor: theme.colors.borderSubtle,
            gap: 8,
        },
        searchBox: {
            flexDirection: 'row',
            alignItems: 'center',
            backgroundColor: theme.colors.surfaceSunken,
            borderRadius: theme.radii.sm + 2,
            borderWidth: 1,
            borderColor: theme.colors.borderSubtle,
            paddingHorizontal: theme.spacing.sm + 2,
            height: 38,
        },
        searchIcon: { marginRight: 6 },
        searchInput: {
            ...theme.typography.bodySmall,
            flex: 1,
            paddingVertical: 0,
            fontSize: theme.fontSizes.sm,
            fontFamily: theme.fontFamilies.regular,
            color: theme.colors.text,
        },
        clearBtn: { padding: 4 },
        filterControlsRow: {
            flexDirection: 'row',
            gap: 8,
            alignItems: 'center',
        },
        filterCol: {
            flex: 1,
        },
        dropdownControl: {
            height: 38,
            backgroundColor: theme.colors.surfaceSunken,
            borderWidth: 1,
            borderColor: theme.colors.borderSubtle,
            borderRadius: theme.radii.sm + 2,
            paddingHorizontal: 8,
            flexDirection: 'row',
            alignItems: 'center',
        },
        dropdownControlFocus: {
            borderColor: theme.colors.brand,
        },
        dropdownControlActive: {
            borderColor: theme.colors.brand,
            backgroundColor: theme.colors.surfaceSelected || theme.colors.surfaceSunken,
        },
        dropdownPlaceholder: {
            ...theme.typography.caption,
            fontSize: 11.5,
            color: theme.colors.textMuted,
        },
        dropdownSelectedText: {
            ...theme.typography.caption,
            fontSize: 11.5,
            color: theme.colors.text,
            fontWeight: theme.fontWeights.medium,
        },
        dropdownSearchInput: {
            height: 36,
            fontSize: 12,
            color: theme.colors.text,
            backgroundColor: theme.colors.surface,
            borderColor: theme.colors.borderSubtle,
            borderRadius: theme.radii.sm,
            paddingHorizontal: 8,
        },
        datePickerBtn: {
            height: 38,
            flexDirection: 'row',
            alignItems: 'center',
            gap: 6,
            backgroundColor: theme.colors.surfaceSunken,
            borderWidth: 1,
            borderColor: theme.colors.borderSubtle,
            borderRadius: theme.radii.sm + 2,
            paddingHorizontal: 8,
        },
        datePickerBtnActive: {
            borderColor: theme.colors.brand,
            backgroundColor: theme.colors.surfaceSelected || theme.colors.surfaceSunken,
        },
        datePickerText: {
            ...theme.typography.caption,
            fontSize: 11.5,
            color: theme.colors.textMuted,
            flex: 1,
        },
        datePickerTextActive: {
            color: theme.colors.brand,
            fontWeight: theme.fontWeights.medium,
        },
        chipReset: {
            borderColor: '#FCA5A5',
            backgroundColor: '#FEF2F2',
        },
        filterChipsRow: {
            flexDirection: 'row',
            flexWrap: 'wrap',
            gap: theme.spacing.xs + 2,
        },
        chip: {
            flexDirection: 'row',
            alignItems: 'center',
            paddingHorizontal: 10,
            paddingVertical: 4.5,
            borderRadius: theme.radii.pill,
            backgroundColor: theme.colors.surfaceSunken,
            borderWidth: 1,
            borderColor: theme.colors.borderSubtle,
        },
        chipActive: {
            backgroundColor: theme.colors.brand,
            borderColor: theme.colors.brand,
        },
        chipText: {
            ...theme.typography.caption,
            fontSize: theme.fontSizes.xs,
            color: theme.colors.textSecondary,
            fontFamily: theme.fontFamilies.medium,
            fontWeight: theme.fontWeights.medium,
        },
        chipTextActive: {
            color: theme.colors.brandContrast,
            fontFamily: theme.fontFamilies.bold,
            fontWeight: theme.fontWeights.bold,
        },

        // List Styles
        listContent: {
            paddingHorizontal: theme.spacing.md,
            paddingTop: theme.spacing.sm + 2,
            paddingBottom: theme.spacing.xxxl,
            gap: theme.spacing.sm + 2,
        },
        emptyContent: {
            flexGrow: 1,
            justifyContent: 'center',
            paddingHorizontal: theme.spacing.xxl,
            paddingBottom: theme.spacing.xxxl,
        },
        emptyState: { alignItems: 'center' },
        emptyTitle: {
            ...theme.typography.title,
            fontSize: theme.fontSizes.md,
            fontWeight: theme.fontWeights.semiBold,
            fontFamily: theme.fontFamilies.semiBold,
            color: theme.colors.textSecondary,
            marginTop: theme.spacing.md,
            marginBottom: theme.spacing.xs,
        },
        emptySubtitle: {
            ...theme.typography.caption,
            fontSize: theme.fontSizes.xs,
            fontFamily: theme.fontFamilies.regular,
            color: theme.colors.textMuted,
            textAlign: 'center',
            lineHeight: theme.lineHeights.sm,
        },
        loadingWrap: {
            flex: 1,
            alignItems: 'center',
            justifyContent: 'center',
            gap: theme.spacing.sm,
        },
        loadingText: {
            ...theme.typography.bodySmall,
            color: theme.colors.textMuted,
        },

        // Swipeable
        // Card Styles
        card: {
            backgroundColor: theme.colors.surface,
            borderRadius: theme.radii.md,
            padding: theme.spacing.md,
            borderWidth: 1,
            borderColor: theme.colors.borderSubtle,
            elevation: 1.5,
            shadowColor: theme.colors.shadow,
            shadowOffset: { width: 0, height: 1.5 },
            shadowOpacity: 0.06,
            shadowRadius: 3,
        },
        cardHeader: {
            flexDirection: 'row',
            alignItems: 'center',
            marginBottom: theme.spacing.sm,
        },
        avatar: {
            width: 32,
            height: 32,
            borderRadius: 16,
            backgroundColor: theme.colors.brand,
            justifyContent: 'center',
            alignItems: 'center',
            marginRight: theme.spacing.sm,
        },
        headerInfo: { flex: 1 },
        employeeName: {
            ...theme.typography.subtitle,
            fontSize: theme.fontSizes.sm,
            fontFamily: theme.fontFamilies.bold,
            fontWeight: theme.fontWeights.bold,
            color: theme.colors.text,
        },
        employeeId: {
            ...theme.typography.caption,
            fontSize: theme.fontSizes.xs,
            fontFamily: theme.fontFamilies.regular,
            color: theme.colors.textMuted,
        },
        subInfoRow: {
            flexDirection: 'row',
            alignItems: 'center',
            marginTop: 2,
            gap: 6,
        },
        dateBadge: {
            flexDirection: 'row',
            alignItems: 'center',
            backgroundColor: theme.colors.brandSoft,
            paddingHorizontal: 6,
            paddingVertical: 1.5,
            borderRadius: theme.radii.xs,
            gap: 3,
        },
        dateBadgeText: {
            ...theme.typography.caption,
            fontSize: theme.fontSizes.micro,
            fontFamily: theme.fontFamilies.bold,
            fontWeight: theme.fontWeights.bold,
            color: theme.colors.brand,
        },
        deptBadge: {
            backgroundColor: theme.colors.surfaceSunken,
            paddingHorizontal: 8,
            paddingVertical: 2.5,
            borderRadius: theme.radii.xs,
            marginRight: theme.spacing.xs,
            maxWidth: 100,
        },
        deptBadgeText: {
            ...theme.typography.caption,
            fontSize: theme.fontSizes.micro,
            fontFamily: theme.fontFamilies.medium,
            color: theme.colors.textSecondary,
        },
        statusBadge: {
            flexDirection: 'row',
            alignItems: 'center',
            paddingHorizontal: 7,
            paddingVertical: 2.5,
            borderRadius: theme.radii.xs,
            gap: 4,
        },
        statusDot: {
            width: 6,
            height: 6,
            borderRadius: 3,
        },
        statusText: {
            ...theme.typography.caption,
            fontSize: 10,
            fontFamily: theme.fontFamilies.bold,
            fontWeight: theme.fontWeights.bold,
        },

        // Info Grid
        infoGrid: {
            backgroundColor: theme.colors.surfaceSunken,
            borderRadius: theme.radii.sm,
            padding: theme.spacing.sm,
            gap: theme.spacing.xs,
            marginBottom: theme.spacing.sm,
        },
        gridRow: {
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
        },
        gridCol: {
            flex: 1,
            flexDirection: 'row',
            alignItems: 'center',
            gap: 5,
        },
        gridLabel: {
            ...theme.typography.caption,
            fontSize: theme.fontSizes.xs,
            color: theme.colors.textMuted,
            fontFamily: theme.fontFamilies.medium,
        },
        gridValue: {
            ...theme.typography.caption,
            fontSize: theme.fontSizes.xs,
            fontFamily: theme.fontFamilies.semiBold,
            color: theme.colors.text,
        },
        durationText: {
            ...theme.typography.caption,
            fontSize: theme.fontSizes.xs,
            fontFamily: theme.fontFamilies.bold,
            fontWeight: theme.fontWeights.bold,
            color: theme.colors.brand,
        },

        // Expandable Punch Log
        expandHeader: {
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            paddingTop: 4,
            borderTopWidth: 1,
            borderTopColor: theme.colors.borderSubtle,
            marginTop: 2,
        },
        expandHeaderText: {
            ...theme.typography.caption,
            fontSize: theme.fontSizes.micro,
            fontFamily: theme.fontFamilies.semiBold,
            color: theme.colors.brand,
        },
        punchesContainer: {
            flexDirection: 'row',
            flexWrap: 'wrap',
            gap: 6,
            paddingTop: 4,
        },
        punchItem: {
            flexDirection: 'row',
            alignItems: 'center',
            backgroundColor: theme.colors.surface,
            borderWidth: 1,
            borderColor: theme.colors.borderSubtle,
            borderRadius: theme.radii.xs,
            paddingHorizontal: 6,
            paddingVertical: 2,
            gap: 4,
        },
        punchTypeWrap: {
            flexDirection: 'row',
            alignItems: 'center',
            gap: 2,
        },
        punchTypeText: {
            fontSize: 9,
            fontWeight: 'bold',
        },
        punchTimeText: {
            fontSize: 10,
            color: theme.colors.text,
        },

        // Action Bar
        actionBar: {
            flexDirection: 'row',
            alignItems: 'center',
            gap: theme.spacing.sm,
        },
        btnApprove: {
            flex: 1,
            backgroundColor: theme.colors.success,
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'center',
            paddingVertical: 9,
            borderRadius: theme.radii.sm,
            gap: 5,
        },
        btnApproveText: {
            ...theme.typography.button,
            color: '#FFFFFF',
            fontSize: theme.fontSizes.sm,
            fontFamily: theme.fontFamilies.bold,
            fontWeight: theme.fontWeights.bold,
        },
        btnReject: {
            flex: 1,
            backgroundColor: theme.colors.danger,
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'center',
            paddingVertical: 9,
            borderRadius: theme.radii.sm,
            gap: 5,
        },
        btnRejectText: {
            ...theme.typography.button,
            color: '#FFFFFF',
            fontSize: theme.fontSizes.sm,
            fontFamily: theme.fontFamilies.bold,
            fontWeight: theme.fontWeights.bold,
        },
        btnDisabled: {
            opacity: 0.6,
        },
        btnIcon: {
            width: 36,
            height: 36,
            borderRadius: theme.radii.sm,
            borderWidth: 1,
            borderColor: theme.colors.borderSubtle,
            alignItems: 'center',
            justifyContent: 'center',
            backgroundColor: theme.colors.surfaceSunken,
        },

        // Reject Modal Styles
        modalBackdrop: {
            flex: 1,
            backgroundColor: 'rgba(0,0,0,0.5)',
            justifyContent: 'center',
            alignItems: 'center',
            padding: theme.spacing.lg,
        },
        modalCard: {
            width: '100%',
            maxWidth: 380,
            backgroundColor: theme.colors.surface,
            borderRadius: theme.radii.lg,
            padding: theme.spacing.lg,
            elevation: 8,
            shadowColor: '#000',
            shadowOffset: { width: 0, height: 4 },
            shadowOpacity: 0.18,
            shadowRadius: 8,
        },
        modalHeader: {
            flexDirection: 'row',
            alignItems: 'center',
            marginBottom: theme.spacing.xs,
        },
        modalHeaderIcon: {
            marginRight: theme.spacing.xs,
        },
        modalTitle: {
            ...theme.typography.title,
            fontSize: theme.fontSizes.md,
            fontFamily: theme.fontFamilies.bold,
            fontWeight: theme.fontWeights.bold,
            color: theme.colors.danger,
        },
        modalSubtitle: {
            ...theme.typography.bodySmall,
            fontSize: theme.fontSizes.xs,
            color: theme.colors.textSecondary,
            marginBottom: theme.spacing.md,
            lineHeight: 18,
        },
        modalTextInput: {
            backgroundColor: theme.colors.surfaceSunken,
            borderRadius: theme.radii.sm,
            borderWidth: 1,
            borderColor: theme.colors.borderSubtle,
            padding: theme.spacing.sm,
            fontSize: theme.fontSizes.sm,
            color: theme.colors.text,
            minHeight: 80,
            marginBottom: theme.spacing.lg,
        },
        modalActions: {
            flexDirection: 'row',
            justifyContent: 'flex-end',
            gap: theme.spacing.sm,
        },
        modalCancelBtn: {
            paddingVertical: 9,
            paddingHorizontal: 16,
            borderRadius: theme.radii.sm,
            backgroundColor: theme.colors.surfaceSunken,
            alignItems: 'center',
            justifyContent: 'center',
        },
        modalCancelText: {
            ...theme.typography.button,
            fontSize: theme.fontSizes.sm,
            color: theme.colors.textSecondary,
            fontFamily: theme.fontFamilies.medium,
            fontWeight: theme.fontWeights.medium,
        },
        modalConfirmBtn: {
            paddingVertical: 9,
            paddingHorizontal: 16,
            borderRadius: theme.radii.sm,
            backgroundColor: theme.colors.danger,
            alignItems: 'center',
            justifyContent: 'center',
        },
        modalConfirmText: {
            ...theme.typography.button,
            fontSize: theme.fontSizes.sm,
            color: '#FFFFFF',
            fontFamily: theme.fontFamilies.bold,
            fontWeight: theme.fontWeights.bold,
        },
    });

