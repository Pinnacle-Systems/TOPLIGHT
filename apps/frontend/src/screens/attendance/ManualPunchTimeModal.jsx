import React, { useEffect, useMemo, useState } from 'react';
import {
    ActivityIndicator,
    Modal,
    Platform,
    StyleSheet,
    Text,
    TouchableOpacity,
    TouchableWithoutFeedback,
    View,
} from 'react-native';
import DateTimePicker from '@react-native-community/datetimepicker';
import MaterialCommunityIcons from 'react-native-vector-icons/MaterialCommunityIcons';
import { useAppTheme } from '../../theme';
import {
    formatDateTimeInIST,
    getCurrentIstDateTimePickerValue,
} from '../../utils/istDateUtils';

const pad2 = (value) => String(value).padStart(2, '0');

export const formatSelectedTime12h = (date) => {
    if (!(date instanceof Date) || Number.isNaN(date.getTime())) return '--:--';
    const time = formatDateTimeInIST(date)?.slice(11, 16);
    if (!time) return '--:--';
    const [hour, minute] = time.split(':').map(Number);
    const rawHours = hour;
    const minutes = pad2(minute);
    const ampm = rawHours >= 12 ? 'PM' : 'AM';
    const hours12 = rawHours % 12 || 12;
    return `${pad2(hours12)}:${minutes} ${ampm}`;
};

