import { createApi, fetchBaseQuery } from "@reduxjs/toolkit/query/react";
import { API_URL } from "@env";
import { SetHeader } from "../../utils/HeaderSet";

const BASE_URL = API_URL;
const COMMON_MAST = "/commonMast";

export const commonMastersApi = createApi({
    reducerPath: 'commonMast',
    baseQuery: fetchBaseQuery({
        baseUrl: BASE_URL,
        prepareHeaders: async (headers) => {
            await SetHeader(headers);
            return headers;
        },
    }),
    tagTypes: ['common_delete', 'update_delete'],
    endpoints: (builder) => ({
        delete_Common: builder.mutation({
            query: (payload) => ({
                url: `${COMMON_MAST}/delete`,
                method: "POST",
                body: payload,
                params: payload?.params,
                headers: {
                    "Content-type": "application/json; charset=UTF-8",
                },
            }),
            invalidatesTags: ["common_delete"],
        }),
        update_Common: builder.mutation({
            query: (payload) => ({
                url: `${COMMON_MAST}/update`,
                method: "POST",
                body: payload,
                params: payload?.params,
                headers: {
                    "Content-type": "application/json; charset=UTF-8",
                },
            }),
            invalidatesTags: ["update_delete"],
        }),
    }),
});

export const {
    useUpdate_CommonMutation,
    useDelete_CommonMutation,
} = commonMastersApi;

export default commonMastersApi;
