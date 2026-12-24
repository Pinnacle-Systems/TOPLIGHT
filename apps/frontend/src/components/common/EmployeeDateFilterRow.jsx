import React, { useMemo, useState } from 'react';
import { Platform, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Dropdown } from 'react-native-element-dropdown';
import DateTimePicker from '@react-native-community/datetimepicker';
import MaterialCommunityIcons from 'react-native-vector-icons/MaterialCommunityIcons';
import moment from 'moment';
import { useAppTheme } from '../../theme';
import {
    formatDateOnly,
    getCurrentIstDatePickerValue,
} from '../../utils/istDateUtils';

/**
 * Searchable employee dropdown paired with a native date filter picker.
 */
export default function EmployeeDateFilterRow({
    employeeOptions = [],
    selectedEmployeeId,
    onSelectEmployee,
    selectedDate,
    onSelectDate,
    employeePlaceholder = 'All Employees',
    searchPlaceholder = 'Search employee...',
    datePlaceholder = 'All Dates',
}) {
    const { theme } = useAppTheme();
    const styles = useMemo(() => createStyles(theme), [theme]);
    const [isDropdownFocus, setIsDropdownFocus] = useState(false);
    const [showDatePicker, setShowDatePicker] = useState(false);

    return (
        <>
            <View style={styles.filterControlsRow}>
                <View style={styles.filterCol}>
                    <Dropdown
                        style={[
                            styles.dropdownControl,
                            isDropdownFocus && styles.dropdownControlFocus,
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
                        placeholder={employeePlaceholder}
                        searchPlaceholder={searchPlaceholder}
                        value={selectedEmployeeId || 'ALL'}
                        onFocus={() => setIsDropdownFocus(true)}
                        onBlur={() => setIsDropdownFocus(false)}
                        onChange={(item) => {
                            onSelectEmployee?.(item?.isAll ? null : item?.value ?? null);
                            setIsDropdownFocus(false);
                        }}
                        renderLeftIcon={() => (
                            <MaterialCommunityIcons
                                name={selectedEmployeeId ? 'account-check' : 'account-outline'}
                                size={16}
                                color={selectedEmployeeId ? theme.colors.brand : theme.colors.textMuted}
                                style={styles.leftIcon}
                            />
                        )}
                        renderRightIcon={() => (
                            selectedEmployeeId ? (
                                <TouchableOpacity
                                    onPress={() => onSelectEmployee?.(null)}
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
                            {selectedDate
                                ? moment(formatDateOnly(selectedDate), 'YYYY-MM-DD', true).format('DD MMM YYYY')
                                : datePlaceholder}
                        </Text>
                        {selectedDate ? (
                            <TouchableOpacity
                                onPress={(event) => {
                                    event.stopPropagation?.();
                                    onSelectDate?.(null);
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
                    value={selectedDate || getCurrentIstDatePickerValue()}
                    mode="date"
                    display={Platform.OS === 'ios' ? 'spinner' : 'default'}
                    timeZoneName="Asia/Kolkata"
                    onChange={(event, date) => {
                        setShowDatePicker(false);
                        if (event?.type === 'set' && date) {
                            onSelectDate?.(date);
                        }
                    }}
                />
            )}
        </>
    );
}

const createStyles = theme => StyleSheet.create({
    filterControlsRow: {
        flexDirection: 'row',
        gap: 8,
        alignItems: 'center',
    },
    filterCol: {
        flex: 1,
    },
    leftIcon: {
        marginRight: 6,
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
});
