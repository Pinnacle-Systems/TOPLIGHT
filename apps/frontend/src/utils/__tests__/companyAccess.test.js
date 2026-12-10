const {
  resolveLoginCompanyAccess,
  getNavbarCompanyRestriction,
  filterNavbarCompanies,
} = require('../companyAccess');

describe('resolveLoginCompanyAccess', () => {
  test('treats admin without idCard as superadmin', () => {
    const result = resolveLoginCompanyAccess({
      username: 'Admin',
      userData: { isAdmin: true, idCard: null, Companies: [] },
    });

    expect(result).toEqual({
      idCard: '',
      assignedCompanies: [],
      isSuperAdmin: true,
    });
  });

  test('disables superadmin bypass when admin has idCard even with empty Companies', () => {
    const result = resolveLoginCompanyAccess({
      username: 'admin',
      userData: { isAdmin: 1, idCard: 'ADMIN001', Companies: [] },
    });

    expect(result).toEqual({
      idCard: 'ADMIN001',
      assignedCompanies: [],
      isSuperAdmin: false,
    });
  });

  test('disables superadmin bypass when reserved Admin has idCard and assigned Companies', () => {
    const result = resolveLoginCompanyAccess({
      username: 'Admin',
      userData: {
        isAdmin: 1,
        idCard: '100003',
        Companies: [
          { companyCode: 'TLT', companyId: '1' },
          { companyCode: 'tlt', companyId: '1' },
          { companyCode: 'PSS', companyId: '2' },
        ],
      },
    });

    expect(result.isSuperAdmin).toBe(false);
    expect(result.idCard).toBe('100003');
    expect(result.assignedCompanies).toEqual([
      { companyCode: 'TLT', companyId: '1' },
      { companyCode: 'PSS', companyId: '2' },
    ]);
  });

  test('disables superadmin bypass for boolean isAdmin user with idCard and single assigned company', () => {
    const result = resolveLoginCompanyAccess({
      username: 'plant_admin',
      userData: {
        isAdmin: true,
        Idcard: '501',
        companies: [{ companycode: 'UNIT2', companyid: '9' }],
      },
    });

    expect(result).toEqual({
      idCard: '501',
      assignedCompanies: [{ companycode: 'UNIT2', companyid: '9' }],
      isSuperAdmin: false,
    });
  });

  test('keeps normal user on company-restricted flow even with no companies', () => {
    const result = resolveLoginCompanyAccess({
      username: 'aravind',
      userData: { isAdmin: false, idCard: '100003', Companies: [] },
    });

    expect(result).toEqual({
      idCard: '100003',
      assignedCompanies: [],
      isSuperAdmin: false,
    });
  });
});

describe('getNavbarCompanyRestriction', () => {
  test('restricts admin or top users when idCard has assigned Companies even without RoleOnPage defaults', () => {
    expect(
      getNavbarCompanyRestriction({
        user: {
          isAdmin: 1,
          level: 'top',
          IDCARD: '100003',
          Companies: [{ companyCode: 'TLT', companyId: '1' }],
        },
        rolesOnPage: [],
      }),
    ).toBe(true);
  });

  test('restricts admin when RoleOnPage has selected default pages', () => {
    expect(
      getNavbarCompanyRestriction({
        user: { isAdmin: 1, level: 'admin', IDCARD: 'ADMIN001' },
        rolesOnPage: [{ link: 'HOME', isdefault: 1 }],
      }),
    ).toBe(true);
  });

  test('restricts admin when real IDCARD exists even without Companies or RoleOnPage defaults', () => {
    expect(
      getNavbarCompanyRestriction({
        user: {
          isAdmin: 1,
          level: 'top',
          IDCARD: '100003',
          GCOMPCODE: 'TLT',
          Companies: [],
        },
        rolesOnPage: [],
      }),
    ).toBe(true);
  });

  test('does not restrict superadmin sentinel without real IDCARD, Companies, or default role pages', () => {
    expect(
      getNavbarCompanyRestriction({
        user: {
          isAdmin: 1,
          level: 'top',
          IDCARD: 'ADMIN',
          GCOMPCODE: 'SUPERADMIN',
          Companies: [],
        },
        rolesOnPage: [],
      }),
    ).toBe(false);
  });

  test('restricts normal user, hod, and hr accounts', () => {
    ['user', 'hod', 'hr'].forEach((level) => {
      expect(
        getNavbarCompanyRestriction({
          user: { isAdmin: 0, level, IDCARD: '1448' },
          rolesOnPage: [],
        }),
      ).toBe(true);
    });
  });
});

describe('filterNavbarCompanies', () => {
  const serverCompanies = [
    { id: 'TLT', value: 'TLT', COMPID: '1' },
    { id: 'tlt', value: 'tlt', COMPID: '1' },
    { id: 'PSS', value: 'PSS', COMPID: '2' },
    { id: 'OTHER', value: 'OTHER', COMPID: '3' },
  ];

  test('returns only assigned compcodes when restricted with stored Companies', () => {
    const filtered = filterNavbarCompanies({
      allCompanies: serverCompanies,
      storedCompanies: [
        { companyCode: 'TLT', companyId: '1' },
        { companycode: 'pss', companyid: '2' },
      ],
      isRestricted: true,
    });

    expect(filtered).toEqual([
      { id: 'TLT', value: 'TLT', COMPID: '1' },
      { id: 'PSS', value: 'PSS', COMPID: '2' },
    ]);
  });

  test('returns deduplicated server companies when restricted without stored Companies', () => {
    const filtered = filterNavbarCompanies({
      allCompanies: serverCompanies.slice(0, 3),
      storedCompanies: [],
      isRestricted: true,
    });

    expect(filtered).toEqual([
      { id: 'TLT', value: 'TLT', COMPID: '1' },
      { id: 'PSS', value: 'PSS', COMPID: '2' },
    ]);
  });

  test('returns all deduplicated companies when unrestricted superadmin', () => {
    const filtered = filterNavbarCompanies({
      allCompanies: serverCompanies,
      storedCompanies: [],
      isRestricted: false,
    });

    expect(filtered).toEqual([
      { id: 'TLT', value: 'TLT', COMPID: '1' },
      { id: 'PSS', value: 'PSS', COMPID: '2' },
      { id: 'OTHER', value: 'OTHER', COMPID: '3' },
    ]);
  });
});
