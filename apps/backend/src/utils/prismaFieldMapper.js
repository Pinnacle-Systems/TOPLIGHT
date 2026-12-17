export const normalizePrismaCompany = (company) => {
    if (!company) return company;
    const { id_card, company_code, g_comp, company_id, ...fields } = company;
    return {
        ...fields,
        idCard: id_card ?? company.idCard,
        companyCode: company_code ?? company.companyCode,
        gComp: g_comp ?? company.gComp,
        companyId: company_id ?? company.companyId,
    };
};

export const normalizePrismaRolePage = (page) => {
    if (!page) return page;
    const { role_id, role_name, is_default, ...fields } = page;
    return {
        ...fields,
        roleId: role_id ?? page.roleId,
        roleName: role_name ?? page.roleName,
        isDefault: is_default ?? page.isDefault,
    };
};

export const normalizePrismaRole = (role) => {
    if (!role) return role;
    const { comp_code, default_role, role_on_page, ...fields } = role;
    return {
        ...fields,
        compCode: comp_code ?? role.compCode,
        defaultRole: default_role ?? role.defaultRole,
        roleOnPage: Array.isArray(role_on_page)
            ? role_on_page.map(normalizePrismaRolePage)
            : role.roleOnPage,
    };
};

export const normalizePrismaUser = (user) => {
    if (!user) return user;
    const {
        user_name, id_card, role_id, otp_email, created_at, is_all_party, is_admin,
        ...fields
    } = user;
    return {
        ...fields,
        userName: user_name ?? user.userName,
        idCard: id_card ?? user.idCard,
        roleId: role_id ?? user.roleId,
        otpEmail: otp_email ?? user.otpEmail,
        createdAt: created_at ?? user.createdAt,
        isAllParty: is_all_party ?? user.isAllParty,
        isAdmin: is_admin ?? user.isAdmin,
        companies: Array.isArray(user.companies)
            ? user.companies.map(normalizePrismaCompany)
            : user.companies,
        role: user.role ? normalizePrismaRole(user.role) : user.role,
    };
};

export const normalizePrismaUserLog = (log) => {
    if (!log) return log;
    const { mobile_name, mobile_ip, id_card, comp_code, ...fields } = log;
    return {
        ...fields,
        mobileName: mobile_name ?? log.mobileName,
        mobileIp: mobile_ip ?? log.mobileIp,
        idCard: id_card ?? log.idCard,
        compCode: comp_code ?? log.compCode,
    };
};

export const normalizePrismaSettings = (settings) => {
    if (!settings) return settings;
    const { setting_id, user_id, bio_matrics, comp_code, ...fields } = settings;
    return {
        ...fields,
        settingId: setting_id ?? settings.settingId,
        userId: user_id ?? settings.userId,
        bioMatrics: bio_matrics ?? settings.bioMatrics,
        compCode: comp_code ?? settings.compCode,
    };
};

export const normalizePrismaPermissionEntry = (entry) => {
    if (!entry) return entry;
    const {
        created_on, created_by, created_by_user, modified_by, modified_by_user, modified_on,
        is_cancelled, user_id, comp_code, doc_id, doc_date, f_time, t_time, total_hrs,
        approved_by, reject_by, permission_id, user_name, approval_status, category_data,
        hod_id, user_data, reject_reason, ...fields
    } = entry;
    return {
        ...fields,
        createdOn: created_on ?? entry.createdOn,
        createdBy: created_by ?? entry.createdBy,
        createdByUser: created_by_user
            ? normalizePrismaUser(created_by_user)
            : entry.createdByUser,
        modifiedBy: modified_by ?? entry.modifiedBy,
        modifiedByUser: modified_by_user
            ? normalizePrismaUser(modified_by_user)
            : entry.modifiedByUser,
        modifiedOn: modified_on ?? entry.modifiedOn,
        isCancelled: is_cancelled ?? entry.isCancelled,
        userId: user_id ?? entry.userId,
        compCode: comp_code ?? entry.compCode,
        docId: doc_id ?? entry.docId,
        docDate: doc_date ?? entry.docDate,
        fTime: f_time ?? entry.fTime,
        tTime: t_time ?? entry.tTime,
        totalHrs: total_hrs ?? entry.totalHrs,
        approvedBy: approved_by ?? entry.approvedBy,
        rejectBy: reject_by ?? entry.rejectBy,
        permissionId: permission_id ?? entry.permissionId,
        userName: user_name ?? entry.userName,
        approvalStatus: approval_status ?? entry.approvalStatus,
        categoryData: category_data ?? entry.categoryData,
        hodId: hod_id ? normalizePrismaUser(hod_id) : entry.hodId,
        userData: user_data ? normalizePrismaUser(user_data) : entry.userData,
        rejectReason: reject_reason ?? entry.rejectReason,
    };
};

