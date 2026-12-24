import React, { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import {
    View,
    Text,
    StyleSheet,
    ScrollView,
    ActivityIndicator,
    TouchableOpacity,
    AppState,
} from 'react-native';
import { useDispatch, useSelector } from 'react-redux';
import { useNavigation } from '@react-navigation/native';
import MaterialCommunityIcons from 'react-native-vector-icons/MaterialCommunityIcons';
import ImageResizer from 'react-native-image-resizer';
import RNBlobUtil from 'react-native-blob-util';
import { showMessage } from 'react-native-flash-message';

// Redux & APIs
import {
    useGetDocIDQuery,
    useGetInQuery,
    useGet_reachedQuery,
    useGet_all_Onduty_reasonQuery,
    useGet__VechileQuery,
    useGet__vechilekmQuery,
} from '../../store/api/OndutyApi';
import { useGet_refresh_tokenQuery, useGet_hod_tokenQuery } from '../../store/api/userApi';
import {
    setOndutyField,
    setOndutyDocId,
    setKmEntryEnabled,
} from '../../store/slices/ondutyInputSlice';

// Utilities
import { getKmEntrySetting } from '../../utils/kmSettings';
import socket from '../../utils/Socket';
import {
    recordNewRelicErrorEvent,
    setNewRelicUserContext,
} from '../../utils/NewRelicLogger';

// Custom Hooks
import { useOndutySubmit } from './hooks/useOndutySubmit';
import { useLocationTracker } from './hooks/useLocationTracker';
import { isFreshOndutyLocationUpdate } from './utils/ondutyCoordinates';

// Components
import OndutyActiveTrip from './OndutyActiveTrip';
import OndutyReachedTrip from './OndutyReachedTrip';
import OndutyEntryForm from './OndutyEntryForm';
import OndutyModificationModal from './OndutyModificationModal';
import OndutyStartKmModal from './OndutyStartKmModal';
import OndutyEndKmModal from './OndutyEndKmModal';
import CameraModal from '../../components/Modal/CameraModal';
import { useAppTheme } from '../../theme';
import { formatDateTimeInIST } from '../../utils/istDateUtils';

const IMAGE_CONFIG = {
    maxWidth: 1024,
    maxHeight: 1024,
    quality: 80,
    format: 'JPEG',
    maxFileSize: 2 * 1024 * 1024, // 2MB
};

export default function OndutyScreen() {
    const navigation = useNavigation();
    const dispatch = useDispatch();
    const { theme } = useAppTheme();
    const styles = useMemo(() => createStyles(theme), [theme]);

    const UserSelect = useSelector(state => state.UserDetails);
    const formState = useSelector(state => state.ondutyInput);

    useEffect(() => {
        setNewRelicUserContext(Boolean(UserSelect?.IDCARD || UserSelect?.UserId || UserSelect?.Id));
    }, [UserSelect]);

    // Local UI states
    const [photo, setPhoto] = useState(null);
    const [compressedPhoto, setCompressedPhoto] = useState(null);
    const [isCameraModal, setIsCameraModal] = useState(false);
    const [isBrowseModalOpen, setIsBrowseModalOpen] = useState(false);
    const [isStartKmModalOpen, setIsStartKmModalOpen] = useState(false);
    const [isEndKmModalOpen, setIsEndKmModalOpen] = useState(false);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [uploadProgress, setUploadProgress] = useState(0);
    const [submissionStage, setSubmissionStage] = useState('');
    const [categoryDropdownOpen, setCategoryDropdownOpen] = useState(false);
    const [trackingSyncTrigger, setTrackingSyncTrigger] = useState(0);
    const [trackingWarning, setTrackingWarning] = useState(null);

    // Queries
    const {
        data: docidData,
        error: docidError,
        refetch: refetchDocId,
    } = useGetDocIDQuery();
    const { data: data_IN, error: error_IN, refetch: refetchIn, isLoading: loadingIn } = useGetInQuery();
    useEffect(() => {
        if (error_IN) {
            recordNewRelicErrorEvent('OndutyScreen.useGetInQuery', error_IN);
            console.log('[OnDuty getIn ERROR]', JSON.stringify(error_IN));
        }
    }, [error_IN]);

    const trackingWarningShown = useRef(null);
    const trackingSyncQueue = useRef(Promise.resolve());
    const clearTrackingWarning = useCallback(() => {
        const hasTrackingWarning = trackingWarningShown.current !== null;
        trackingWarningShown.current = null;
        if (hasTrackingWarning) setTrackingWarning(null);
    }, []);
    const showTrackingWarning = useCallback((description, message = 'Live GPS unavailable') => {
        const warningKey = `${message}:${description}`;
        if (trackingWarningShown.current === warningKey) return;
        trackingWarningShown.current = warningKey;
        setTrackingWarning({ message, description });
    }, []);
    const onLocationTrackingError = useCallback(error => {
        console.warn('[OndutyScreen] Background GPS tracking error', {
            code: error?.code || null,
            message: error?.message || 'Unknown location error',
        });
        const code = String(error?.code || '').toUpperCase();
        if (code === 'API_ERROR') return;
        if (code === 'BACKGROUND_LOCATION_PERMISSION_REQUIRED') {
            showTrackingWarning(
                'Allow background location access in app settings so OnDuty can resume tracking after the app is closed.',
                'Background location permission required',
            );
        } else if (code.includes('PERMISSION')) {
            showTrackingWarning(
                'Allow location access for OnDuty tracking. If access is blocked, enable it in app settings.',
                'Location permission required',
            );
        } else if (code === 'LOCATION_DISABLED' || code === 'GPS_DISABLED') {
            showTrackingWarning(
                'Turn on device location services. OnDuty will resume tracking automatically.',
                'Location services disabled',
            );
        } else {
            showTrackingWarning(
                'OnDuty is active, but a fresh GPS update is unavailable. Tracking will retry automatically.',
            );
        }
    }, [showTrackingWarning]);
    const onLocationUpdate = useCallback(location => {
        if (isFreshOndutyLocationUpdate(location)) clearTrackingWarning();
    }, [clearTrackingWarning]);
    const { startTracking, stopTracking, hasActiveTracking } = useLocationTracker({
        onLocationUpdate,
        onError: onLocationTrackingError,
    });

    const activeTrackingDocId = data_IN?.data?.inout === 'IN'
        ? String(data_IN.data.docid || data_IN.data.docId || '')
        : '';
    useEffect(() => {
        if (loadingIn || error_IN) return undefined;

        let cancelled = false;
        const syncLocationTracking = async () => {
            if (cancelled) return;

            if (activeTrackingDocId) {
                const userId = String(UserSelect?.UserId || '');
                const compCode = String(UserSelect?.GCOMPCODE || '');
                if (!userId || !compCode) {
                    console.error('[OndutyScreen] Cannot start GPS tracking: employee or company ID is missing');
                    showTrackingWarning(
                        'OnDuty remains active, but GPS tracking cannot start because account details are missing.',
                        'Tracking setup unavailable',
                    );
                    return;
                }

                const started = await startTracking(userId, activeTrackingDocId, compCode);
                if (cancelled) return;
                if (!started) {
                    showTrackingWarning(
                        'OnDuty remains active, but the background GPS service could not start. Tracking will retry when available.',
                        'Background GPS tracking unavailable',
                    );
                }
                return;
            }

            if (await hasActiveTracking()) {
                if (cancelled) return;
                const stopped = await stopTracking();
                if (cancelled) return;
                if (!stopped) {
                    showTrackingWarning(
                        'OnDuty ended, but the background GPS service could not be stopped.',
                        'Background tracking cleanup issue',
                    );
                } else {
                    clearTrackingWarning();
                }
            } else {
                clearTrackingWarning();
            }
        };

        trackingSyncQueue.current = trackingSyncQueue.current
            .catch(error => {
                recordNewRelicErrorEvent('OndutyScreen.syncLocationTracking.previous', error);
            })
            .then(syncLocationTracking)
            .catch(error => {
                recordNewRelicErrorEvent('OndutyScreen.syncLocationTracking', error);
                console.error('[OndutyScreen] Could not sync background GPS tracking:', error?.message || error);
                showTrackingWarning(
                    'OnDuty remains active, but the background GPS service could not be updated.',
                    'Background tracking unavailable',
                );
            });

        return () => {
            cancelled = true;
        };
    }, [
        activeTrackingDocId,
        UserSelect?.UserId,
        UserSelect?.GCOMPCODE,
        loadingIn,
        error_IN,
        startTracking,
        stopTracking,
        hasActiveTracking,
        trackingSyncTrigger,
        clearTrackingWarning,
        showTrackingWarning,
    ]);

    useEffect(() => {
        let previousState = AppState.currentState;
        const subscription = AppState.addEventListener('change', nextState => {
            const returnedToForeground =
                previousState !== 'active' &&
                nextState === 'active';
            previousState = nextState;
            if (!returnedToForeground) return;

            refetchIn().catch(error => {
                recordNewRelicErrorEvent('OndutyScreen.refetchActiveSessionOnResume', error);
            });
            setTrackingSyncTrigger(value => value + 1);
        });
        return () => subscription.remove();
    }, [refetchIn]);

    const { data: reachedData, error: reachedError, refetch: refetchReached } = useGet_reachedQuery();
    const { data: allReasons, error: reasonsError, refetch: refetchAllReasons } = useGet_all_Onduty_reasonQuery();
    const { data: allVehicles, error: vehiclesError } = useGet__VechileQuery(
        {
            params: { where: JSON.stringify({ USEDBY: UserSelect?.EMPNAME }) },
        },
        { skip: !formState.isKmEntryEnabled }
    );

    // Query last recorded KM when KM entry is enabled and vehicle selected
    const { data: kmData, error: kmError } = useGet__vechilekmQuery(
        { VEHICLENO: formState.vechileno },
        { skip: !formState.isKmEntryEnabled || !formState.vechileno }
    );

    useEffect(() => {
        if (docidError) recordNewRelicErrorEvent('OndutyScreen.useGetDocIDQuery', docidError);
    }, [docidError]);

    useEffect(() => {
        if (reachedError) recordNewRelicErrorEvent('OndutyScreen.useGet_reachedQuery', reachedError);
    }, [reachedError]);

    useEffect(() => {
        if (reasonsError) recordNewRelicErrorEvent('OndutyScreen.useGet_all_Onduty_reasonQuery', reasonsError);
    }, [reasonsError]);

    useEffect(() => {
        if (vehiclesError) recordNewRelicErrorEvent('OndutyScreen.useGet__VechileQuery', vehiclesError);
    }, [vehiclesError]);

    useEffect(() => {
        if (kmError) recordNewRelicErrorEvent('OndutyScreen.useGet__vechilekmQuery', kmError);
    }, [kmError]);
    const lastRecordedKm = kmData?.data?.km || kmData?.data?.end_km || kmData?.data?.start_km;

    const approvalType = String(UserSelect?.approval || 'HOD').toUpperCase();
    const hod = String(UserSelect?.hod || '').trim();
    const hr = String(UserSelect?.hr || '').trim();

    const isHodMissing = (approvalType === 'HOD' || approvalType === 'BOTH') && (!hod || hod === 'null' || hod === 'undefined' || hod === '0');
    const isHrMissing = (approvalType === 'HR' || approvalType === 'BOTH') && (!hr || hr === 'null' || hr === 'undefined' || hr === '0');

    const authorityWarning = useMemo(() => {
        if (approvalType === 'BOTH' && isHodMissing && isHrMissing) {
            return {
                title: 'Reporting HOD Not Assigned',
            };
        }
        if (isHodMissing) {
            return {
                title: 'Reporting HOD Not Assigned',
            };
        }
        if (isHrMissing) {
            return {
                title: 'Reporting HR Not Assigned',
            };
        }
        return null;
    }, [approvalType, isHodMissing, isHrMissing]);

    const shouldFetchHod = (approvalType === 'HOD' || approvalType === 'BOTH') && Boolean(hod && hod !== 'null');
    const shouldFetchHr = (approvalType === 'HR' || approvalType === 'BOTH') && Boolean(hr && hr !== 'null');

    const { data: refToken, error: refreshTokenError } = useGet_refresh_tokenQuery();
    const { data: hodToken, error: hodTokenError } = useGet_hod_tokenQuery({
        params: { hod },
    }, { skip: !shouldFetchHod });
    const { data: hrToken, error: hrTokenError } = useGet_hod_tokenQuery({
        params: { hod: hr },
    }, { skip: !shouldFetchHr });

    useEffect(() => {
        if (refreshTokenError) {
            recordNewRelicErrorEvent('OndutyScreen.useGet_refresh_tokenQuery', refreshTokenError);
        }
    }, [refreshTokenError]);

    useEffect(() => {
        if (hodTokenError) recordNewRelicErrorEvent('OndutyScreen.useGet_hod_tokenQuery.hod', hodTokenError);
    }, [hodTokenError]);

    useEffect(() => {
        if (hrTokenError) recordNewRelicErrorEvent('OndutyScreen.useGet_hod_tokenQuery.hr', hrTokenError);
    }, [hrTokenError]);
    // Onduty Submit Hook
    const { handleSubmitIN, handleSubmitOUT, handleReached, cancelLocationAttempt } = useOndutySubmit({
        setSubmissionStage,
        setIsSubmitting,
        setCompressedPhoto,
        setUploadProgress,
        refetchAllReasons,
        refetchFCMTokens: {
            refToken: refToken?.data?.token,
            hodFCMToken: hodToken?.data?.fcm,
            hrFCMToken: hrToken?.data?.fcm,
            approvalType,
        },
        navigation,
    });

    // ── Sync KM Entry Setting from AsyncStorage on mount ────────────────────────
    useEffect(() => {
        async function syncKmSetting() {
            const isEnabled = await getKmEntrySetting();
            dispatch(setKmEntryEnabled(isEnabled));
        }
        syncKmSetting();
    }, [dispatch]);

    // ── Initial DocID Setup ─────────────────────────────────────────────────────
    useEffect(() => {
        if (docidData?.data?.count && UserSelect?.GCOMPCODE) {
            const count = String(docidData.data.count).padStart(6, '0');
            const docid = `${UserSelect.GCOMPCODE}/OND-${count}`;
            dispatch(setOndutyDocId({
                docid,
                docdate: formatDateTimeInIST(new Date()),
                idcard: UserSelect.UserId,
                empname: UserSelect.EMPNAME,
            }));
        }
    }, [docidData, UserSelect, dispatch]);

    // ── Reason Options Setup ────────────────────────────────────────────────────
    useEffect(() => {
        if (allReasons?.data) {
            dispatch(setOndutyField({ category_options: allReasons.data }));
        }
    }, [allReasons, dispatch]);

    // ── Vehicles Options Setup ──────────────────────────────────────────────────
    useEffect(() => {
        if (allVehicles?.data && allVehicles.data.length > 0) {
            dispatch(setOndutyField({ category_vechileno: allVehicles.data }));
            if (allVehicles.data.length === 1) {
                dispatch(setOndutyField({ vechileno: allVehicles.data[0].vechileno }));
            }
        }
    }, [allVehicles, dispatch]);

    // ── Socket Approval Notification ───────────────────────────────────────────
    useEffect(() => {
        if (!UserSelect?.UserId || !socket?.connected) return;
        const ev = `get_Onduty_Approval_status:${UserSelect.GCOMPCODE}${UserSelect.UserId}`;
        const handler = () => {
            refetchIn();
            refetchReached();
        };
        socket.on(ev, handler);
        return () => socket.off(ev, handler);
    }, [UserSelect, socket?.connected, refetchIn, refetchReached]);

    // ── Image Processing & Compression ─────────────────────────────────────────
    const handleImageProcessing = async (imageUri) => {
        try {
            const cleanUri = imageUri.replace('file://', '');
            const stat = await RNBlobUtil.fs.stat(cleanUri);
            if (stat.size <= IMAGE_CONFIG.maxFileSize) {
                return imageUri;
            }
            const ratio = Math.sqrt(IMAGE_CONFIG.maxFileSize / stat.size);
            const targetWidth = Math.floor(IMAGE_CONFIG.maxWidth * ratio);
            const targetHeight = Math.floor(IMAGE_CONFIG.maxHeight * ratio);

            const resized = await ImageResizer.createResizedImage(
                imageUri,
                targetWidth,
                targetHeight,
                IMAGE_CONFIG.format,
                IMAGE_CONFIG.quality,
                0,
                null,
                false,
                { mode: 'stretch' }
            );
            return resized.uri;
        } catch (e) {
            recordNewRelicErrorEvent('OndutyScreen.handleImageProcessing', e);
            console.error('[Image Processing Error]:', e);
            return imageUri;
        }
    };

    const handlePictureTaken = async (imageUri) => {
        try {
            setIsCameraModal(false);
            const processed = await handleImageProcessing(imageUri);
            setPhoto(imageUri);
            setCompressedPhoto(processed);
        } catch (error) {
            recordNewRelicErrorEvent('OndutyScreen.handlePictureTaken', error);
            showMessage({ message: 'Image Error', description: 'Failed to process photo.', type: 'danger' });
        }
    };

    // ── Field Change Handlers ───────────────────────────────────────────────────
    const onSelectCategory = (val) => {
        const value = typeof val === 'function' ? val(formState.category) : val;
        dispatch(setOndutyField({ category: value }));
    };

    const onSelectVehicle = (val) => {
        const value = typeof val === 'function' ? val(formState.vechileno) : val;
        dispatch(setOndutyField({ vechileno: value }));
    };

    const onChangeOthers = (text) => {
        dispatch(setOndutyField({ others: text }));
    };

    const onChangeStartKm = (val) => {
        dispatch(setOndutyField({ start_km: val }));
    };

    const onChangeEndKm = (val) => {
        dispatch(setOndutyField({ end_km: val }));
    };

    const onChangeReachedKm = (val) => {
        dispatch(setOndutyField({ reached_km: val }));
    };

    const handleStartOnduty = async () => {
        if (formState.isKmEntryEnabled) {
            const hasVehicle = Boolean(formState.vechileno);
            const hasStartKm = Boolean(formState.start_km && String(formState.start_km).trim() !== '');
            if (!hasVehicle || !hasStartKm) {
                setIsStartKmModalOpen(true);
                return;
            }
        }
        handleSubmitIN(compressedPhoto);
    };

    const handleStartKmConfirm = ({ vehicle, startKm: enteredKm }) => {
        if (vehicle) dispatch(setOndutyField({ vechileno: vehicle }));
        if (enteredKm) dispatch(setOndutyField({ start_km: enteredKm }));
    };

    // ── Render States ───────────────────────────────────────────────────────────

    // 1. Full Submission Loading Overlay
    if (isSubmitting) {
        return (
            <View style={styles.centerContainer}>
                <View style={styles.loadingCard}>
                    <View style={styles.loadingIconCircle}>
                        <ActivityIndicator size="large" color={theme.colors.brand} />
                    </View>
                    <Text style={styles.loadingTitle}>Submitting OnDuty</Text>
                    <Text style={styles.loadingSubtitle}>{submissionStage || 'Syncing trip details...'}</Text>
                    {['Fetching location...', 'Resolving address...', 'Checking location permission...', 'Checking device location...'].includes(submissionStage) && (
                        <TouchableOpacity style={styles.retryBtn} onPress={cancelLocationAttempt}>
                            <Text style={styles.retryBtnText}>Cancel</Text>
                        </TouchableOpacity>
                    )}
                    <View style={styles.progressBarBackground}>
                        <View style={[styles.progressBarFill, { width: `${Math.max(uploadProgress, 15)}%` }]} />
                    </View>
                </View>
            </View>
        );
    }

    // 2. Network Error State
    if (error_IN) {
        return (
            <View style={styles.centerContainer}>
                <View style={styles.errorCard}>
                    <MaterialCommunityIcons name="wifi-off" size={48} color={theme.colors.danger} />
                    <Text style={styles.errorTitle}>Connection Error</Text>
                    <Text style={styles.errorSubtitle}>Unable to connect to OnDuty service. Please check your network connection.</Text>
                    <TouchableOpacity style={styles.retryBtn} onPress={() => refetchIn()}>
                        <Text style={styles.retryBtnText}>Retry Connection</Text>
                    </TouchableOpacity>
                </View>
            </View>
        );
    }

    // 3. Initial Loading State
    if (loadingIn && !data_IN) {
        return (
            <View style={styles.centerContainer}>
                <ActivityIndicator size="large" color={theme.colors.brand} />
                <Text style={styles.initLoadingText}>Loading OnDuty session...</Text>
            </View>
        );
    }

   

    return (
        <View style={styles.container}>
            <ScrollView
                contentContainerStyle={styles.scrollContent}
                keyboardShouldPersistTaps="handled"
                showsVerticalScrollIndicator={false}
            >
                {activeTrackingDocId && trackingWarning && (
                    <View style={styles.warningBanner}>
                        <MaterialCommunityIcons name="alert-circle-outline" size={22} color={theme.colors.warning} />
                        <View style={styles.warningBannerTextGroup}>
                            <Text style={styles.warningBannerTitle}>{trackingWarning.message}</Text>
                            <Text style={styles.warningBannerDesc}>{trackingWarning.description}</Text>
                        </View>
                    </View>
                )}
                {/* 1. Trip Reached Office State */}
                {reachedData?.data?.docid && reachedData?.data?.inout === 'OUT' ? (
                    <OndutyReachedTrip
                        reachedData={reachedData.data}
                        onConfirmReached={handleReached}
                        isSubmitting={isSubmitting}
                        isKmEntryEnabled={formState.isKmEntryEnabled}
                        reachedKm={formState.reached_km}
                        onChangeReachedKm={onChangeReachedKm}
                        onOpenEndKmModal={() => setIsEndKmModalOpen(true)}
                    />
                ) : data_IN?.data?.docid && data_IN?.data?.inout === 'IN' ? (
                    /* 2. Active Trip (IN) State */
                    <OndutyActiveTrip
                        tripData={data_IN.data}
                        onSubmitOut={handleSubmitOUT}
                        isSubmitting={isSubmitting}
                        isKmEntryEnabled={formState.isKmEntryEnabled}
                    />
                ) : (
                    /* 3. New Entry Form State */
                    <>
                        {authorityWarning && (
                            <View style={styles.warningBanner}>
                                <MaterialCommunityIcons name="alert-circle-outline" size={22} color={theme.colors.warning} />
                                <View style={styles.warningBannerTextGroup}>
                                    <Text style={styles.warningBannerTitle}>{authorityWarning.title}</Text>
                                </View>
                            </View>
                        )}
                        <OndutyEntryForm
                            docId={formState.docid}
                            categoryOptions={formState.category_options}
                            selectedCategory={formState.category}
                            onSelectCategory={onSelectCategory}
                            categoryDropdownOpen={categoryDropdownOpen}
                            setCategoryDropdownOpen={setCategoryDropdownOpen}
                            othersText={formState.others}
                            onChangeOthers={onChangeOthers}
                            // KM Entry Props (Conditional)
                            isKmEntryEnabled={formState.isKmEntryEnabled}
                            vehicleOptions={formState.category_vechileno}
                            selectedVehicle={formState.vechileno}
                            startKm={formState.start_km}
                            lastRecordedKm={lastRecordedKm}
                            onOpenKmModal={() => setIsStartKmModalOpen(true)}
                            // Photo & Submit
                            photoUri={compressedPhoto}
                            onOpenCamera={() => setIsCameraModal(true)}
                            onSubmitIN={handleStartOnduty}
                            isSubmitting={isSubmitting}
                            isAdmin={UserSelect?.isAdmin === 1 || UserSelect?.isAdmin === true}
                            onOpenBrowseModal={() => setIsBrowseModalOpen(true)}
                        />
                    </>
                )}
            </ScrollView>

            {/* Start KM Modal */}
            <OndutyStartKmModal
                visible={isStartKmModalOpen}
                onClose={() => setIsStartKmModalOpen(false)}
                vehicleOptions={formState.category_vechileno}
                selectedVehicle={formState.vechileno}
                onSelectVehicle={onSelectVehicle}
                startKm={formState.start_km}
                onChangeStartKm={onChangeStartKm}
                lastRecordedKm={lastRecordedKm}
                onConfirm={handleStartKmConfirm}
            />

            {/* End KM Modal */}
            <OndutyEndKmModal
                visible={isEndKmModalOpen}
                onClose={() => setIsEndKmModalOpen(false)}
                reachedData={reachedData?.data}
                reachedKm={formState.reached_km}
                onChangeReachedKm={onChangeReachedKm}
                onConfirmReached={handleReached}
                isSubmitting={isSubmitting}
            />

            {/* Camera Modal */}
            <CameraModal
                visible={isCameraModal}
                setVisible={setIsCameraModal}
                onPictureTaken={handlePictureTaken}
            />

            {/* Admin Browse / Modification Modal */}
            <OndutyModificationModal
                visible={isBrowseModalOpen}
                onClose={() => setIsBrowseModalOpen(false)}
            />
        </View>
    );
}

const createStyles = theme => StyleSheet.create({
    container: {
        flex: 1,
        backgroundColor: theme.colors.background,
    },
    scrollContent: {
        paddingHorizontal: theme.layout.screenGutter,
        paddingTop: theme.spacing.md + 2,
        paddingBottom: theme.spacing.xxxl,
    },
    centerContainer: {
        flex: 1,
        backgroundColor: theme.colors.background,
        justifyContent: 'center',
        alignItems: 'center',
        padding: theme.spacing.xxl,
    },
    loadingCard: {
        backgroundColor: theme.colors.surface,
        borderRadius: theme.radii.xl,
        padding: theme.spacing.xxxl,
        alignItems: 'center',
        width: '100%',
        borderWidth: 1,
        borderColor: theme.colors.borderSubtle,
        shadowColor: theme.colors.shadow,
        shadowOffset: { width: 0, height: 4 },
        shadowOpacity: theme.isDark ? 0.32 : 0.08,
        shadowRadius: 12,
        elevation: 4,
    },
    loadingIconCircle: {
        width: theme.controlSizes.avatarXl - 8,
        height: theme.controlSizes.avatarXl - 8,
        borderRadius: theme.radii.circle,
        backgroundColor: theme.colors.brandSoft,
        justifyContent: 'center',
        alignItems: 'center',
        marginBottom: theme.spacing.lg,
    },
    loadingTitle: {
        ...theme.typography.h3,
        color: theme.colors.text,
        marginBottom: theme.spacing.xs + 2,
    },
    loadingSubtitle: {
        ...theme.typography.bodySmall,
        color: theme.colors.textMuted,
        textAlign: 'center',
        marginBottom: theme.spacing.xl,
    },
    progressBarBackground: {
        width: '100%',
        height: 6,
        backgroundColor: theme.colors.surfaceSunken,
        borderRadius: 4,
        overflow: 'hidden',
    },
    progressBarFill: {
        height: '100%',
        backgroundColor: theme.colors.brand,
        borderRadius: 4,
    },
    errorCard: {
        backgroundColor: theme.colors.surface,
        borderRadius: theme.radii.xl,
        padding: theme.spacing.xxxl,
        alignItems: 'center',
        width: '100%',
        borderWidth: 1,
        borderColor: theme.colors.borderSubtle,
        elevation: 3,
    },
    errorTitle: {
        ...theme.typography.h3,
        color: theme.colors.text,
        marginTop: theme.spacing.md,
        marginBottom: theme.spacing.xs + 2,
    },
    errorSubtitle: {
        ...theme.typography.bodySmall,
        color: theme.colors.textMuted,
        textAlign: 'center',
        marginBottom: theme.spacing.xl,
    },
    retryBtn: {
        backgroundColor: theme.colors.brand,
        paddingHorizontal: theme.spacing.xl,
        paddingVertical: theme.spacing.md,
        borderRadius: theme.radii.md,
    },
    retryBtnText: {
        ...theme.typography.button,
        color: theme.colors.brandContrast,
    },
    initLoadingText: {
        marginTop: theme.spacing.md + 2,
        ...theme.typography.bodySmall,
        color: theme.colors.textMuted,
    },
    warningBanner: {
        flexDirection: 'row',
        alignItems: 'flex-start',
        backgroundColor: theme.colors.warningSoft,
        borderColor: theme.colors.warning,
        borderWidth: 1,
        borderRadius: theme.radii.lg,
        padding: theme.spacing.md,
        marginBottom: theme.spacing.lg,
    },
    warningBannerTextGroup: {
        flex: 1,
        marginLeft: theme.spacing.sm,
    },
    warningBannerTitle: {
        ...theme.typography.label,
        fontFamily: theme.typography.fontBold,
        color: theme.colors.warning,
        marginBottom: 2,
    },
    warningBannerDesc: {
        ...theme.typography.caption,
        color: theme.colors.textMuted,
        lineHeight: 18,
    },
});
