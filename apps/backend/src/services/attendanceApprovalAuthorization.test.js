import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { prisma_Connector } from '../config/prismaConfig.js';
import { getPermissionRequest } from './notificationService.js';
import {
  fetchAttendanceApprovalItems,
  fetchAttendanceApprovalItemsForRequester,
  getApprovalRequesterScope,
} from './attendanceService.js';

const originalFindFirst = prisma_Connector.user.findFirst;
const originalFindMany = prisma_Connector.user.findMany;

afterEach(() => {
  prisma_Connector.user.findFirst = originalFindFirst;
  prisma_Connector.user.findMany = originalFindMany;
});

function mockUserDirectory(requester, employees) {
  prisma_Connector.user.findFirst = async () => requester;
  prisma_Connector.user.findMany = async ({ where }) => {
    if (!Array.isArray(employees)) return employees;
    return employees
      .filter(employee => where.OR.some(condition =>
        Object.entries(condition).some(([field, value]) => value.in.includes(employee[field]))
      ))
      .map(({ idCard }) => ({ idCard }));
  };
}

function makeAttendanceConnection() {
  const calls = [];
  return {
    calls,
    async execute(sql, binds) {
      calls.push({ sql, binds });
      return { rows: [] };
    },
  };
}

test('attendance query is restricted to employees mapped by HOD, HR, or either', async (t) => {
  const scenarios = [
    {
      name: 'HOD-only mapping',
      requesterLevel: 'hod',
      employee: { idCard: 'EMP-HOD', hod: 'HOD-1', hr: null },
      expected: ['EMP-HOD'],
    },
    {
      name: 'HR-only requester mapping',
      requesterLevel: 'hr',
      employee: { idCard: 'EMP-HR', hod: null, hr: 'HOD-1' },
      expected: ['EMP-HR'],
    },
    {
      name: 'combined HOD/HR mappings',
      requesterLevel: 'hod',
      employee: { idCard: 'EMP-BOTH', hod: 'HOD-1', hr: 'HOD-1' },
      expected: ['EMP-BOTH'],
    },
  ];

  for (const scenario of scenarios) {
    await t.test(scenario.name, async () => {
      mockUserDirectory(
        { idCard: 'HOD-1', userName: 'hod-one', level: scenario.requesterLevel, isAdmin: false },
        [scenario.employee],
      );
      const connection = makeAttendanceConnection();
      const result = await fetchAttendanceApprovalItemsForRequester(connection, {
        COMPCODE: 'PSS',
        requesterId: 'HOD-1',
      });

      assert.deepEqual(result, []);
      assert.equal(connection.calls.length, 1);
      assert.match(connection.calls[0].sql, /AND IDCARD IN \(:employee0\)/);
      assert.deepEqual(connection.calls[0].binds, { employee0: scenario.expected[0] });
    });
  }
});

test('combined HOD and HR assignments include both mapped employee sets', async () => {
  mockUserDirectory(
    { idCard: 'HOD-1', userName: 'hod-one', level: 'hod', isAdmin: false },
    [
      { idCard: 'EMP-HOD', hod: 'HOD-1', hr: null },
      { idCard: 'EMP-HR', hod: null, hr: 'HOD-1' },
      { idCard: 'EMP-OTHER', hod: 'HOD-2', hr: 'HR-2' },
    ],
  );
  const connection = makeAttendanceConnection();

  await fetchAttendanceApprovalItemsForRequester(connection, {
    COMPCODE: 'PSS',
    requesterId: 'HOD-1',
  });

  assert.equal(connection.calls.length, 1);
  assert.match(connection.calls[0].sql, /AND IDCARD IN \(:employee0, :employee1\)/);
  assert.deepEqual(connection.calls[0].binds, {
    employee0: 'EMP-HOD',
    employee1: 'EMP-HR',
  });
});

test('empty or unavailable mappings never execute an unrestricted attendance query', async (t) => {
  for (const [name, employees] of [['empty', []], ['unavailable', undefined]]) {
    await t.test(name, async () => {
      mockUserDirectory(
        { idCard: 'HOD-1', userName: 'hod-one', level: 'hod', isAdmin: false },
        employees,
      );
      const connection = makeAttendanceConnection();

      const result = await fetchAttendanceApprovalItemsForRequester(connection, {
        COMPCODE: 'PSS',
        requesterId: 'HOD-1',
      });

      assert.deepEqual(result, []);
      assert.equal(connection.calls.length, 0);
    });
  }
});

test('notification response is empty when the requester has no mapped employees', async () => {
  mockUserDirectory(
    { idCard: 'HOD-1', userName: 'hod-one', level: 'hod', isAdmin: false },
    [],
  );
  const response = {
    json(body) {
      this.body = body;
      return this;
    },
  };

  await getPermissionRequest({ headers: { idcard: 'HOD-1', compcode: 'PSS' } }, response);

  assert.deepEqual(response.body.data, []);
});

test('admin access remains role-based and non-boolean all-employee flags fail closed', async () => {
  const connection = makeAttendanceConnection();
  await fetchAttendanceApprovalItemsForRequester(connection, {
    COMPCODE: 'PSS',
    requesterId: 'ADMIN-1',
    requesterScope: {
      requester: { idCard: 'ADMIN-1', level: 'admin', isAdmin: false },
      employeeIds: [],
    },
  });

  assert.equal(connection.calls.length, 1);
  assert.doesNotMatch(connection.calls[0].sql, /AND IDCARD IN/);

  const unauthorizedConnection = makeAttendanceConnection();
  const result = await fetchAttendanceApprovalItems(unauthorizedConnection, {
    COMPCODE: 'PSS',
    employeeIds: null,
    includeAll: 'true',
  });

  assert.deepEqual(result, []);
  assert.equal(unauthorizedConnection.calls.length, 0);
});