export const parseTimeToMinutes = (val) => {
    if (!val || val === '--:--' || val === '-' || val === 'null' || val === 'undefined') {
        return null;
    }
    const str = String(val).trim();
    const match = str.match(/^(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(am|pm)?$/i);
    if (!match) return null;
    let h = parseInt(match[1], 10);
    const mins = parseInt(match[2], 10);
    const ampm = match[4];
    if (ampm) {
        const isPM = ampm.toLowerCase() === 'pm';
        if (isPM && h < 12) h += 12;
        if (!isPM && h === 12) h = 0;
    }
    return h * 60 + mins;
};

export const getLatestEmployeePunchInfo = (employee) => {
    if (!employee) return null;

    const allPunches = Array.isArray(employee?.allPunches) ? employee.allPunches : [];
    if (allPunches.length > 0) {
        const last = allPunches[allPunches.length - 1];
        if (last?.atttime) {
            return {
                inout: Number(last.inout),
                atttime: last.atttime,
            };
        }
    }

    const lastInout = employee?.lastInout == null ? null : String(employee.lastInout);
    const punches = Array.isArray(employee?.punches) ? employee.punches : [];
    if (lastInout === '1') {
        const lastPair = punches[punches.length - 1];
        const atttime = lastPair?.inTime || lastPair?.INTIME || employee?.punchIn || employee?.PUNCHIN;
        return atttime ? { inout: 1, atttime } : null;
    }
    if (lastInout === '0') {
        const lastPair = punches[punches.length - 1];
        const atttime = lastPair?.outTime || lastPair?.OUTTIME || employee?.punchOut || employee?.PUNCHOUT;
        return atttime ? { inout: 0, atttime } : null;
    }
    return null;
};

const formatDisplayTime = (timeStr) => {
    if (!timeStr) return '--:--';
    const mins = parseTimeToMinutes(timeStr);
    if (mins == null) return String(timeStr);
    const h24 = Math.floor(mins / 60);
    const m = mins % 60;
    const ampm = h24 >= 12 ? 'PM' : 'AM';
    const h12 = h24 % 12 || 12;
    return `${pad2(h12)}:${pad2(m)} ${ampm}`;
};

/**
 * Manual punch time picker modal for employee delegated punch-in / punch-out.
 */
export default function ManualPunchTimeModal({
    visible,
    employee,
    punchType = 'IN',
    isSubmitting = false,
    serverError = '',
    onClearError,
    onCancel,
    onConfirm,
}) {
    const { theme } = useAppTheme();
    const styles = useMemo(() => createStyles(theme), [theme]);

    const [selectedTime, setSelectedTime] = useState(getCurrentIstDateTimePickerValue);
    const [showTimePicker, setShowTimePicker] = useState(false);

    useEffect(() => {
        if (visible) {
            setSelectedTime(getCurrentIstDateTimePickerValue());
            setShowTimePicker(false);
        }
    }, [visible, employee?.idcard, employee?.IDCARD, punchType]);

    const isPunchIn = punchType !== 'OUT';
    const accentColor = isPunchIn ? theme.colors.success : theme.colors.danger;
    const accentSoft = isPunchIn ? theme.colors.successSoft : theme.colors.dangerSoft;

    const latestPunch = useMemo(() => getLatestEmployeePunchInfo(employee), [employee]);

    const validationError = useMemo(() => {
        if (selectedTime.getTime() > Date.now()) {
            return 'Punch time cannot be in the future.';
        }
        if (!latestPunch?.atttime) return '';
        const minAllowedMinutes = parseTimeToMinutes(latestPunch.atttime);
        if (minAllowedMinutes == null) return '';

        const selectedTimeValue = formatDateTimeInIST(selectedTime)?.slice(11, 16);
        const [selectedHour, selectedMinute] = (selectedTimeValue || '').split(':').map(Number);
        const chosenMinutes = selectedHour * 60 + selectedMinute;
        if (chosenMinutes < minAllowedMinutes) {
            const actionLabel = isPunchIn ? 'Punch in' : 'Punch out';
            const lastLabel = latestPunch.inout === 1 ? 'punch in' : 'punch out';
            return `${actionLabel} time cannot be earlier than last ${lastLabel} (${formatDisplayTime(latestPunch.atttime)}).`;
        }
        return '';
    }, [isPunchIn, latestPunch, selectedTime]);

    const activeError = validationError || serverError;

    const handleTimeChange = (event, date) => {
        if (Platform.OS !== 'ios') {
            setShowTimePicker(false);
        }
        if (event?.type === 'dismissed' || !date) return;

        // Clear seconds when user manually selects a time on the picker
        const normalized = new Date(Math.floor(date.getTime() / 60000) * 60000);
        setSelectedTime(normalized);
        onClearError?.();
    };

    const handleSetNow = () => {
        setSelectedTime(getCurrentIstDateTimePickerValue());
        onClearError?.();
    };

    const handleConfirm = () => {
        if (validationError || isSubmitting) return;
        onConfirm?.(selectedTime);
    };

    const empName = employee?.empname || employee?.EMPNAME || 'Employee';
    const empId = employee?.idcard || employee?.IDCARD || '—';

    return (
        <Modal
            visible={Boolean(visible)}
            transparent
            animationType="fade"
            onRequestClose={isSubmitting ? undefined : onCancel}
        >
            <TouchableWithoutFeedback onPress={isSubmitting ? undefined : onCancel}>
                <View style={styles.backdrop}>
                    <TouchableWithoutFeedback>
                        <View style={styles.card}>
                            <View style={styles.headerRow}>
                                <View style={[styles.iconBadge, { backgroundColor: accentSoft }]}>
                                    <MaterialCommunityIcons
                                        name={isPunchIn ? 'login' : 'logout'}
                                        size={20}
                                        color={accentColor}
                                    />
                                </View>
                                <View style={styles.headerTextWrap}>
                                    <Text style={styles.title}>
                                        {isPunchIn ? 'Employee Punch In' : 'Employee Punch Out'}
                                    </Text>
                                    <Text style={styles.subtitle} numberOfLines={1}>
                                        {empName} · {empId}
                                    </Text>
                                </View>
                                <View style={[styles.typePill, { backgroundColor: accentSoft }]}>
                                    <Text style={[styles.typePillText, { color: accentColor }]}>
                                        PUNCH {punchType}
                                    </Text>
                                </View>
                            </View>

                            {!!latestPunch?.atttime && (
                                <View style={styles.infoBanner}>
                                    <MaterialCommunityIcons
                                        name="clock-check-outline"
                                        size={15}
                                        color={theme.colors.info}
                                    />
                                    <Text style={styles.infoBannerText}>
                                        Last {latestPunch.inout === 1 ? 'punch in' : 'punch out'}:{' '}
                                        {formatDisplayTime(latestPunch.atttime)}
                                    </Text>
                                </View>
                            )}

                            <View style={styles.pickerHeaderRow}>
                                <Text style={styles.fieldLabel}>Punch Time</Text>
                                <TouchableOpacity
                                    style={styles.nowChip}
                                    onPress={handleSetNow}
                                    disabled={isSubmitting}
                                    activeOpacity={0.75}
                                    accessibilityRole="button"
                                    accessibilityLabel="Use current time"
                                >
                                    <MaterialCommunityIcons
                                        name="clock-fast"
                                        size={14}
                                        color={theme.colors.brand}
                                    />
                                    <Text style={styles.nowChipText}>Now</Text>
                                </TouchableOpacity>
                            </View>

                            <TouchableOpacity
                                style={[
                                    styles.timeSelector,
                                    Boolean(activeError) && styles.timeSelectorError,
                                ]}
                                onPress={() => setShowTimePicker((prev) => (Platform.OS === 'ios' ? !prev : true))}
                                disabled={isSubmitting}
                                activeOpacity={0.75}
                                accessibilityRole="button"
                                accessibilityLabel={`Select punch time, currently ${formatSelectedTime12h(selectedTime)}`}
                            >
                                <View style={styles.timeSelectorLeft}>
                                    <MaterialCommunityIcons
                                        name="clock-outline"
                                        size={20}
                                        color={theme.colors.brand}
                                    />
                                    <Text style={styles.timeSelectorValue}>
                                        {formatSelectedTime12h(selectedTime)}
                                    </Text>
                                </View>
                                <Text style={styles.changeHint}>Change</Text>
                            </TouchableOpacity>

                            {showTimePicker && (
                                <DateTimePicker
                                    value={selectedTime}
                                    mode="time"
                                    is24Hour={false}
                                    timeZoneName="Asia/Kolkata"
                                    display={Platform.OS === 'ios' ? 'spinner' : 'default'}
                                    maximumDate={new Date()}
                                    onChange={handleTimeChange}
                                />
                            )}

                            {!!activeError && (
                                <View style={styles.errorRow}>
                                    <MaterialCommunityIcons
                                        name="alert-circle-outline"
                                        size={15}
                                        color={theme.colors.danger}
                                    />
                                    <Text style={styles.errorText}>{activeError}</Text>
                                </View>
                            )}

                            <View style={styles.actionsRow}>
                                <TouchableOpacity
                                    style={styles.cancelBtn}
                                    onPress={onCancel}
                                    disabled={isSubmitting}
                                    activeOpacity={0.75}
                                    accessibilityRole="button"
                                >
                                    <Text style={styles.cancelBtnText}>Cancel</Text>
                                </TouchableOpacity>

                                <TouchableOpacity
                                    style={[
                                        styles.confirmBtn,
                                        { backgroundColor: accentColor },
                                        (isSubmitting || Boolean(validationError)) && styles.btnDisabled,
                                    ]}
                                    onPress={handleConfirm}
                                    disabled={isSubmitting || Boolean(validationError)}
                                    activeOpacity={0.85}
                                    accessibilityRole="button"
                                >
                                    {isSubmitting ? (
                                        <ActivityIndicator size="small" color="#FFFFFF" />
                                    ) : (
                                        <Text style={styles.confirmBtnText}>
                                            Confirm Punch {isPunchIn ? 'In' : 'Out'}
                                        </Text>
                                    )}
                                </TouchableOpacity>
                            </View>
                        </View>
                    </TouchableWithoutFeedback>
                </View>
            </TouchableWithoutFeedback>
        </Modal>
    );
}

const createStyles = theme => StyleSheet.create({
    backdrop: {
        flex: 1,
        backgroundColor: 'rgba(0,0,0,0.55)',
        justifyContent: 'center',
        alignItems: 'center',
        padding: theme.spacing.lg,
    },
    card: {
        width: '100%',
        maxWidth: 380,
        backgroundColor: theme.colors.surface,
        borderRadius: theme.radii.lg,
        padding: theme.spacing.lg,
        borderWidth: 1,
        borderColor: theme.colors.borderSubtle,
    },
    headerRow: {
        flexDirection: 'row',
        alignItems: 'center',
        marginBottom: theme.spacing.md,
    },
    iconBadge: {
        width: 38,
        height: 38,
        borderRadius: theme.radii.md,
        alignItems: 'center',
        justifyContent: 'center',
        marginRight: theme.spacing.sm,
    },
    headerTextWrap: {
        flex: 1,
        marginRight: theme.spacing.xs,
    },
    title: {
        ...theme.typography.title,
        fontSize: theme.fontSizes.md,
        fontWeight: theme.fontWeights.bold,
        color: theme.colors.text,
    },
    subtitle: {
        ...theme.typography.caption,
        color: theme.colors.textMuted,
        marginTop: 2,
    },
    typePill: {
        borderRadius: theme.radii.pill,
        paddingHorizontal: theme.spacing.sm,
        paddingVertical: 4,
    },
    typePillText: {
        ...theme.typography.overline,
        fontWeight: theme.fontWeights.bold,
        letterSpacing: 0,
    },
    infoBanner: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: theme.spacing.xs + 2,
        backgroundColor: theme.colors.infoSoft,
        borderRadius: theme.radii.sm,
        paddingHorizontal: theme.spacing.sm + 2,
        paddingVertical: theme.spacing.xs + 2,
        marginBottom: theme.spacing.md,
    },
    infoBannerText: {
        ...theme.typography.caption,
        color: theme.colors.info,
        fontWeight: theme.fontWeights.medium,
        flex: 1,
    },
    pickerHeaderRow: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        marginBottom: theme.spacing.xs + 2,
    },
    fieldLabel: {
        ...theme.typography.label,
        color: theme.colors.textSecondary,
    },
    nowChip: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 4,
        paddingHorizontal: theme.spacing.sm,
        paddingVertical: 3,
        borderRadius: theme.radii.pill,
        backgroundColor: theme.colors.brandSoft,
    },
    nowChipText: {
        ...theme.typography.caption,
        color: theme.colors.brand,
        fontWeight: theme.fontWeights.semiBold,
    },
    timeSelector: {
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'space-between',
        backgroundColor: theme.colors.surfaceSunken,
        borderWidth: 1,
        borderColor: theme.colors.border,
        borderRadius: theme.radii.md,
        paddingHorizontal: theme.spacing.md,
        paddingVertical: theme.spacing.md,
    },
    timeSelectorError: {
        borderColor: theme.colors.danger,
        borderWidth: 1.5,
    },
    timeSelectorLeft: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: theme.spacing.sm,
    },
    timeSelectorValue: {
        ...theme.typography.h3,
        color: theme.colors.text,
        fontWeight: theme.fontWeights.bold,
    },
    changeHint: {
        ...theme.typography.caption,
        color: theme.colors.brand,
        fontWeight: theme.fontWeights.semiBold,
    },
    errorRow: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: theme.spacing.xs,
        marginTop: theme.spacing.sm,
    },
    errorText: {
        ...theme.typography.caption,
        color: theme.colors.danger,
        flex: 1,
    },
    actionsRow: {
        flexDirection: 'row',
        gap: theme.spacing.sm,
        marginTop: theme.spacing.lg,
    },
    cancelBtn: {
        flex: 1,
        minHeight: theme.controlSizes.minTouchTarget,
        borderRadius: theme.radii.md,
        backgroundColor: theme.colors.surfaceSunken,
        alignItems: 'center',
        justifyContent: 'center',
    },
    cancelBtnText: {
        ...theme.typography.button,
        color: theme.colors.textSecondary,
        fontWeight: theme.fontWeights.semiBold,
    },
    confirmBtn: {
        flex: 1.5,
        minHeight: theme.controlSizes.minTouchTarget,
        borderRadius: theme.radii.md,
        alignItems: 'center',
        justifyContent: 'center',
    },
    confirmBtnText: {
        ...theme.typography.button,
        color: '#FFFFFF',
        fontWeight: theme.fontWeights.bold,
    },
    btnDisabled: {
        opacity: 0.6,
    },
});
