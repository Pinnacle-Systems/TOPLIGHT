import React, { useMemo, useRef } from 'react';
import {
    Animated,
    PanResponder,
    StyleSheet,
    Text,
    View,
} from 'react-native';
import MaterialCommunityIcons from 'react-native-vector-icons/MaterialCommunityIcons';
import { useAppTheme } from '../../theme';

/**
 * Horizontal swipe wrapper revealing approve (right swipe) and reject (left swipe) actions.
 */
export default function SwipeableCard({
    children,
    onSwipeRight,
    onSwipeLeft,
    disabled = false,
    threshold = 95,
    approveLabel = 'Approve',
    rejectLabel = 'Reject',
}) {
    const { theme } = useAppTheme();
    const styles = useMemo(() => createStyles(theme), [theme]);
    const panX = useRef(new Animated.Value(0)).current;

    const disabledRef = useRef(disabled);
    const onSwipeRightRef = useRef(onSwipeRight);
    const onSwipeLeftRef = useRef(onSwipeLeft);
    disabledRef.current = disabled;
    onSwipeRightRef.current = onSwipeRight;
    onSwipeLeftRef.current = onSwipeLeft;

    const panResponder = useMemo(() => {
        const triggerSwipe = (targetX, callback) => {
            Animated.timing(panX, {
                toValue: targetX,
                duration: 140,
                useNativeDriver: true,
            }).start(() => {
                callback?.();
                Animated.spring(panX, {
                    toValue: 0,
                    bounciness: 4,
                    useNativeDriver: true,
                }).start();
            });
        };

        return PanResponder.create({
            onStartShouldSetPanResponder: () => false,
            onMoveShouldSetPanResponder: (_, gestureState) => {
                if (disabledRef.current) return false;
                return (
                    Math.abs(gestureState.dx) > 18 &&
                    Math.abs(gestureState.dx) > Math.abs(gestureState.dy) * 1.5
                );
            },
            onPanResponderMove: (_, gestureState) => {
                panX.setValue(Math.max(-140, Math.min(140, gestureState.dx)));
            },
            onPanResponderRelease: (_, gestureState) => {
                if (gestureState.dx > threshold) {
                    triggerSwipe(140, onSwipeRightRef.current);
                } else if (gestureState.dx < -threshold) {
                    triggerSwipe(-140, onSwipeLeftRef.current);
                } else {
                    Animated.spring(panX, {
                        toValue: 0,
                        bounciness: 6,
                        useNativeDriver: true,
                    }).start();
                }
            },
        });
    }, [panX, threshold]);

    const approveOpacity = panX.interpolate({
        inputRange: [0, 40, threshold],
        outputRange: [0, 0.4, 1],
        extrapolate: 'clamp',
    });

    const rejectOpacity = panX.interpolate({
        inputRange: [-threshold, -40, 0],
        outputRange: [1, 0.4, 0],
        extrapolate: 'clamp',
    });

    return (
        <View style={styles.swipeContainer}>
            <Animated.View style={[styles.swipeAction, styles.swipeApprove, { opacity: approveOpacity }]}>
                <MaterialCommunityIcons name="check-circle" size={24} color="#FFFFFF" />
                <Text style={styles.swipeActionText}>{approveLabel}</Text>
            </Animated.View>

            <Animated.View style={[styles.swipeAction, styles.swipeReject, { opacity: rejectOpacity }]}>
                <Text style={styles.swipeActionText}>{rejectLabel}</Text>
                <MaterialCommunityIcons name="close-circle" size={24} color="#FFFFFF" />
            </Animated.View>

            <Animated.View
                style={[styles.swipeForeground, { transform: [{ translateX: panX }] }]}
                {...panResponder.panHandlers}
            >
                {children}
            </Animated.View>
        </View>
    );
}

const createStyles = theme => StyleSheet.create({
    swipeContainer: {
        position: 'relative',
        borderRadius: theme.radii.md,
        overflow: 'hidden',
    },
    swipeAction: {
        position: 'absolute',
        top: 0,
        bottom: 0,
        width: '100%',
        flexDirection: 'row',
        alignItems: 'center',
        paddingHorizontal: 18,
        borderRadius: theme.radii.md,
    },
    swipeApprove: {
        backgroundColor: theme.colors.success,
        justifyContent: 'flex-start',
        gap: theme.spacing.sm,
    },
    swipeReject: {
        backgroundColor: theme.colors.danger,
        justifyContent: 'flex-end',
        gap: theme.spacing.sm,
    },
    swipeActionText: {
        ...theme.typography.button,
        color: '#FFFFFF',
        fontSize: theme.fontSizes.sm,
        fontFamily: theme.fontFamilies.bold,
        fontWeight: theme.fontWeights.bold,
    },
    swipeForeground: {
        backgroundColor: 'transparent',
    },
});
