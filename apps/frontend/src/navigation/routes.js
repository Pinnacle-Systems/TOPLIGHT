import HomeScreen from '../screens/dashboard/HomeScreen';
import UserAndRoles from '../screens/users/user_and_roles';
import OndutyScreen from '../screens/onduty/OndutyScreen';
import SettingsScreen from '../screens/settings/SettingsScreen';
import MastersScreen from '../screens/masters/MastersScreen';
import OndutyMasterScreen from '../screens/masters/OndutyMasterScreen';
import PermissionMasterScreen from '../screens/masters/PermissionMasterScreen';
import RoleMasterScreen from '../screens/masters/RoleMasterScreen';
import AttendanceScreen from '../screens/attendance/AttendanceScreen';
import AttendanceApprovalScreen from '../screens/attendance/AttendanceApprovalScreen';
import OndutyApprovalScreen from '../screens/onduty/approval/OndutyApprovalScreen';
import LeaveEntryScreen from '../screens/leave/LeaveEntryScreen';
import LeaveApprovalScreen from '../screens/leave/LeaveApprovalScreen';
import PermissionEntryScreen from '../screens/permission/PermissionEntryScreen';
import PermissionApprovalScreen from '../screens/permission/PermissionApprovalScreen';
import UserInfoScreen from '../screens/users/UserInfoScreen';
import UserLogsScreen from '../screens/users/UserLogsScreen';
import LocationTrackingScreen from '../screens/location/LocationTrackingScreen';
import PageMaster_leave from '../screens/reports/page/PageMasterleave';
import LeaveReport from '../screens/reports/Leave/LeaveReport';
import PermissionReport from '../screens/reports/Permissions/PermissionReport';
import OndutyReport from '../screens/reports/onduty/OndutyReport';
// import AttendanceReport from '../screens/reports/dailyAttendanceReport';
import AttendanceReport from '../screens/reports/attendance/AttendanceReport';

//Leave and permission Report Command out for feature purpose
export const APP_ROUTES = [
    { key: 'HOME', name: 'HOME', component: HomeScreen, isDefault: true },
    { key: 'DashBoard', name: 'DashBoard', component: require('../screens/dashboard/indexDashBoard').default, isDefault: true },
    { key: 'USERANDROLES', name: 'USERANDROLES', component: UserAndRoles, isDefault: true },
    { key: 'onduty', name: 'onduty', component: OndutyScreen, isDefault: false },
    { key: 'onduty_approval', name: 'onduty_approval', component: OndutyApprovalScreen, isDefault: true },
    { key: 'settings', name: 'settings', component: SettingsScreen, isDefault: true },
    { key: 'Att', name: 'Att', component: AttendanceScreen, isDefault: false },
    { key: 'attendance_approval', name: 'attendance_approval', component: AttendanceApprovalScreen, isDefault: true },
    { key: 'att_approval', name: 'att_approval', component: AttendanceApprovalScreen, isDefault: true },
    // { key: 'lentry', name: 'lentry', component: LeaveEntryScreen, isDefault: false },
    // { key: 'l_approval', name: 'l_approval', component: LeaveApprovalScreen, isDefault: true },
    // { key: 'pentry', name: 'pentry', component: PermissionEntryScreen, isDefault: false },
    // { key: 'p_approval', name: 'p_approval', component: PermissionApprovalScreen, isDefault: true },
    { key: 'uinfo', name: 'uinfo', component: UserInfoScreen, isDefault: false },
    { key: 'logs', name: 'logs', component: UserLogsScreen, isDefault: false },
    { key: 'map', name: 'map', component: LocationTrackingScreen, isDefault: true },
    // ── Reports ─────────────────────────────────────────────────────────────
    { key: 'report', name: 'report', component: PageMaster_leave, isDefault: false },
    // { key: 'leave_report', name: 'leave_report', component: LeaveReport, isDefault: false },
    // { key: 'per_report', name: 'per_report', component: PermissionReport, isDefault: false },
    { key: 'onduty_report', name: 'onduty_report', component: OndutyReport, isDefault: false },
    { key: 'ATTENDANCEREPORT', name: 'ATTENDANCEREPORT', component: AttendanceReport, isDefault: false },
    // ── Masters Hub ──────────────────────────────────────────────────────────
    { key: 'masters', name: 'masters', component: MastersScreen, isDefault: false },
    { key: 'onduty_master', name: 'onduty_master', component: OndutyMasterScreen, isDefault: false },
    { key: 'm_permission', name: 'm_permission', component: PermissionMasterScreen, isDefault: false },
    { key: 'page_master', name: 'page_master', component: RoleMasterScreen, isDefault: false },
];
