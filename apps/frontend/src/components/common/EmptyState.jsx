import React, { useMemo } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import MaterialCommunityIcons from 'react-native-vector-icons/MaterialCommunityIcons';
import { useAppTheme } from '../../theme';

/**
 * Shared loading / empty list state view.
 */
export default function EmptyState({
    isLoading = false,
    loadingText = 'Loading...',
    iconName = 'inbox-outline',
    title,
    subtitle,
}) {
    const { theme } = useAppTheme();
    const styles = useMemo(() => createStyles(theme), [theme]);

    if (isLoading) {
        return (
            <View style={styles.emptyState}>
                <ActivityIndicator size="large" color={theme.colors.brand} />
                <Text style={[styles.emptySubtitle, styles.loadingSpacing]}>{loadingText}</Text>
            </View>
        );
    }

    return (
        <View style={styles.emptyState}>
            <MaterialCommunityIcons name={iconName} size={44} color={theme.colors.textDisabled} />
            {!!title && <Text style={styles.emptyTitle}>{title}</Text>}
            {!!subtitle && <Text style={styles.emptySubtitle}>{subtitle}</Text>}
        </View>
    );
}

const createStyles = theme => StyleSheet.create({
    emptyState: {
        alignItems: 'center',
    },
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
    loadingSpacing: {
        marginTop: 12,
    },
});
