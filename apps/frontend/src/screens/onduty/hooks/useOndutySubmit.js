/**
 * useOndutySubmit.js
 *
 * Encapsulates ALL submission logic for:
 *   1. handleSubmitIN  - Start OnDuty (IN)
 *   2. handleSubmitOUT - Checkout from OnDuty (OUT)
 *   3. handleReached   - Confirm reached office
 */
import { useRef, useCallback, useEffect } from 'react';
import { Alert, AppState, Linking } from 'react-native';
import { useDispatch, useSelector } from 'react-redux';
import { showMessage } from 'react-native-flash-message';
import { API_URL as BASE_URL } from '@env';

import { resetOndutyForm } from '../../../store/slices/ondutyInputSlice';
import {
    useRequestOndutyOutMutation,
    useRequestReachedOutMutation,
    useGetDocIDQuery,
    useGetInQuery,
    useGet__VechileQuery,
} from '../../../store/api/OndutyApi';
import { openDeviceLocationSettings } from '../../../components/Utils/CustomLocation';
import { fetchFreshOndutyLocation, getOndutyFixFailureCode, locationFailure, LOCATION_ERROR, LOCATION_ERROR_MESSAGES, PERMISSION_ERROR } from '../../../components/Utils/OndutyLiveLocation';
import { _FCM_SENDER } from '../../../components/Utils/FCM';
import socket from '../../../utils/Socket';
import { formatUserFriendlyError } from '../../../utils/userFriendlyError';
import { formatDateTimeInIST } from '../../../utils/istDateUtils';
import { CustomNavigation } from '../../../components/Utils/NavigationRef';
import {
    recordNewRelicErrorEvent,
    setNewRelicUserContext,
} from '../../../utils/NewRelicLogger';
import { hasValidOndutyOutCoordinates } from '../utils/ondutyCoordinates';

const ONDUTY_API = `${BASE_URL.replace(/\/$/, '')}/onduty/requestOnduty`;

