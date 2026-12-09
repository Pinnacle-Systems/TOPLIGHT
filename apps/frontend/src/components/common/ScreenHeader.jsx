import React, { useMemo } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import MaterialCommunityIcons from 'react-native-vector-icons/MaterialCommunityIcons';
import { useAppTheme } from '../../theme';

/**
 * Shared top banner for feature and approval screens with optional back and refresh actions.
 */
export default function ScreenHeader({
    title,
    subtitle,
    iconName,
    onBack,
    onRefresh,
    rightAccessory,
}) {
    const { theme } = useAppTheme();
    const styles = useMemo(() => createStyles(theme), [theme]);

    return (
        <View style={styles.header}>
            {typeof onBack === 'function' && (
                <TouchableOpacity
                    style={styles.backBtn}
                    onPress={onBack}
                    activeOpacity={0.7}
                    accessibilityLabel="Go back"
                >
                    <MaterialCommunityIcons name="arrow-left" size={20} color={theme.colors.text} />
                </TouchableOpacity>
            )}

            {!!iconName && (
                <View style={styles.headerIcon}>
                    <MaterialCommunityIcons name={iconName} size={20} color={theme.colors.brand} />
                </View>
            )}

            <View style={styles.headerText}>
                <Text style={styles.title} numberOfLines={1}>{title}</Text>
                {!!subtitle && (
                    <Text style={styles.subtitle} numberOfLines={1}>{subtitle}</Text>
                )}
            </View>

            {rightAccessory}

            {typeof onRefresh === 'function' && (
                <TouchableOpacity
                    style={styles.refreshBtn}
                    onPress={onRefresh}
                    activeOpacity={0.7}
                    accessibilityLabel="Refresh"
                >
                    <MaterialCommunityIcons name="refresh" size={20} color={theme.colors.brand} />
                </TouchableOpacity>
            )}
        </View>
    );
}

const createStyles = theme => StyleSheet.create({
    header: {
        flexDirection: 'row',
        alignItems: 'center',
        paddingHorizontal: 16,
        paddingVertical: 12,
        backgroundColor: theme.colors.surface,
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
        marginLeft: 8,
    },
});
