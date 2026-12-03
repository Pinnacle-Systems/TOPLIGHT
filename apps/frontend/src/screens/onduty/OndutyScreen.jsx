import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import {
    View,
    Text,
    StyleSheet,
    ScrollView,
    ActivityIndicator,
    TouchableOpacity,
    Alert,
    Platform,
    Linking,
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
    setOndutyLocation,
    setOndutyDocId,
    setKmEntryEnabled,
} from '../../store/slices/ondutyInputSlice';

// Utilities
import {
    getCurrentLocationAsync,
    requestLocationPermission,
    openDeviceLocationSettings,
} from '../../components/Utils/CustomLocation';
import { CustomNavigation } from '../../components/Utils/NavigationRef';
import { getKmEntrySetting } from '../../utils/kmSettings';
import socket from '../../utils/Socket';

// Custom Hooks
import { useLocationTracker } from './hooks/useLocationTracker';
import { useOndutySubmit } from './hooks/useOndutySubmit';

// Components
import OndutyActiveTrip from './OndutyActiveTrip';
import OndutyReachedTrip from './OndutyReachedTrip';
import OndutyEntryForm from './OndutyEntryForm';
import OndutyModificationModal from './OndutyModificationModal';
import OndutyStartKmModal from './OndutyStartKmModal';
import OndutyEndKmModal from './OndutyEndKmModal';
import CameraModal from '../../components/Modal/CameraModal';
import { useAppTheme } from '../../theme';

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

    // Local UI states
    const [photo, setPhoto] = useState(null);
    const [compressedPhoto, setCompressedPhoto] = useState(null);
    const [isCameraModal, setIsCameraModal] = useState(false);
    const [isBrowseModalOpen, setIsBrowseModalOpen] = useState(false);
    const [isStartKmModalOpen, setIsStartKmModalOpen] = useState(false);
    const [isEndKmModalOpen, setIsEndKmModalOpen] = useState(false);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [uploadProgress, setUploadProgress] = useState(0);
    const [loadingLocation, setLoadingLocation] = useState(false);
    const [categoryDropdownOpen, setCategoryDropdownOpen] = useState(false);

    // Queries
    const { data: docidData, refetch: refetchDocId } = useGetDocIDQuery();
    const { data: data_IN, error: error_IN, refetch: refetchIn, isLoading: loadingIn } = useGetInQuery();
    // TEMP DEBUG: remove after diagnosing the OnDuty connection error
    useEffect(() => {
        if (error_IN) console.log('[OnDuty getIn ERROR]', JSON.stringify(error_IN));
    }, [error_IN]);
    const { data: reachedData, refetch: refetchReached } = useGet_reachedQuery();
    const { data: allReasons, refetch: refetchAllReasons } = useGet_all_Onduty_reasonQuery();
    const { data: allVehicles } = useGet__VechileQuery(
        {
            params: { where: JSON.stringify({ USEDBY: UserSelect?.EMPNAME }) },
        },
        { skip: !formState.isKmEntryEnabled }
    );

    // Query last recorded KM when KM entry is enabled and vehicle selected
    const { data: kmData } = useGet__vechilekmQuery(
        { VEHICLENO: formState.vechileno },
        { skip: !formState.isKmEntryEnabled || !formState.vechileno }
    );
    const lastRecordedKm = kmData?.data?.km || kmData?.data?.end_km || kmData?.data?.start_km;

    const approvalType = String(UserSelect?.approval || 'HOD').toUpperCase();
    const hod = String(UserSelect?.hod || '').trim();
    const hr = String(UserSelect?.hr || '').trim();

    const isHodMissing = (approvalType === 'HOD' || approvalType === 'BOTH') && (!hod || hod === 'null' || hod === 'undefined' || hod === '0');
    const isHrMissing = (approvalType === 'HR' || approvalType === 'BOTH') && (!hr || hr === 'null' || hr === 'undefined' || hr === '0');

    const authorityWarning = useMemo(() => {
        if (approvalType === 'BOTH' && isHodMissing && isHrMissing) {
            return {
                title: 'Reporting HOD and HR Not Assigned',
                desc: 'Your profile is configured for dual HOD and HR approval in User Control, but neither an HOD nor an HR is assigned. Please ask your administrator to assign your reporting authorities.',
            };
        }
        if (isHodMissing) {
            return {
                title: 'Reporting HOD Not Assigned',
                desc: approvalType === 'BOTH'
                    ? 'Your profile requires dual HOD and HR approval, but no reporting HOD is assigned. Please ask your administrator to assign an HOD in User Control.'
                    : 'Your profile is configured for HOD approval, but no reporting HOD is assigned. OnDuty requests require an HOD for approval. Please ask your administrator to assign an HOD in User Control.',
            };
        }
        if (isHrMissing) {
            return {
                title: 'Reporting HR Not Assigned',
                desc: approvalType === 'BOTH'
                    ? 'Your profile requires dual HOD and HR approval, but no reporting HR is assigned. Please ask your administrator to assign an HR in User Control.'
                    : 'Your profile is configured for HR approval, but no reporting HR is assigned. OnDuty requests require an HR for approval. Please ask your administrator to assign an HR in User Control.',
            };
        }
        return null;
    }, [approvalType, isHodMissing, isHrMissing]);

    const shouldFetchHod = (approvalType === 'HOD' || approvalType === 'BOTH') && Boolean(hod && hod !== 'null');
    const shouldFetchHr = (approvalType === 'HR' || approvalType === 'BOTH') && Boolean(hr && hr !== 'null');

    const { data: refToken } = useGet_refresh_tokenQuery();
    const { data: hodToken } = useGet_hod_tokenQuery({
        params: { hod },
    }, { skip: !shouldFetchHod });
    const { data: hrToken } = useGet_hod_tokenQuery({
        params: { hod: hr },
    }, { skip: !shouldFetchHr });

    // Location Tracker Hook (persistent background service)
    const { startTracking, stopTracking } = useLocationTracker({
        autoRestartOnMount: true,
        onError: (err) => console.warn('[LocationTracker Error]', err),
    });

    // Onduty Submit Hook
    const { handleSubmitIN, handleSubmitOUT, handleReached } = useOndutySubmit({
        onStartTracking: startTracking,
        onStopTracking: stopTracking,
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
                docdate: new Date().toISOString(),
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

    const isAlertShowingRef = useRef(false);
    const isCheckingLocationRef = useRef(false);

    // ── Helper to navigate back to Home screen on cancel ─────────────────────────
    const goBackToHome = useCallback(() => {
        isAlertShowingRef.current = false;
        try {
            navigation.navigate('HOME');
        } catch {
            try {
                CustomNavigation('HOME');
            } catch {
                if (navigation.canGoBack()) {
                    navigation.goBack();
                }
            }
        }
    }, [navigation]);

    // ── Show Location Required Alert (Forces enable; on cancel -> Home) ─────────
    const showLocationRequiredAlert = useCallback((title, message, isPermission = false) => {
        if (isAlertShowingRef.current) return;
        isAlertShowingRef.current = true;

        Alert.alert(
            title,
            message,
            [
                {
                    text: 'Cancel',
                    style: 'cancel',
                    onPress: () => {
                        goBackToHome();
                    },
                },
                {
                    text: isPermission ? 'Open Settings' : 'Turn On Location',
                    onPress: async () => {
                        isAlertShowingRef.current = false;
                        if (isPermission) {
                            try {
                                await Linking.openSettings();
                            } catch {
                                await openDeviceLocationSettings();
                            }
                        } else {
                            await openDeviceLocationSettings();
                        }
                    },
                },
            ],
            {
                cancelable: true,
                onDismiss: () => {
                    goBackToHome();
                },
            }
        );
    }, [goBackToHome]);

    // ── Force Check & Request Location ──────────────────────────────────────────
    const checkAndForceEnableLocation = useCallback(async () => {
        if (isCheckingLocationRef.current) return false;
        isCheckingLocationRef.current = true;
        setLoadingLocation(true);

        try {
            // 1. Check & Request Permissions
            const hasPermission = await requestLocationPermission();
            if (!hasPermission) {
                setLoadingLocation(false);
                isCheckingLocationRef.current = false;
                showLocationRequiredAlert(
                    'Location Permission Required',
                    'OnDuty trips require location permission to track your travel. Please grant permission in settings to proceed.',
                    true
                );
                return false;
            }

            // 2. Fetch coordinates (triggers Google Play Services location dialog if GPS is off)
            const coords = await getCurrentLocationAsync(10000);
            const lat = Number(coords?.latitude) || 0;
            const lon = Number(coords?.longitude) || 0;
            const hasCoords = lat !== 0 || lon !== 0;

            if (!hasCoords || coords?.address === 'Location unavailable' || coords?.address === 'Location permission not granted') {
                setLoadingLocation(false);
                isCheckingLocationRef.current = false;
                const isPerm = coords?.permissionDenied || false;
                showLocationRequiredAlert(
                    isPerm ? 'Location Permission Required' : 'Location Required',
                    isPerm
                        ? 'OnDuty requires location permission to track your trip. Please enable permission in settings.'
                        : 'Device location (GPS) is turned off or unavailable. OnDuty requires location to be enabled to start your trip. Please turn on location.',
                    isPerm
                );
                return false;
            }

            // 3. Valid coordinates obtained!
            let resolvedAddress = 'Location unavailable';
            if (coords?.address && coords.address !== 'Location unavailable' && !coords.address.includes('Unknown')) {
                resolvedAddress = coords.address;
            } else if (hasCoords) {
                resolvedAddress = `Near ${lat.toFixed(4)}, ${lon.toFixed(4)}`;
            }

            dispatch(setOndutyLocation({
                latitude: lat,
                longitude: lon,
                address: resolvedAddress,
            }));
            isAlertShowingRef.current = false;
            return true;
        } catch (err) {
            console.log('[OndutyScreen] Location fetch error:', err?.message);
            showLocationRequiredAlert(
                'Location Required',
                'Unable to detect your location. Please ensure GPS / Location is turned on to proceed.',
                false
            );
            return false;
        } finally {
            setLoadingLocation(false);
            isCheckingLocationRef.current = false;
        }
    }, [dispatch, showLocationRequiredAlert]);

    // ── Check on initial mount for new entry ────────────────────────────────────
    useEffect(() => {
        if (loadingIn) return;
        // Only run for new entry form (no active or reached trip)
        if (!data_IN?.data?.docid && !reachedData?.data?.docid) {
            checkAndForceEnableLocation();
        }
    }, [loadingIn, data_IN?.data?.docid, reachedData?.data?.docid, checkAndForceEnableLocation]);

    // ── AppState Listener: Re-verify when user returns from Settings ────────────
    useEffect(() => {
        const subscription = AppState.addEventListener('change', nextAppState => {
            if (nextAppState === 'active') {
                if (!data_IN?.data?.docid && !reachedData?.data?.docid) {
                    const numLat = Number(formState.latitude) || 0;
                    const numLon = Number(formState.longitude) || 0;
                    if (numLat === 0 && numLon === 0) {
                        checkAndForceEnableLocation();
                    }
                }
            }
        });
        return () => {
            subscription.remove();
        };
    }, [checkAndForceEnableLocation, data_IN, reachedData, formState.latitude, formState.longitude]);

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
        } catch {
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
        const numLat = Number(formState.latitude) || 0;
        const numLon = Number(formState.longitude) || 0;
        const hasValidLocation = (numLat !== 0 || numLon !== 0) &&
            formState.address &&
            formState.address !== 'Location unavailable' &&
            formState.address !== 'Location Unavailable';

        if (!hasValidLocation) {
            const isOk = await checkAndForceEnableLocation();
            if (!isOk) {
                return;
            }
        }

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
                    <Text style={styles.loadingSubtitle}>Syncing trip details and initializing background GPS tracking...</Text>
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
                                    <Text style={styles.warningBannerDesc}>{authorityWarning.desc}</Text>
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
                            // Location Props
                            locationAddress={formState.address}
                            latitude={formState.latitude}
                            longitude={formState.longitude}
                            loadingLocation={loadingLocation}
                            onRefreshLocation={checkAndForceEnableLocation}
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
