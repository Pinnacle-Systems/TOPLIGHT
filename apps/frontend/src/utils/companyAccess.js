/**
 * Shared company-access rules for LoginScreen and Navbar.
 */

const TRUTH_FLAGS = [1, true, '1', 'true'];
const RESTRICTED_NON_ADMIN_LEVELS = new Set(['user', 'hod', 'hr']);

export const normalizeCompanyCode = (value) =>
  String(value || '')
    .trim()
    .toUpperCase();

export const extractUserIdCard = (user) =>
  String(
    user?.idCard ?? user?.Idcard ?? user?.idcard ?? user?.IDCARD ?? '',
  ).trim();

const extractRawCompanyCode = (company) =>
  String(
    company?.companyCode ??
      company?.companycode ??
      company?.value ??
      company?.id ??
      '',
  ).trim();

export const getUniqueUserCompanies = (companies) => {
  const seenCodes = new Set();
  return (Array.isArray(companies) ? companies : []).filter((company) => {
    const code = normalizeCompanyCode(
      company?.companyCode ?? company?.companycode,
    );
    if (!code || seenCodes.has(code)) return false;
    seenCodes.add(code);
    return true;
  });
};

export const removeDuplicateCompanies = (companies) => {
  const seenCodes = new Set();
  return (Array.isArray(companies) ? companies : []).filter((company) => {
    const code = normalizeCompanyCode(
      company?.value ?? extractRawCompanyCode(company),
    );
    if (!code || seenCodes.has(code)) return false;
    seenCodes.add(code);
    return true;
  });
};

const isAdminFlag = (user) =>
  user?.isAdmin === 1 || user?.isAdmin === true;

const hasDefaultRoleOnPage = (rolesOnPage) =>
  Array.isArray(rolesOnPage) &&
  rolesOnPage.some((role) => TRUTH_FLAGS.includes(role?.isdefault));

/**
 * Even when a user is `isAdmin` (or logs in as `'admin'`), any account with an
 * `idCard` in the User table must not bypass into `SUPERADMIN`; it must go
 * through its assigned `compcode` flow (auto-select for 1, picker for >1, error for 0).
 */
export const resolveLoginCompanyAccess = ({ userData, username }) => {
  const idCard = extractUserIdCard(userData);
  const assignedCompanies = getUniqueUserCompanies(
    userData?.Companies ?? userData?.companies,
  );
  const isReservedOrDbAdmin =
    isAdminFlag(userData) ||
    String(username || '').trim().toLowerCase() === 'admin';
  const hasIdCard = Boolean(idCard);

  return {
    idCard,
    assignedCompanies,
    isSuperAdmin: isReservedOrDbAdmin && !hasIdCard,
  };
};

export const getNavbarCompanyRestriction = ({ user, rolesOnPage }) => {
  const isAdminUser =
    isAdminFlag(user) ||
    String(user?.level || '').trim().toLowerCase() === 'admin';
  const resolvedIdCard = extractUserIdCard(user);
  const hasRealIdCard =
    Boolean(resolvedIdCard) &&
    (resolvedIdCard.toUpperCase() !== 'ADMIN' ||
      normalizeCompanyCode(user?.GCOMPCODE) !== 'SUPERADMIN');
  const hasAssignedCompanies =
    Boolean(resolvedIdCard) &&
    getUniqueUserCompanies(user?.Companies ?? user?.companies).length > 0;
  const normalizedLevel = String(user?.level || '').trim().toLowerCase();

  return (
    hasRealIdCard ||
    hasAssignedCompanies ||
    (isAdminUser && hasDefaultRoleOnPage(rolesOnPage)) ||
    (!isAdminFlag(user) && RESTRICTED_NON_ADMIN_LEVELS.has(normalizedLevel))
  );
};

export const buildStoredAllocatedCompanies = (companies) =>
  getUniqueUserCompanies(companies).map((company) => {
    const code = company.companyCode ?? company.companycode;
    return {
      id: code,
      value: code,
      COMPID: company.companyId ?? company.companyid ?? company.COMPID,
    };
  });

export const filterNavbarCompanies = ({
  allCompanies,
  storedCompanies,
  isRestricted,
}) => {
  const serverCompanies = Array.isArray(allCompanies) ? allCompanies : [];
  if (!isRestricted) {
    return removeDuplicateCompanies(serverCompanies);
  }

  const storedAllocated = buildStoredAllocatedCompanies(storedCompanies);
  const allocatedSource =
    storedAllocated.length > 0 ? storedAllocated : serverCompanies;
  const allocatedCodes = new Set(
    allocatedSource
      .map((company) => normalizeCompanyCode(company?.value))
      .filter(Boolean),
  );

  return removeDuplicateCompanies(
    serverCompanies.filter((company) =>
      allocatedCodes.has(normalizeCompanyCode(company?.value)),
    ),
  );
};
