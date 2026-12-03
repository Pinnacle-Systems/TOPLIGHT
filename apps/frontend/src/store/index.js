import { configureStore } from "@reduxjs/toolkit";
import { setupListeners } from '@reduxjs/toolkit/query';
import { UsersApi } from "./api/userApi";
import { DashboardApi } from "./api/dashboardApi";
import { NotificationApi } from './api/notificationApi';
import OndutyRTk from './api/OndutyApi';
import LeaveData from './api/LeaveApi';
import { RoleOnApi } from './api/RoleOnApi';
import { commonMastersApi } from './api/commonMastersApi';
import { permissionApi } from './api/permissionApi';
import AttendanceApi from './api/attendanceApi';
import userDetailsReducer from "./slices/userDetailsSlice";
import ondutyInputReducer from "./slices/ondutyInputSlice";

export const store = configureStore({
  reducer: {
    [UsersApi.reducerPath]: UsersApi.reducer,
    [DashboardApi.reducerPath]: DashboardApi.reducer,
    [NotificationApi.reducerPath]: NotificationApi.reducer,
    [OndutyRTk.reducerPath]: OndutyRTk.reducer,
    [LeaveData.reducerPath]: LeaveData.reducer,
    [RoleOnApi.reducerPath]: RoleOnApi.reducer,
    [commonMastersApi.reducerPath]: commonMastersApi.reducer,
    [permissionApi.reducerPath]: permissionApi.reducer,
    [AttendanceApi.reducerPath]: AttendanceApi.reducer,
    UserDetails: userDetailsReducer,
    ondutyInput: ondutyInputReducer,
  },
  middleware: (getDefaultMiddleware) =>
    getDefaultMiddleware({
      serializableCheck: {
        warnAfter: 128,
        ignoredActions: ['persist/PERSIST', 'persist/REHYDRATE'],
        ignoredActionPaths: ['meta.arg', 'payload.timestamp', 'meta.baseQueryMeta'],
        ignoredPaths: [
          'MisDashboard.queries',
          'UsersApi.queries',
          'NotificationApi.queries',
          'OndutyRTk.queries',
          'LeaveData.queries',
          'RoleOnApi.queries',
          'commonMastersApi.queries',
          'permissionApi.queries',
          'AttendanceApi.queries',
        ],
      },
    }).concat([
      UsersApi.middleware,
      DashboardApi.middleware,
      NotificationApi.middleware,
      OndutyRTk.middleware,
      LeaveData.middleware,
      RoleOnApi.middleware,
      commonMastersApi.middleware,
      permissionApi.middleware,
      AttendanceApi.middleware,
    ]),
});

setupListeners(store.dispatch);
