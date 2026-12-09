import React, { useEffect, useMemo, useRef, useState } from 'react';
import { View, Text, Alert, StyleSheet, ScrollView, RefreshControl, TouchableOpacity, Animated, Easing, ActivityIndicator } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Toast from 'react-native-toast-message';
import MaterialIcons from 'react-native-vector-icons/MaterialIcons';
import { showMessage } from 'react-native-flash-message';

import { 
    useCreateRoleOnPageMutation, 
    useUpdateRoleOnPageMutation, 
    useGetCreatedRolesOnPageQuery 
} from '../../../store/api/userApi';
import { useGet_all_roleQuery } from '../../../store/api/RoleOnApi';
import { useDelete_CommonMutation } from '../../../store/api/commonMastersApi';
import appTabs from '../../../constants/appTabs';

import { Dropdown } from '../../../components/reusable_components/Inputs';
import FloatingButton from '../../../components/Buttons/Buttons';
import CustomDataTable from '../../../components/Utils/CommonDataTable';
import { useAppTheme } from '../../../theme';
import {
    recordNewRelicErrorEvent,
    useRecordNewRelicQueryError,
} from '../../../utils/NewRelicLogger';

export default function RoleAllocation() {
    const { theme } = useAppTheme();
    const styles = useMemo(() => createStyles(theme), [theme]);
    const [permissions, setPermissions] = useState({});
    const [roleName, setRoleName] = useState(null);
    const [username, setUsername] = useState(null);
    const [edit, setEdit] = useState(false);
    const [currentEditingId, setCurrentEditingId] = useState();
    const [disabled, setDisabled] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    const [isSubmitting, setIsSubmitting] = useState(false);

    const fadeAnim = useRef(new Animated.Value(0)).current;
    const slideAnim = useRef(new Animated.Value(20)).current;

    const { data: get_created_roles, error: createdRolesError, refetch: userRefetch } = useGetCreatedRolesOnPageQuery();
    const { data: all_Role_names, error: rolesError, refetch: refetchCreatedRoles } = useGet_all_roleQuery();
    const [createUserOnRole, { isLoading: isCreating }] = useCreateRoleOnPageMutation();
    const [updateUserOnRole, { isLoading: isUpdating }] = useUpdateRoleOnPageMutation();
    const [delete_row] = useDelete_CommonMutation();

    useRecordNewRelicQueryError('RoleAllocation.useGetCreatedRolesOnPageQuery', createdRolesError);
    useRecordNewRelicQueryError('RoleAllocation.useGet_all_roleQuery', rolesError);

    const isBusy = isSubmitting || isCreating || isUpdating;

    const handleRefresh = async () => {
        setRefreshing(true);
        try {
            await Promise.all([userRefetch(), refetchCreatedRoles()]);
        } finally {
            setRefreshing(false);
        }
    };

    useEffect(() => {
        const fetchUser = async () => {
            try {
                const storedUser = await AsyncStorage.getItem('userName');
                if (storedUser) {
                    setUsername(JSON.parse(storedUser)?.userName);
                }
            } catch (err) {
                recordNewRelicErrorEvent('RoleAllocation.fetchUsername', err);
                console.error("Error fetching username from storage:", err);
            }
        };
        fetchUser();
    }, []);

    useEffect(() => {
        Animated.parallel([
            Animated.timing(fadeAnim, {
                toValue: 1,
                duration: 500,
                useNativeDriver: true,
            }),
            Animated.timing(slideAnim, {
                toValue: 0,
                duration: 500,
                easing: Easing.out(Easing.ease),
                useNativeDriver: true,
            })
        ]).start();
    }, []);

    const deletedfun = async (id) => {
        try {
            const delete_Data = await delete_row({ table: 'role', where: { id: id.id } });
            if (delete_Data?.error) {
                recordNewRelicErrorEvent('RoleAllocation.deletedfun', delete_Data.error);
            }
            const res = delete_Data?.data;
            if (res?.status == 1) {
                showMessage({
                    message: "Success",
                    description: "Role Deleted Successfully",
                    type: "info",
                });
                userRefetch();
                refetchCreatedRoles();
            }
        } catch (err) {
            recordNewRelicErrorEvent('RoleAllocation.deletedfun', err);
            console.error("Delete role error:", err);
        }
    };

    const onDelete = (id) => {
        Alert.alert('Confirmation', 'Are you sure you want to delete this role?', [
            { text: 'Cancel', style: 'cancel' },
            { text: 'OK', onPress: () => deletedfun(id) }
        ]);
    };

    const onNew = () => {
        setPermissions({});
        setRoleName(null);
        setEdit(false);
        setDisabled(true);
        setCurrentEditingId(null);
    };

    const handleRoleSelect = (valOrFn) => {
        const val = typeof valOrFn === 'function' ? valOrFn(roleName) : valOrFn;
        setRoleName(val);
        if (val) {
            setDisabled(false);
        } else {
            setDisabled(true);
        }
    };

    const handlePermissionChange = (page, permission) => {
        if (!roleName && !edit) {
            Toast.show({ type: 'info', text1: 'Please choose a role to configure first' });
            return;
        }

        setPermissions(prev => {
            const updated = { ...prev };
            if (!updated[page]) {
                updated[page] = {
                    read: false,
                    create: false,
                    edit: false,
                    delete: false,
                    isdefault: false,
                };
            }

            if (permission === 'isdefault') {
                const newDefaultVal = !updated[page].isdefault;
                updated[page] = {
                    read: newDefaultVal,
                    create: newDefaultVal,
                    edit: newDefaultVal,
                    delete: newDefaultVal,
                    isdefault: newDefaultVal,
                    ...(edit && { dbid: updated[page].dbid }),
                };
            } else {
                const newVal = !updated[page][permission];
                const newPerms = {
                    ...updated[page],
                    [permission]: newVal,
                };
                newPerms.isdefault = ['read', 'create', 'edit', 'delete'].every(p => newPerms[p]);
                updated[page] = newPerms;
            }
            return updated;
        });
    };

    const handleSubmit = async () => {
        const targetRole = edit ? (currentEditingId || roleName) : roleName;

        if (!targetRole) {
            Toast.show({ type: 'info', text1: 'Please choose a role to configure' });
            return;
        }

        // Build default permissions for all default tabs in appTabs
        const defaultPagePermissions = (appTabs || [])
            .filter(tab => tab.default)
            .reduce((acc, tab) => {
                acc[tab.name] = {
                    read: true,
                    create: true,
                    edit: true,
                    delete: true,
                    isdefault: true,
                    roleName: targetRole,
                    link: tab.name,
                };
                return acc;
            }, {});

        // Merge default permissions with explicitly toggled permissions
        const permission_data = {
            ...defaultPagePermissions,
            ...permissions,
        };

        // Guarantee all default tabs retain full access
        for (const tab of (appTabs || []).filter(t => t.default)) {
            permission_data[tab.name] = {
                ...(permissions[tab.name] || {}),
                read: true,
                create: true,
                edit: true,
                delete: true,
                isdefault: true,
                roleName: targetRole,
                link: tab.name,
            };
        }

        setIsSubmitting(true);
        try {
            const formData = {
                roleName: targetRole,
                permissions: permission_data,
            };

            const response = edit
                ? await updateUserOnRole(formData).unwrap()
                : await createUserOnRole(formData).unwrap();

            if (response?.status === 1 || response?.statusCode === 1 || response?.data?.count > 0 || response?.data?.successCount > 0) {
                Toast.show({
                    type: 'success',
                    text1: `Role ${edit ? 'Updated' : 'Allocated'} Successfully`,
                });
                await Promise.all([refetchCreatedRoles(), userRefetch()]);
                onNew();
            } else {
                Toast.show({
                    type: 'error',
                    text1: response?.message || `Failed to ${edit ? 'update' : 'allocate'} role`,
                });
            }
        } catch (error) {
            recordNewRelicErrorEvent('RoleAllocation.saveRole', error);
            console.error("Save role error:", error);
            const errorMsg = error?.data?.message || error?.message || 'Failed to save role';
            Toast.show({
                type: 'error',
                text1: `Error: ${errorMsg}`,
            });
        } finally {
            setIsSubmitting(false);
        }
    };

    const handleUpdate = () => {
        Alert.alert('Confirmation', 'Are you sure you want to update the role details?', [
            { text: 'Cancel', style: 'cancel' },
            { text: 'OK', onPress: () => handleSubmit() }
        ]);
    };

    const transformPermissions = (data) => {
        return (data || []).reduce((acc, perm) => {
            acc[perm.link] = {
                dbid: perm?.dbid || perm?.id,
                read: !!perm.read,
                create: !!perm.create,
                edit: !!perm.edit,
                delete: !!perm.delete,
                isdefault: !!(perm.isDefault ?? perm.isdefault),
            };
            return acc;
        }, {});
    };

    const editData = async (item) => {
        try {
            setEdit(true);
            setDisabled(false);
            setRoleName(item.name);
            setCurrentEditingId(item?.name);

            const data = item.RoleOnPage || item.roleOnPage;
            if (data && data.length > 0) {
                setPermissions(transformPermissions(data));
            } else {
                setPermissions({});
            }
        } catch (error) {
            recordNewRelicErrorEvent('RoleAllocation.handleEdit', error);
            Toast.show({
                type: 'error',
                text1: 'Failed to load role data',
                text2: error.message,
            });
        }
    };

    const permissionColumns = [
        { key: 'read', label: 'Read' },
        { key: 'create', label: 'Create' },
        { key: 'edit', label: 'Edit' },
        { key: 'delete', label: 'Delete' },
        { key: 'isdefault', label: 'Admin' },
    ];

    const fields = [
        {
            key: 'name',
            label: 'Role Name',
            flex: 1.4,
            titleProps: { numeric: false },
            cellProps: { numeric: false },
        },
        {
            key: 'active',
            label: 'Active',
            flex: 0.7,
            titleProps: { numeric: false },
            cellProps: { numeric: false },
        },
    ];

    const filterRole = useMemo(() => {
        const roles = all_Role_names?.data || [];
        const currentName = currentEditingId || roleName;
        if (edit && currentName) {
            return roles.filter(data => 
                ((data?.RoleOnPage?.length || 0) === 0 && (data?.roleOnPage?.length || 0) === 0) || 
                data?.name === currentName
            );
        }
        return roles.filter(data => (data?.RoleOnPage?.length || 0) === 0 && (data?.roleOnPage?.length || 0) === 0);
    }, [all_Role_names, edit, roleName, currentEditingId]);

    return (
        <Animated.View
            style={[
                styles.pageContainer,
                {
                    opacity: fadeAnim,
                    transform: [{ translateY: slideAnim }]
                }
            ]}
        >
            <ScrollView
                contentContainerStyle={styles.scrollContainer}
                showsVerticalScrollIndicator={false}
                refreshControl={
                    <RefreshControl refreshing={refreshing} onRefresh={handleRefresh} />
                }
            >
                <View style={styles.card}>
                    <Text style={styles.cardTitle}>User Information</Text>
                    <Text style={styles.cardDescription}>Choose the role you want to configure.</Text>
                    <View style={styles.formContainer}>
                        <Text style={styles.label}>Logged In User:</Text>
                        <View style={styles.usernameContainer}>
                            <MaterialIcons name="person" size={20} color={theme.colors.brand} />
                            <Text style={styles.usernameText}>{username || 'Admin'}</Text>
                        </View>

                        <View style={styles.dropdownContainer}>
                            <Dropdown
                                selected={roleName}
                                label="Role Name"
                                placeholder="Choose a role to configure"
                                setSelected={handleRoleSelect}
                                width={"100%"}
                                _label={"name"}
                                _value={"name"}
                                options={{ data: filterRole }}
                                zIndex={300}
                            />
                        </View>
                    </View>
                </View>

                <View style={styles.card}>
                    <Text style={styles.cardTitle}>Page Permissions</Text>
                    <Text style={styles.cardDescription}>
                        Toggle access for each page. Swipe horizontally to see every permission.
                    </Text>
                    <ScrollView
                        horizontal
                        showsHorizontalScrollIndicator={false}
                        contentContainerStyle={styles.permissionTableContent}
                    >
                        <View style={styles.permissionTable}>
                            <View style={[styles.permissionRow, styles.permissionHeader]}>
                                <Text style={[styles.pageName, styles.permissionHeaderText]}>Page</Text>
                                {permissionColumns.map(column => (
                                    <Text key={column.key} style={[styles.permissionColumn, styles.permissionHeaderText]}>
                                        {column.label}
                                    </Text>
                                ))}
                            </View>
                            {(appTabs || []).filter(item => item.list).map((item, index) => {
                                const pagePermissions = permissions[item.name] || {};
                                return (
                                    <View
                                        key={item.name}
                                        style={[
                                            styles.permissionRow,
                                            index % 2 === 1 && styles.permissionAlternateRow,
                                        ]}
                                    >
                                        <Text style={styles.pageName} numberOfLines={2}>
                                            {item.list_name}
                                        </Text>
                                        {permissionColumns.map(column => {
                                            const isDefaultTab = !!item.default;
                                            const isActive = isDefaultTab || !!pagePermissions[column.key];
                                            const isDisabled = isDefaultTab || disabled || !roleName;
                                            return (
                                                <View key={column.key} style={styles.permissionColumn}>
                                                    <TouchableOpacity
                                                        accessibilityRole="checkbox"
                                                        accessibilityLabel={`${item.list_name} ${column.label}`}
                                                        accessibilityState={{ checked: isActive, disabled: isDisabled }}
                                                        disabled={isDisabled}
                                                        style={[
                                                            styles.permissionCell,
                                                            isActive && styles.permissionActiveCell,
                                                            isDisabled && !isDefaultTab && styles.permissionDisabledCell,
                                                        ]}
                                                        onPress={() => handlePermissionChange(item.name, column.key)}
                                                        activeOpacity={0.75}
                                                    >
                                                        {isActive && (
                                                            <MaterialIcons
                                                                name="check"
                                                                size={17}
                                                                color={isDefaultTab ? theme.colors.success : (isDisabled ? theme.colors.textMuted : theme.colors.success)}
                                                            />
                                                        )}
                                                    </TouchableOpacity>
                                                </View>
                                            );
                                        })}
                                    </View>
                                );
                            })}
                        </View>
                    </ScrollView>
                </View>

                <View style={styles.actionButtonBar}>
                    <TouchableOpacity
                        style={[styles.primaryActionButton, isBusy && styles.disabledButton]}
                        onPress={edit ? handleUpdate : handleSubmit}
                        activeOpacity={0.8}
                        disabled={isBusy}
                    >
                        {isBusy ? (
                            <ActivityIndicator size="small" color={theme.colors.brandContrast} />
                        ) : (
                            <MaterialIcons 
                                name={edit ? "check" : "save"} 
                                size={20} 
                                color={theme.colors.brandContrast} 
                            />
                        )}
                        <Text style={styles.primaryActionText}>
                            {isBusy 
                                ? (edit ? "Updating..." : "Saving...") 
                                : (edit ? "Update Role" : "Save Role")}
                        </Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                        style={[styles.secondaryActionButton, isBusy && styles.disabledButton]}
                        onPress={onNew}
                        activeOpacity={0.7}
                        disabled={isBusy}
                    >
                        <MaterialIcons name={edit ? "close" : "add"} size={18} color={theme.colors.textSecondary} />
                        <Text style={styles.secondaryActionText}>
                            {edit ? "Cancel" : "New Role"}
                        </Text>
                    </TouchableOpacity>
                </View>

                <View style={styles.card}>
                    <Text style={styles.cardTitle}>Available Roles</Text>
                    <Text style={styles.cardDescription}>Review, edit, or remove configured roles.</Text>
                    <View style={styles.tableContainer}>
                        <CustomDataTable
                            data={get_created_roles?.data || []}
                            fields={fields}
                            onEdit={editData}
                            onDelete={onDelete}
                            itemsPerPage={4}
                        />
                    </View>
                </View>
            </ScrollView>

            {/* <FloatingButton
                save={handleSubmit}
                edit={editData}
                editable={edit}
                New={onNew}
                Update={handleUpdate}
            /> */}
        </Animated.View>
    );
}

