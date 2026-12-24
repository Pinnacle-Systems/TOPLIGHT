import { createApi, fetchBaseQuery } from "@reduxjs/toolkit/query/react";
import { API_URL } from "@env";
import { SetHeader } from "../../utils/HeaderSet";

const BASE_URL = API_URL;
const MIS_DASHBOARD = "/misDashboard";

const MisDashboard = createApi({
  reducerPath: "MisDashboard",
  baseQuery: fetchBaseQuery({
    baseUrl: BASE_URL,
    prepareHeaders: async (headers) => {
      await SetHeader(headers);
      return headers;
    },
  }),
  tagTypes: [
    "getMoreDetails",
    "getUserMobData",
  ],
  endpoints: (builder) => ({
    getMoreDetails: builder.query({
      query: ({ params }) => ({
        url: MIS_DASHBOARD + "/getMoreDetails",
        method: "GET",
        headers: {
          "Content-type": "application/json; charset=UTF-8",
        },
        params,
      }),
      providesTags: ["getMoreDetails"],
    }),
    getUserMobData: builder.query({
      query: ({ params }) => ({
        url: MIS_DASHBOARD + "/getUserMobData",
        method: "GET",
        headers: {
          "Content-type": "application/json; charset=UTF-8",
        },
        params,
      }),
      providesTags: ["getUserMobData"],
    }),
  }),
});

export const {
  useGetMoreDetailsQuery,
  useGetUserMobDataQuery,
} = MisDashboard;

export const DashboardApi = MisDashboard;
export default DashboardApi;