export function useOndutySubmit({
    setSubmissionStage,
    setIsSubmitting,    // local state setter
    setUploadProgress,  // local state setter
    refetchFCMTokens,   // { refToken, hodFCMToken }
    setCompressedPhoto,  // local state setter for compressed photo URI
    navigation,         // react-navigation object
}) {
    const dispatch = useDispatch();
    const isSubmittingRef = useRef(false);
    const attemptRef = useRef(null);
    const retryRef = useRef(null);
    const handleSubmitOUTRef = useRef(null);
    const cancelLocationAttempt = useCallback(() => {
        const attempt = attemptRef.current;
        if (attempt && !attempt.sent) attempt.controller.abort();
    }, []);

    useEffect(() => {
        const unsubscribe = navigation?.addListener?.('blur', cancelLocationAttempt);
        const subscription = AppState.addEventListener('change', state => {
            const attempt = attemptRef.current;
            // The permission helper waits briefly for the OS dialog to return.
            // A navigation blur/unmount still cancels this attempt. Once acquisition
            // starts, backgrounding aborts the attempt and removes its GPS callback.
            if (state !== 'active' && attempt && attempt.stage !== 'Checking location permission...') {
                cancelLocationAttempt();
            }
        });
        return () => {
            unsubscribe?.();
            subscription.remove();
            cancelLocationAttempt();
        };
    }, [navigation, cancelLocationAttempt]);

    const showLocationFailure = useCallback((error, photoUri) => {
        if (error?.kind === 'cancelled' || !navigation?.isFocused?.() || AppState.currentState !== 'active') return;
        const permission = error?.kind === 'permission' || error?.kind === 'blocked';
        const buttons = [{ text: 'Cancel', style: 'cancel' }];
        if (error?.kind === 'blocked') {
            buttons.push({
                text: 'Open Settings',
                onPress: () => Linking.openSettings().catch(settingsError => {
                    recordNewRelicErrorEvent('useOndutySubmit.showLocationFailure.openSettings', settingsError);
                }),
            });
        } else if (error?.kind === 'gps-disabled') {
            buttons.push({ text: 'Turn On Location', onPress: () => openDeviceLocationSettings() });
        }
        buttons.push({ text: 'Retry', onPress: () => retryRef.current?.(photoUri) });
        const failureMessage = permission
            ? PERMISSION_ERROR
            : (LOCATION_ERROR_MESSAGES[error?.code] || LOCATION_ERROR);
        Alert.alert(permission ? 'Location Permission Required' : 'Location Required',
            failureMessage, buttons, { cancelable: true });
    }, [navigation]);

    const UserSelect = useSelector(st => st?.UserDetails);
    const formState = useSelector(st => st?.ondutyInput);

    useEffect(() => {
        setNewRelicUserContext(Boolean(UserSelect?.IDCARD || UserSelect?.UserId || UserSelect?.Id));
    }, [UserSelect]);

    const { refetch: refetchDocId } = useGetDocIDQuery();
    const { refetch: refetchIn } = useGetInQuery();
    const { refetch: refetchVehicles } = useGet__VechileQuery(
        {
            params: { where: JSON.stringify({ USEDBY: UserSelect?.EMPNAME }) },
        },
        { skip: !formState?.isKmEntryEnabled }
    );

    const [requestOndutyOut] = useRequestOndutyOutMutation();
    const [requestReachedOut] = useRequestReachedOutMutation();

    // ── Helper: refetch all and reset form ────────────────────────────────────
    const refreshAndReset = useCallback(async () => {
        dispatch(resetOndutyForm());
        const refetches = [refetchIn(), refetchDocId()];
        if (formState?.isKmEntryEnabled) {
            refetches.push(refetchVehicles());
        }
        await Promise.allSettled(refetches);
    }, [dispatch, refetchIn, refetchVehicles, refetchDocId, formState?.isKmEntryEnabled]);

    // ── Submit IN ──────────────────────────────────────────────────────────────
    const handleSubmitIN = useCallback(async (compressedPhotoUri) => {
        if (isSubmittingRef.current) return;

        if (!compressedPhotoUri) {
            showMessage({ message: 'Photo Required', description: 'Please capture a photo.', type: 'warning' });
            return;
        }

        if (!UserSelect?.UserId) {
            showMessage({
                message: 'Employee ID Missing',
                description: 'Your employee ID is missing from your profile. Please log out and sign in again, or contact your administrator.',
                type: 'danger',
                duration: 4500,
            });
            return;
        }

        const approvalType = String(UserSelect?.approval || 'HOD').toUpperCase();
        const hod = String(UserSelect?.hod || '').trim();
        const hr = String(UserSelect?.hr || '').trim();

        const isHodMissing = (approvalType === 'HOD' || approvalType === 'BOTH') && (!hod || hod === 'null' || hod === '0');
        const isHrMissing = (approvalType === 'HR' || approvalType === 'BOTH') && (!hr || hr === 'null' || hr === '0');

        if (approvalType === 'BOTH' && isHodMissing && isHrMissing && UserSelect?.level !== "admin") {
            showMessage({
                message: 'Reporting HOD Not Assigned',
                type: 'danger',
                duration: 5000,
            });
            return;
        }
        if (isHodMissing && UserSelect?.level !== "admin") {
            showMessage({
                message: 'Reporting HOD Not Assigned',
                type: 'danger',
                duration: 5000,
            });
            return;
        }
        if (isHrMissing && UserSelect?.level !== "admin") {
            showMessage({
                message: 'Reporting HR Not Assigned',
                description: approvalType === 'BOTH'
                    ? 'Your profile requires dual HOD and HR approval, but no reporting HR is assigned. Please contact your administrator in User Control.'
                    : 'Your profile is configured for HR approval, but no reporting HR is assigned. OnDuty requests require an HR for approval. Please contact your administrator in User Control.',
                type: 'danger',
                duration: 5000,
            });
            return;
        }

        if (!formState.category) {
            showMessage({ message: 'Reason Required', description: 'Please select a category.', type: 'warning' });
            return;
        }

        isSubmittingRef.current = true;
        setIsSubmitting(true);
        setUploadProgress(0);
        const attempt = { controller: new AbortController(), stage: '', sent: false, saved: false };
        attemptRef.current = attempt;
        const onStage = stage => {
            attempt.stage = stage;
            setSubmissionStage(stage);
        };
        const ensureAttempt = () => {
            if (attempt.controller.signal.aborted || !navigation?.isFocused?.() || AppState.currentState !== 'active') {
                throw locationFailure('cancelled');
            }
        };

        try {
            onStage('Checking active OnDuty session...');
            const activeSessionQuery = await refetchIn();
            ensureAttempt();
            if (activeSessionQuery?.error) {
                recordNewRelicErrorEvent('useOndutySubmit.handleSubmitIN.refetchActiveSession', activeSessionQuery.error);
            }
            if (activeSessionQuery.error || activeSessionQuery.data?.status !== 1) {
                showMessage({
                    message: 'Data Fetch Failed',
                    description: 'Unable to verify your active OnDuty session. Please try again.',
                    type: 'danger',
                });
                return;
            }

            const activeSession = activeSessionQuery.data?.data;
            if (activeSession?.docid && activeSession?.inout === 'IN') {
                showMessage({
                    message: 'Incomplete OnDuty Session',
                    description: `Session ${activeSession.docid} is still checked in. Check it out before starting another onduty cycle.`,
                    type: 'warning',
                });
                return;
            }

            const latestDocQuery = await refetchDocId();
            ensureAttempt();
            if (latestDocQuery?.error) {
                recordNewRelicErrorEvent('useOndutySubmit.handleSubmitIN.refetchDocId', latestDocQuery.error);
            }
            if (latestDocQuery.data?.data?.activeSession) {
                showMessage({
                    message: 'Incomplete OnDuty Session',
                    description: `Session ${latestDocQuery.data.data.docId} is still checked in. Check it out before starting another attendance cycle.`,
                    type: 'warning',
                });
                await refetchIn();
                return;
            }
            if (latestDocQuery.error || latestDocQuery.data?.status !== 1 || !latestDocQuery.data?.data?.count) {
                showMessage({ message: 'Data Fetch Failed', description: 'Unable to obtain the OnDuty document number.', type: 'danger' });
                return;
            }
            const latestCount = latestDocQuery.data.data.count;
            const paddedCount = String(latestCount).padStart(6, '0');
            const finalDocId = latestDocQuery.data.data.docId ||
                latestDocQuery.data.data.docid ||
                `${UserSelect?.GCOMPCODE}/OND-${paddedCount}`;

            ensureAttempt();
            let coords;
            try {
                coords = await fetchFreshOndutyLocation({ signal: attempt.controller.signal, onStage });
            } catch (error) {
                if (!attempt.controller.signal.aborted && error?.kind !== 'cancelled') {
                    recordNewRelicErrorEvent('useOndutySubmit.handleSubmitIN.fetchFreshLocation', error);
                }
                if (!attempt.controller.signal.aborted) showLocationFailure(error, compressedPhotoUri);
                return;
            }
            ensureAttempt();
            {
                const fixErrorCode = getOndutyFixFailureCode(coords);
                if (fixErrorCode) {
                    showLocationFailure(locationFailure('location', fixErrorCode), compressedPhotoUri);
                    return;
                }
            }
            const formData = new FormData();

            const effectiveHod = hod || (approvalType === 'HR' ? hr : '0');
            formData.append('hod', effectiveHod);
            formData.append('hr', hr || '');
            formData.append('approval', approvalType);

            formData.append('userId', UserSelect?.UserId || '0');
            formData.append('idcard', UserSelect?.UserId || '0');
            formData.append('docdate', formatDateTimeInIST(new Date()));
            formData.append('others', formState.others || 'No reason provided');
            formData.append('create', '1');
            formData.append('docid', finalDocId);

            // KM Entry: only pass vehicle and start_km when isKmEntryEnabled is true
            const hasKmEnabled = Boolean(formState.isKmEntryEnabled);
            formData.append('vechileno', hasKmEnabled ? (formState.vechileno || '') : '');
            formData.append('start_km', hasKmEnabled ? (formState.start_km || '0') : '0');
            formData.append('Svechilekm', hasKmEnabled ? (formState.start_km || '0') : '0');
            formData.append("level", UserSelect?.level)
            formData.append('bunk', formState.bunk || '');
            formData.append('compCode', UserSelect?.GCOMPCODE || '');
            formData.append('inout', 'IN');
            formData.append('empname', UserSelect?.EMPNAME || 'Employee');
            formData.append('category', String(formState.category || '0'));
            formData.append('in_location', coords.address);
            formData.append('in_address', coords.address);
            formData.append('in_latitude', String(coords.latitude));
            formData.append('in_longtiude', String(coords.longitude));
            formData.append('location_accuracy', String(coords.accuracy));
            formData.append('location_timestamp', String(coords.timestamp));
            formData.append('docCount', String(latestCount));

            const safeName = String(UserSelect?.EMPNAME || 'emp').replace(/\s/g, '_');
            formData.append('file', {
                uri: compressedPhotoUri,
                type: 'image/jpeg',
                name: `${UserSelect?.GCOMPCODE}_${safeName}_onduty.jpg`,
            });

            ensureAttempt();
            {
                const fixErrorCode = getOndutyFixFailureCode(coords);
                if (fixErrorCode) {
                    showLocationFailure(locationFailure('location', fixErrorCode), compressedPhotoUri);
                    return;
                }
            }
            onStage('Saving Onduty...');
            setUploadProgress(30);
            attempt.sent = true;
            const saveController = new AbortController();
            const saveTimeout = setTimeout(() => saveController.abort(), 90000);
            let data;
            try {
                const response = await fetch(ONDUTY_API, {
                    method: 'POST',
                    headers: {
                        'compcode': UserSelect?.GCOMPCODE,
                        'Idcard': UserSelect?.UserId,
                    },
                    body: formData,
                    signal: saveController.signal,
                });
                setUploadProgress(70);
                const rawText = await response.text();
                try {
                    data = rawText ? JSON.parse(rawText) : {};
                } catch {
                    if (!response.ok) {
                        throw new Error(`Server error (HTTP ${response.status}).`);
                    }
                    throw new Error('Server returned an invalid response.');
                }
                if (response.status >= 500) throw new Error(data?.message || `Server error (HTTP ${response.status}).`);
            } finally {
                clearTimeout(saveTimeout);
            }
            setUploadProgress(90);

            if (data?.status === 1) {
                attempt.saved = true;
                showMessage({ message: 'OnDuty Started ✓', description: 'Your trip has been recorded.', type: 'success' });

                const employeeName = UserSelect?.EMPNAME || UserSelect?.userName || 'Employee';
                socket.emit('onduty_request', {
                    hod: effectiveHod,
                    hr: hr || '',
                    approval: approvalType,
                    compcode: UserSelect?.GCOMPCODE,
                    ...data?.data,
                    empName: data?.data?.empName || data?.data?.empname || employeeName,
                    empname: data?.data?.empname || data?.data?.empName || employeeName,
                    userdata: {
                        email: '',
                        username: UserSelect?.userName || employeeName,
                        Idcard: UserSelect?.UserId,
                        mobile: UserSelect?.MOBNO,
                        ...(data?.data?.userdata || {}),
                    },
                });

                setCompressedPhoto(null);

                if (refetchFCMTokens?.refToken) {
                    const senderToken = refetchFCMTokens.refToken;
                    const noteMsg = `OnDuty By: ${UserSelect?.EMPNAME}`;
                    const fcmTasks = [];
                    if ((approvalType === 'HOD' || approvalType === 'BOTH') && refetchFCMTokens?.hodFCMToken) {
                        fcmTasks.push(_FCM_SENDER(senderToken, refetchFCMTokens.hodFCMToken, noteMsg).catch(error => {
                            recordNewRelicErrorEvent('useOndutySubmit.handleSubmitIN.sendHodNotification', error);
                        }));
                    }
                    if ((approvalType === 'HR' || approvalType === 'BOTH') && refetchFCMTokens?.hrFCMToken) {
                        fcmTasks.push(_FCM_SENDER(senderToken, refetchFCMTokens.hrFCMToken, noteMsg).catch(error => {
                            recordNewRelicErrorEvent('useOndutySubmit.handleSubmitIN.sendHrNotification', error);
                        }));
                    }
                    await Promise.allSettled(fcmTasks);
                }

                await refreshAndReset();

            } else if (data?.message === LOCATION_ERROR) {
                showLocationFailure(locationFailure(), compressedPhotoUri);
            } else if (/active on-duty session|still checked in/i.test(data?.message || '')) {
                const activeDocId = data?.data?.docId || data?.docId;
                Alert.alert(
                    'Active Session Found',
                    data?.message || 'You already have an active OnDuty session.',
                    [
                        { text: 'Cancel', style: 'cancel' },
                        {
                            text: 'Check Out Previous Session',
                            onPress: () => {
                                if (activeDocId) {
                                    handleSubmitOUTRef.current?.({ overrideDocId: activeDocId });
                                } else {
                                    Alert.alert('Error', 'Cannot find the old session ID.');
                                }
                            },
                        },
                    ],
                );
            } else {
                const friendly = formatUserFriendlyError(data?.message || 'Server returned an error.', 'OnDuty submission failed.');
                Alert.alert('Submission Failed', friendly);
            }

        } catch (e) {
            if (e?.kind === 'cancelled' || attempt.controller.signal.aborted) return;
            recordNewRelicErrorEvent('useOndutySubmit.handleSubmitIN', e);
            if (attempt.saved) {
                // Save already succeeded on the server; do not report status as uncertain.
                return;
            }
            const isTimeout = e?.name === 'AbortError' || /abort|timeout/i.test(e?.message || '');
            const friendlyError = isTimeout
                ? 'Request timed out while saving OnDuty. Please check your connection and try again.'
                : formatUserFriendlyError(e, 'Submission failed. Please check your connection and try again.');

            if (attempt.sent) {
                // An HTTP/network failure does not prove the server failed to save. Reconcile
                // via getIn before reporting failure so users avoid duplicate submissions.
                const current = await refetchIn().catch(error => {
                    recordNewRelicErrorEvent('useOndutySubmit.handleSubmitIN.reconcileActiveSession', error);
                    return null;
                });
                if (current?.data?.status === 1 && current.data.data?.docid && current.data.data?.inout === 'IN') {
                    Alert.alert('Active OnDuty Found', 'Your active session is being loaded. Verify its status before submitting again.');
                    return;
                }
                if (current?.data?.status === 1) {
                    Alert.alert(
                        'Submission Failed',
                        `${friendlyError}\n\nNo active OnDuty session was saved.`,
                    );
                    return;
                }
                Alert.alert(
                    'OnDuty status uncertain',
                    `Unable to verify the OnDuty save. Check your connection and active session before retrying.\n\n(${friendlyError})`,
                );
            } else {
                showMessage({ message: 'Submission Failed', description: friendlyError, type: 'danger', duration: 4500 });
            }
        } finally {
            if (attemptRef.current === attempt) attemptRef.current = null;
            isSubmittingRef.current = false;
            setIsSubmitting(false);
            setSubmissionStage('');
            setUploadProgress(0);
        }
    }, [formState, UserSelect, refetchDocId, refetchIn, refreshAndReset, refetchFCMTokens, setIsSubmitting, setUploadProgress, setCompressedPhoto, setSubmissionStage, navigation, showLocationFailure]);
    retryRef.current = handleSubmitIN;

    // ── Submit OUT ─────────────────────────────────────────────────────────────
    const handleSubmitOUT = useCallback(async ({
        docId,
        toOnduty = false,
        overrideDocId,
        endKm,
    } = {}) => {
        if (isSubmittingRef.current) return;
        isSubmittingRef.current = true;
        setIsSubmitting(true);
        const attempt = { controller: new AbortController(), stage: '', sent: false, saved: false };
        attemptRef.current = attempt;
        const onStage = stage => {
            attempt.stage = stage;
            setSubmissionStage(stage);
        };
        setSubmissionStage('Saving OnDuty OUT...');
        try {
            const targetDocId = overrideDocId || docId;
            const hasKmEnabled = Boolean(formState.isKmEntryEnabled);
            const coords = await fetchFreshOndutyLocation({
                signal: attempt.controller.signal,
                onStage,
            });
            if (!hasValidOndutyOutCoordinates(coords?.latitude, coords?.longitude)) {
                showMessage({
                    message: 'Location Required',
                    description: 'GPS returned invalid coordinates. Please capture your location again to check out.',
                    type: 'danger',
                    duration: 4500,
                });
                return;
            }

            const response = await requestOndutyOut({
                docid: targetDocId,
                end_km: hasKmEnabled ? (endKm || formState.end_km || '0') : '0',
                inout: 'OUT',
                to_onduty: toOnduty,
                out_latitude : coords?.latitude,
                out_longtiude : coords?.longitude,
                location_accuracy: coords?.accuracy,
                location_timestamp: coords?.timestamp,
                out_location : coords.address,
                out_address : coords.address
            }).unwrap();

            if (response?.status === 1) {
                showMessage({ message: 'Checked Out ✓', description: 'OnDuty OUT recorded.', type: 'success' });


                if (refetchFCMTokens?.refToken) {
                    const senderToken = refetchFCMTokens.refToken;
                    const noteMsg = `OnDuty Out: ${UserSelect?.EMPNAME}`;
                    const appType = refetchFCMTokens?.approvalType || 'HOD';
                    if ((appType === 'HOD' || appType === 'BOTH') && refetchFCMTokens?.hodFCMToken) {
                        _FCM_SENDER(senderToken, refetchFCMTokens.hodFCMToken, noteMsg).catch(error => {
                            recordNewRelicErrorEvent('useOndutySubmit.handleSubmitOUT.sendHodNotification', error);
                        });
                    }
                    if ((appType === 'HR' || appType === 'BOTH') && refetchFCMTokens?.hrFCMToken) {
                        _FCM_SENDER(senderToken, refetchFCMTokens.hrFCMToken, noteMsg).catch(error => {
                            recordNewRelicErrorEvent('useOndutySubmit.handleSubmitOUT.sendHrNotification', error);
                        });
                    }
                }

                await refreshAndReset();

            } else {
                const friendly = formatUserFriendlyError(response?.message || 'Checkout failed', 'Checkout failed');
                Alert.alert('Checkout Failed', friendly);
            }
        } catch (e) {
            recordNewRelicErrorEvent('useOndutySubmit.handleSubmitOUT', e);
            const friendly = formatUserFriendlyError(e, 'Checkout failed. Please try again.');
            showMessage({ message: 'Checkout Failed', description: friendly, type: 'danger', duration: 4500 });
        } finally {
            isSubmittingRef.current = false;
            setIsSubmitting(false);
            setSubmissionStage('');
        }
    }, [formState.isKmEntryEnabled, formState.end_km, requestOndutyOut, refreshAndReset, refetchFCMTokens, UserSelect, setIsSubmitting, setSubmissionStage]);
    handleSubmitOUTRef.current = handleSubmitOUT;

    // ── Confirm Reached ────────────────────────────────────────────────────────
    const handleReached = useCallback(async ({ docId, vehicleNo, reachedKm } = {}) => {
        if (isSubmittingRef.current) return;
        isSubmittingRef.current = true;
        setIsSubmitting(true);
        setSubmissionStage('Confirming Reached...');
        try {
            const hasKmEnabled = Boolean(formState.isKmEntryEnabled);

            const response = await requestReachedOut({
                docid: docId,
                end_km: hasKmEnabled ? (reachedKm || formState.reached_km || '0') : '0',
                Evechilekm: hasKmEnabled ? (reachedKm || formState.reached_km || '0') : '0',
                VEHICLENO: hasKmEnabled ? (vehicleNo || formState.vechileno || '') : '',
            }).unwrap();

            if (response?.status === 1) {
                showMessage({ message: 'Trip Complete ✓', description: 'Reached office confirmed.', type: 'success' });


                if (refetchFCMTokens?.refToken) {
                    const senderToken = refetchFCMTokens.refToken;
                    const noteMsg = `OnDuty Reached: ${UserSelect?.EMPNAME}`;
                    const appType = refetchFCMTokens?.approvalType || 'HOD';
                    if ((appType === 'HOD' || appType === 'BOTH') && refetchFCMTokens?.hodFCMToken) {
                        _FCM_SENDER(senderToken, refetchFCMTokens.hodFCMToken, noteMsg).catch(error => {
                            recordNewRelicErrorEvent('useOndutySubmit.handleReached.sendHodNotification', error);
                        });
                    }
                    if ((appType === 'HR' || appType === 'BOTH') && refetchFCMTokens?.hrFCMToken) {
                        _FCM_SENDER(senderToken, refetchFCMTokens.hrFCMToken, noteMsg).catch(error => {
                            recordNewRelicErrorEvent('useOndutySubmit.handleReached.sendHrNotification', error);
                        });
                    }
                }

                await refreshAndReset();

                // Navigate directly to Home screen
                try {
                    if (navigation?.navigate) {
                        navigation.navigate('HOME');
                    } else {
                        CustomNavigation('HOME');
                    }
                } catch (error) {
                    recordNewRelicErrorEvent('useOndutySubmit.handleReached.navigateHome', error);
                    CustomNavigation('HOME');
                }

            } else {
                const friendly = formatUserFriendlyError(response?.message || 'Failed', 'Operation failed');
                Alert.alert('Error', friendly);
            }
        } catch (e) {
            recordNewRelicErrorEvent('useOndutySubmit.handleReached', e);
            const friendly = formatUserFriendlyError(e, 'Confirmation failed. Please try again.');
            showMessage({ message: 'Failed', description: friendly, type: 'danger', duration: 4500 });
        } finally {
            isSubmittingRef.current = false;
            setIsSubmitting(false);
            setSubmissionStage('');
        }
    }, [requestReachedOut, formState.isKmEntryEnabled, formState.reached_km, formState.vechileno, refreshAndReset, refetchFCMTokens, UserSelect, setIsSubmitting, setSubmissionStage, navigation]);

    return { handleSubmitIN, handleSubmitOUT, handleReached, cancelLocationAttempt };
}