export const normalizePrismaPermissionMaster = (master) => {
    if (!master) return master;
    const { p_type, comp_code, ...fields } = master;
    return {
        ...fields,
        pType: p_type ?? master.pType,
        compCode: comp_code ?? master.compCode,
    };
};

export const normalizePrismaOnDutyMaster = (master) => {
    if (!master) return master;
    const { comp_code, on_duty, ...fields } = master;
    return {
        ...fields,
        compCode: comp_code ?? master.compCode,
        onDuty: Array.isArray(on_duty)
            ? on_duty.map(normalizePrismaOnDuty)
            : master.onDuty,
    };
};

export const normalizePrismaOnDuty = (entry) => {
    if (!entry) return entry;
    const {
        doc_id, doc_date, id_card, emp_name, start_vehicle_km, end_vehicle_km,
        approval_status, user_id, user_data, in_time, out_time, in_out, reject_reason,
        comp_code, updated_on, in_location, in_latitude, in_longtiude, in_address,
        vehicle_no, start_km, end_km, out_location, out_latitude, out_longtiude,
        out_address, to_onduty, created_by, created_by_user, modified_by,
        modified_by_user, reject_by, approved_by, created_at, updated_at, category_data,
        ...fields
    } = entry;
    return {
        ...fields,
        docId: doc_id ?? entry.docId,
        docDate: doc_date ?? entry.docDate,
        idCard: id_card ?? entry.idCard,
        empName: emp_name ?? entry.empName,
        startVehicleKm: start_vehicle_km ?? entry.startVehicleKm,
        endVehicleKm: end_vehicle_km ?? entry.endVehicleKm,
        approvalStatus: approval_status ?? entry.approvalStatus,
        userId: user_id ?? entry.userId,
        userData: user_data ? normalizePrismaUser(user_data) : entry.userData,
        inTime: in_time ?? entry.inTime,
        outTime: out_time ?? entry.outTime,
        inOut: in_out ?? entry.inOut,
        rejectReason: reject_reason ?? entry.rejectReason,
        compCode: comp_code ?? entry.compCode,
        updatedOn: updated_on ?? entry.updatedOn,
        inLocation: in_location ?? entry.inLocation,
        inLatitude: in_latitude ?? entry.inLatitude,
        inLongtiude: in_longtiude ?? entry.inLongtiude,
        inAddress: in_address ?? entry.inAddress,
        vehicleNo: vehicle_no ?? entry.vehicleNo,
        startKm: start_km ?? entry.startKm,
        endKm: end_km ?? entry.endKm,
        outLocation: out_location ?? entry.outLocation,
        outLatitude: out_latitude ?? entry.outLatitude,
        outLongtiude: out_longtiude ?? entry.outLongtiude,
        outAddress: out_address ?? entry.outAddress,
        toOnduty: to_onduty ?? entry.toOnduty,
        createdBy: created_by ?? entry.createdBy,
        createdByUser: created_by_user
            ? normalizePrismaUser(created_by_user)
            : entry.createdByUser,
        modifiedBy: modified_by ?? entry.modifiedBy,
        modifiedByUser: modified_by_user
            ? normalizePrismaUser(modified_by_user)
            : entry.modifiedByUser,
        rejectBy: reject_by ?? entry.rejectBy,
        approvedBy: approved_by ?? entry.approvedBy,
        createdAt: created_at ?? entry.createdAt,
        updatedAt: updated_at ?? entry.updatedAt,
        categoryData: category_data
            ? normalizePrismaOnDutyMaster(category_data)
            : entry.categoryData,
    };
};

