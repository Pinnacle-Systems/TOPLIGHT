import React, { useEffect, useMemo, useState } from 'react';
import {
    Modal,
    StyleSheet,
    Text,
    TextInput,
    TouchableOpacity,
    TouchableWithoutFeedback,
    View,
} from 'react-native';
import MaterialCommunityIcons from 'react-native-vector-icons/MaterialCommunityIcons';
import { useAppTheme } from '../../theme';

/**
 * Shared rejection confirmation modal requiring non-empty remarks before confirming.
 */
export default function RejectReasonModal({
    visible,
    title = 'Reject Request',
    subtitle,
    targetLabel,
    placeholder = 'Remarks',
    errorText = '⚠ Remarks is required before rejecting.',
    cancelLabel = 'Cancel',
    confirmLabel = 'Confirm Reject',
    onCancel,
    onConfirm,
}) {
    const { theme } = useAppTheme();
    const styles = useMemo(() => createStyles(theme), [theme]);
    const [reason, setReason] = useState('');
    const [hasError, setHasError] = useState(false);

    useEffect(() => {
        if (visible) {
            setReason('');
            setHasError(false);
        }
    }, [visible]);

    const handleConfirm = () => {
        const trimmed = reason.trim();
        if (!trimmed) {
            setHasError(true);
            return;
        }
        setHasError(false);
        onConfirm?.(trimmed);
    };

    return (
        <Modal
            visible={Boolean(visible)}
            transparent
            animationType="fade"
            onRequestClose={onCancel}
        >
            <TouchableWithoutFeedback onPress={onCancel}>
                <View style={styles.modalBackdrop}>
                    <TouchableWithoutFeedback>
                        <View style={styles.rejectModalCard}>
                            <View style={styles.rejectModalHeader}>
                                <MaterialCommunityIcons
                                    name="alert-circle-outline"
                                    size={22}
                                    color={theme.colors.danger}
                                />
                                <Text style={styles.rejectModalTitle}>{title}</Text>
                            </View>

                            <Text style={styles.rejectModalSubtitle}>
                                {subtitle || (
                                    <>
                                        Please specify why you are rejecting{' '}
                                        <Text style={styles.boldTarget}>{targetLabel || 'this request'}</Text>:
                                    </>
                                )}
                            </Text>

                            <TextInput
                                style={[
                                    styles.modalRejectInput,
                                    hasError && styles.modalRejectInputError,
                                ]}
                                value={reason}
                                onChangeText={(text) => {
                                    setReason(text);
                                    if (text.trim()) setHasError(false);
                                }}
                                placeholder={placeholder}
                                placeholderTextColor={theme.colors.placeholder || theme.colors.textMuted}
                                multiline
                                numberOfLines={3}
                                autoFocus
                                textAlignVertical="top"
                            />

                            {hasError && <Text style={styles.errorText}>{errorText}</Text>}

                            <View style={styles.modalActions}>
                                <TouchableOpacity
                                    style={styles.modalBtnCancel}
                                    onPress={onCancel}
                                    activeOpacity={0.7}
                                >
                                    <Text style={styles.modalBtnCancelText}>{cancelLabel}</Text>
                                </TouchableOpacity>
                                <TouchableOpacity
                                    style={styles.modalBtnReject}
                                    onPress={handleConfirm}
                                    activeOpacity={0.8}
                                >
                                    <Text style={styles.modalBtnRejectText}>{confirmLabel}</Text>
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
    modalBackdrop: {
        flex: 1,
        backgroundColor: 'rgba(0,0,0,0.6)',
        justifyContent: 'center',
        alignItems: 'center',
        padding: 20,
    },
    rejectModalCard: {
        backgroundColor: theme.colors.surface,
        borderRadius: theme.radii.lg,
        width: '100%',
        maxWidth: 360,
        padding: theme.spacing.lg,
    },
    rejectModalHeader: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: theme.spacing.sm,
        marginBottom: theme.spacing.sm,
    },
    rejectModalTitle: {
        ...theme.typography.title,
        fontSize: theme.fontSizes.md,
        fontFamily: theme.fontFamilies.bold,
        fontWeight: theme.fontWeights.bold,
        color: theme.colors.danger,
    },
    rejectModalSubtitle: {
        ...theme.typography.caption,
        fontSize: theme.fontSizes.xs,
        fontFamily: theme.fontFamilies.regular,
        color: theme.colors.textSecondary,
        marginBottom: theme.spacing.md,
        lineHeight: theme.lineHeights.sm,
    },
    boldTarget: {
        fontWeight: '700',
        color: theme.colors.text,
    },
    modalRejectInput: {
        ...theme.typography.bodySmall,
        minHeight: 80,
        borderWidth: 1,
        borderColor: theme.colors.borderSubtle,
        borderRadius: theme.radii.sm,
        padding: 10,
        fontSize: theme.fontSizes.xs,
        fontFamily: theme.fontFamilies.regular,
        color: theme.colors.text,
        backgroundColor: theme.colors.surfaceSunken,
        marginBottom: theme.spacing.sm,
    },
    modalRejectInputError: {
        borderColor: theme.colors.danger,
        borderWidth: 1.5,
    },
    errorText: {
        color: theme.colors.danger,
        fontSize: 12,
        marginTop: 2,
        marginBottom: 8,
    },
    modalActions: {
        flexDirection: 'row',
        justifyContent: 'flex-end',
        gap: 10,
        marginTop: theme.spacing.sm,
    },
    modalBtnCancel: {
        paddingVertical: 8,
        paddingHorizontal: 14,
        borderRadius: 6,
        backgroundColor: theme.colors.surfaceSunken,
    },
    modalBtnCancelText: {
        ...theme.typography.button,
        fontSize: theme.fontSizes.xs,
        color: theme.colors.textSecondary,
        fontFamily: theme.fontFamilies.semiBold,
        fontWeight: theme.fontWeights.semiBold,
    },
    modalBtnReject: {
        paddingVertical: 8,
        paddingHorizontal: 16,
        borderRadius: 6,
        backgroundColor: theme.colors.danger,
    },
    modalBtnRejectText: {
        ...theme.typography.button,
        fontSize: theme.fontSizes.xs,
        color: '#FFFFFF',
        fontFamily: theme.fontFamilies.bold,
        fontWeight: theme.fontWeights.bold,
    },
});