const createStyles = theme => StyleSheet.create({
    pageContainer: {
        flex: 1,
        backgroundColor: theme.colors.background,
    },
    scrollContainer: {
        padding: theme.layout.screenGutter,
        paddingBottom: 110,
    },
    card: {
        ...theme.styles.card,
        ...theme.styles.shadow,
        marginBottom: theme.spacing.lg,
        borderWidth: 1,
        borderColor: theme.colors.borderSubtle,
    },
    cardTitle: {
        ...theme.typography.h4,
        color: theme.colors.text,
        marginBottom: theme.spacing.md,
        paddingBottom: theme.spacing.sm,
        borderBottomWidth: 1,
        borderBottomColor: theme.colors.divider,
    },
    cardDescription: {
        ...theme.typography.caption,
        color: theme.colors.textMuted,
        marginTop: -theme.spacing.xs,
        marginBottom: theme.spacing.md,
        lineHeight: 18,
    },
    formContainer: {
        paddingVertical: 4,
    },
    label: {
        fontSize: 14,
        fontWeight: '600',
        ...theme.typography.label,
        color: theme.colors.textSecondary,
        marginBottom: theme.spacing.sm,
    },
    usernameContainer: {
        flexDirection: 'row',
        alignItems: 'center',
        marginBottom: theme.spacing.lg,
        padding: theme.spacing.md,
        backgroundColor: theme.colors.surfaceSunken,
        borderRadius: theme.radii.md,
    },
    usernameText: {
        ...theme.typography.subtitle,
        marginLeft: theme.spacing.sm,
        color: theme.colors.text,
    },
    dropdownContainer: {
        marginTop: 2,
    },
    tableContainer: {
        borderRadius: 10,
        overflow: 'hidden',
        borderWidth: 1,
        borderColor: theme.colors.borderSubtle,
    },
    permissionTableContent: {
        minWidth: '100%',
    },
    permissionTable: {
        minWidth: 350,
        borderRadius: theme.radii.sm,
        overflow: 'hidden',
        borderWidth: 1,
        borderColor: theme.colors.borderSubtle,
    },
    permissionRow: {
        minHeight: theme.controlSizes.minTouchTarget,
        flexDirection: 'row',
        alignItems: 'center',
        backgroundColor: theme.colors.surface,
        borderBottomWidth: 1,
        borderBottomColor: theme.colors.divider,
    },
    permissionHeader: {
        minHeight: theme.controlSizes.buttonHeightCompact,
        backgroundColor: theme.colors.brand,
    },
    permissionHeaderText: {
        textAlign: 'center',
        fontWeight: '700',
        ...theme.typography.caption,
        fontSize: theme.fontSizes.sm,
        color: theme.colors.brandContrast,
    },
    pageName: {
        width: 110,
        paddingHorizontal: theme.spacing.sm,
        ...theme.typography.caption,
        color: theme.colors.text,
        fontWeight: theme.fontWeights.medium,
    },
    permissionColumn: {
        width: 48,
        alignItems: 'center',
        justifyContent: 'center',
    },
    permissionCell: {
        width: 34,
        height: 34,
        justifyContent: 'center',
        alignItems: 'center',
        backgroundColor: theme.colors.surfaceSunken,
        borderRadius: theme.radii.xs,
        borderWidth: 1,
        borderColor: theme.colors.borderSubtle,
    },
    permissionActiveCell: {
        backgroundColor: theme.colors.successSoft,
        borderColor: theme.colors.success,
    },
    permissionDisabledCell: {
        opacity: 0.75,
    },
    permissionAlternateRow: {
        backgroundColor: theme.colors.backgroundSubtle,
    },
    actionButtonBar: {
        flexDirection: 'row',
        gap: 12,
        marginBottom: theme.spacing.lg,
    },
    primaryActionButton: {
        flex: 2,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: theme.colors.brand,
        height: 48,
        borderRadius: theme.radii.md,
        elevation: 2,
        shadowColor: theme.colors.brand,
        shadowOffset: { width: 0, height: 2 },
        shadowOpacity: 0.25,
        shadowRadius: 4,
    },
    primaryActionText: {
        ...theme.typography.button,
        color: theme.colors.brandContrast,
        fontWeight: theme.fontWeights.bold,
        fontSize: 14,
        marginLeft: 8,
    },
    secondaryActionButton: {
        flex: 1,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: theme.colors.surface,
        height: 48,
        borderRadius: theme.radii.md,
        borderWidth: 1,
        borderColor: theme.colors.borderSubtle,
    },
    secondaryActionText: {
        ...theme.typography.button,
        color: theme.colors.textSecondary,
        fontWeight: theme.fontWeights.semiBold,
        fontSize: 13,
        marginLeft: 6,
    },
    disabledButton: {
        opacity: 0.65,
    },
});