export const normalizePrismaTracker = (tracker) => {
    if (!tracker) return tracker;
    const { user_id, is_live, comp_code, doc_id, emp_name, end_doc_id, ...fields } = tracker;
    return {
        ...fields,
        userId: user_id ?? tracker.userId,
        isLive: is_live ?? tracker.isLive,
        compCode: comp_code ?? tracker.compCode,
        docId: doc_id ?? tracker.docId,
        empName: emp_name ?? tracker.empName,
        endDocId: end_doc_id ?? tracker.endDocId,
    };
};

export const normalizePrismaVehicleKm = (vehicle) => {
    if (!vehicle) return vehicle;
    const { vehicle_no, comp_code, ...fields } = vehicle;
    return {
        ...fields,
        vehicleNo: vehicle_no ?? vehicle.vehicleNo,
        compCode: comp_code ?? vehicle.compCode,
    };
};

export const normalizePrismaLocation = (location) => {
    if (!location) return location;
    const { time_stamp, comp_code, user_id, doc_id, created_at, ...fields } = location;
    return {
        ...fields,
        timeStamp: time_stamp ?? location.timeStamp,
        compCode: comp_code ?? location.compCode,
        userId: user_id ?? location.userId,
        docId: doc_id ?? location.docId,
        createdAt: created_at ?? location.createdAt,
    };
};

export const normalizePrismaLeaveEntry = (entry) => {
    if (!entry) return entry;
    const {
        created_on, created_by, created_by_user, modified_by, modified_by_user, modified_on,
        is_cancelled, user_id, comp_code, fin_year, doc_id, doc_date, from_date, to_date,
        total_days, l_type, fl_type, tl_type, approval_status, approved_by, reject_by,
        hod_id, user_data, leave_id, emp_name, category_data, ...fields
    } = entry;
    return {
        ...fields,
        createdOn: created_on ?? entry.createdOn,
        createdBy: created_by ?? entry.createdBy,
        createdByUser: created_by_user
            ? normalizePrismaUser(created_by_user)
            : entry.createdByUser,
        modifiedBy: modified_by ?? entry.modifiedBy,
        modifiedByUser: modified_by_user
            ? normalizePrismaUser(modified_by_user)
            : entry.modifiedByUser,
        modifiedOn: modified_on ?? entry.modifiedOn,
        isCancelled: is_cancelled ?? entry.isCancelled,
        userId: user_id ?? entry.userId,
        compCode: comp_code ?? entry.compCode,
        finYear: fin_year ?? entry.finYear,
        docId: doc_id ?? entry.docId,
        docDate: doc_date ?? entry.docDate,
        fromDate: from_date ?? entry.fromDate,
        toDate: to_date ?? entry.toDate,
        totalDays: total_days ?? entry.totalDays,
        lType: l_type ?? entry.lType,
        flType: fl_type ?? entry.flType,
        tlType: tl_type ?? entry.tlType,
        approvalStatus: approval_status ?? entry.approvalStatus,
        approvedBy: approved_by ?? entry.approvedBy,
        rejectBy: reject_by ?? entry.rejectBy,
        hodId: hod_id ? normalizePrismaUser(hod_id) : entry.hodId,
        userData: user_data ? normalizePrismaUser(user_data) : entry.userData,
        leaveId: leave_id ?? entry.leaveId,
        empName: emp_name ?? entry.empName,
        categoryData: category_data
            ? normalizePrismaPermissionMaster(category_data)
            : entry.categoryData,
    };
};

export const toSnakeCaseFields = (record) => Object.fromEntries(
    Object.entries(record || {}).map(([key, value]) => [
        key.replace(/[A-Z]/g, letter => `_${letter.toLowerCase()}`),
        value,
    ]),
);
