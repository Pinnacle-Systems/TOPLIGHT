import { createApi, fetchBaseQuery } from '@reduxjs/toolkit/query/react';
import { API_URL } from '@env';
import { SetHeader } from '../../utils/HeaderSet';
import NotificationApi from './notificationApi';

const ATT_BASE = `${API_URL}/attendance`;

const AttendanceApi = createApi({
    reducerPath: 'AttendanceApi',
    baseQuery: fetchBaseQuery({
        baseUrl: ATT_BASE,
        prepareHeaders: async (headers) => {
            await SetHeader(headers);
            return headers;
        },
    }),
    tagTypes: ['Att_Status', 'Att_History'],
    endpoints: (builder) => ({

        // GET /attendance/status — today's in/out times + status
        getAttendanceStatus: builder.query({
            query: (params) => ({ url: '/status', method: 'GET' ,params:params}),
            providesTags: ['Att_Status'],
        }),

        // GET /attendance/summary — monthly punch summary
        getAttendanceSummary: builder.query({
            query: () => ({ url: '/summary', method: 'GET' }),
            providesTags: ['Att_Status'],
        }),

        // GET /attendance/history — historical records
        getAttendanceHistory: builder.query({
            query: (params) => ({ url: '/history', method: 'GET', params }),
            providesTags: ['Att_History'],
        }),

        // GET /attendance/approval-list — approval records from PSSATT
        getAttendanceApprovalList: builder.query({
            // The requester/company argument scopes RTK Query's cache; identity is sent in headers.
            query: () => ({ url: '/approval-list', method: 'GET' }),
            providesTags: ['Att_History'],
        }),

        // POST /attendance/punch-in
        punchIn: builder.mutation({
            query: (body) => ({
                url: '/punch-in',
                method: 'POST',
                body,
                headers: { 'Content-Type': 'application/json' },
            }),
            invalidatesTags: ['Att_Status'],
        }),

        // PUT /attendance/punch-out
        punchOut: builder.mutation({
            query: (body) => ({
                url: '/punch-out',
                method: 'PUT',
                body,
                headers: { 'Content-Type': 'application/json' },
            }),
            invalidatesTags: ['Att_Status'],
        }),

        // POST /attendance/requestAttendance_Approval — update APPROVAL_STATUS
        requestAttendance_Approval: builder.mutation({
            query: (body) => ({
                url: '/requestAttendance_Approval',
                method: 'POST',
                body,
                headers: { 'Content-Type': 'application/json' },
            }),
            invalidatesTags: ['Att_History', 'Att_Status'],
            onQueryStarted: (_, { dispatch, queryFulfilled }) => {
                queryFulfilled.then(
                    () => dispatch(NotificationApi.util.invalidateTags(['getPermissionRequest'])),
                    () => {},
                );
            },
        }),
    }),
});

export const {
    useGetAttendanceStatusQuery,
    useGetAttendanceSummaryQuery,
    useGetAttendanceHistoryQuery,
    useGetAttendanceApprovalListQuery,
    usePunchInMutation,
    usePunchOutMutation,
    useRequestAttendance_ApprovalMutation,
} = AttendanceApi;

export default AttendanceApi;
