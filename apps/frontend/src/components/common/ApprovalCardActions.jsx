import React, { useMemo } from 'react';
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import MaterialCommunityIcons from 'react-native-vector-icons/MaterialCommunityIcons';
import { useAppTheme } from '../../theme';

/**
 * Shared action bar for approval request cards (Approve, Reject, optional Call).
 */
export default function ApprovalCardActions({
    isBusy = false,
    onApprove,
    onReject,
    onCall,
    showCall = false,
    approveLabel = 'Approve',
    rejectLabel = 'Reject',
}) {
    const { theme } = useAppTheme();
    const styles = useMemo(() => createStyles(theme), [theme]);

    return (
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
                        <Text style={styles.btnText}>{approveLabel}</Text>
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
                <Text style={styles.btnText}>{rejectLabel}</Text>
            </TouchableOpacity>

            {showCall && typeof onCall === 'function' && (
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
    );
}

const createStyles = theme => StyleSheet.create({
    actionBar: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: theme.spacing.sm,
    },
    btnApprove: {
        flex: 1,
        height: 34,
        borderRadius: 6,
        backgroundColor: theme.colors.success,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 4,
    },
    btnReject: {
        flex: 1,
        height: 34,
        borderRadius: 6,
        backgroundColor: theme.colors.danger,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 4,
    },
    btnText: {
        ...theme.typography.button,
        color: '#FFFFFF',
        fontSize: theme.fontSizes.xs,
        fontFamily: theme.fontFamilies.bold,
        fontWeight: theme.fontWeights.bold,
    },
    btnIcon: {
        width: 34,
        height: 34,
        borderRadius: 6,
        backgroundColor: theme.colors.surfaceSunken,
        borderWidth: 1,
        borderColor: theme.colors.borderSubtle,
        alignItems: 'center',
        justifyContent: 'center',
    },
    btnDisabled: {
        opacity: 0.65,
    },
});
