const mockFine = 'android.permission.ACCESS_FINE_LOCATION';
const mockCoarse = 'android.permission.ACCESS_COARSE_LOCATION';

const mockPermissionsAndroid = {
  PERMISSIONS: {
    ACCESS_FINE_LOCATION: mockFine,
    ACCESS_COARSE_LOCATION: mockCoarse,
  },
  RESULTS: {
    GRANTED: 'granted',
    DENIED: 'denied',
    NEVER_ASK_AGAIN: 'never_ask_again',
  },
  check: jest.fn(),
  requestMultiple: jest.fn(),
};

const mockStorage = {
  getItem: jest.fn(),
  setItem: jest.fn(),
  removeItem: jest.fn(),
  getAllKeys: jest.fn(),
  multiRemove: jest.fn(),
};

jest.mock('react-native', () => ({
  PermissionsAndroid: mockPermissionsAndroid,
  Platform: { OS: 'android', Version: 36 },
}));

jest.mock('@react-native-async-storage/async-storage', () => ({
  __esModule: true,
  default: mockStorage,
}));

const {
  INITIAL_LOCATION_PERMISSION_ATTEMPTED_KEY,
  LOCATION_PERMISSION_LEVEL,
  checkForegroundLocationPermission,
  clearStoragePreservingInitialLocationPermission,
  requestForegroundLocationPermission,
  requestInitialForegroundLocationPermission,
} = require('../ForegroundLocationPermission');

describe('ForegroundLocationPermission', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockStorage.getItem.mockResolvedValue(null);
    mockStorage.setItem.mockResolvedValue(undefined);
    mockStorage.removeItem.mockResolvedValue(undefined);
    mockStorage.getAllKeys.mockResolvedValue([]);
    mockStorage.multiRemove.mockResolvedValue(undefined);
  });

  test('reports precise only when fine permission is currently granted', async () => {
    mockPermissionsAndroid.check
      .mockResolvedValueOnce(true)
      .mockResolvedValueOnce(true);

    await expect(checkForegroundLocationPermission()).resolves.toMatchObject({
      level: LOCATION_PERMISSION_LEVEL.PRECISE,
      granted: true,
      precise: true,
    });
  });

  test('reports approximate when only coarse permission is currently granted', async () => {
    mockPermissionsAndroid.check
      .mockResolvedValueOnce(false)
      .mockResolvedValueOnce(true);

    await expect(checkForegroundLocationPermission()).resolves.toMatchObject({
      level: LOCATION_PERMISSION_LEVEL.APPROXIMATE,
      granted: true,
      precise: false,
    });
  });

  test('reports denied when neither foreground permission is granted', async () => {
    mockPermissionsAndroid.check
      .mockResolvedValueOnce(false)
      .mockResolvedValueOnce(false);

    await expect(checkForegroundLocationPermission()).resolves.toMatchObject({
      level: LOCATION_PERMISSION_LEVEL.DENIED,
      granted: false,
      canRequest: true,
    });
  });

  test('maps a coarse-only request result to approximate', async () => {
    mockPermissionsAndroid.requestMultiple.mockResolvedValue({
      [mockFine]: mockPermissionsAndroid.RESULTS.DENIED,
      [mockCoarse]: mockPermissionsAndroid.RESULTS.GRANTED,
    });

    await expect(requestForegroundLocationPermission()).resolves.toMatchObject({
      level: LOCATION_PERMISSION_LEVEL.APPROXIMATE,
      granted: true,
      precise: false,
    });
    expect(mockPermissionsAndroid.requestMultiple).toHaveBeenCalledWith([mockFine, mockCoarse]);
  });

  test('maps never-ask-again to permanently denied', async () => {
    mockPermissionsAndroid.requestMultiple.mockResolvedValue({
      [mockFine]: mockPermissionsAndroid.RESULTS.NEVER_ASK_AGAIN,
      [mockCoarse]: mockPermissionsAndroid.RESULTS.DENIED,
    });

    await expect(requestForegroundLocationPermission()).resolves.toMatchObject({
      level: LOCATION_PERMISSION_LEVEL.BLOCKED,
      granted: false,
      canRequest: false,
    });
  });

  test('serializes overlapping permission requests into one native dialog', async () => {
    let finishRequest;
    mockPermissionsAndroid.requestMultiple.mockImplementation(() => new Promise((resolve) => {
      finishRequest = resolve;
    }));

    const first = requestForegroundLocationPermission();
    const second = requestForegroundLocationPermission();

    expect(mockPermissionsAndroid.requestMultiple).toHaveBeenCalledTimes(1);
    finishRequest({
      [mockFine]: mockPermissionsAndroid.RESULTS.GRANTED,
      [mockCoarse]: mockPermissionsAndroid.RESULTS.GRANTED,
    });
    await expect(Promise.all([first, second])).resolves.toEqual([
      expect.objectContaining({ level: LOCATION_PERMISSION_LEVEL.PRECISE }),
      expect.objectContaining({ level: LOCATION_PERMISSION_LEVEL.PRECISE }),
    ]);
  });

  test('first-launch flow skips storage and prompting when Android already granted permission', async () => {
    mockPermissionsAndroid.check
      .mockResolvedValueOnce(true)
      .mockResolvedValueOnce(true);

    await expect(requestInitialForegroundLocationPermission()).resolves.toMatchObject({
      level: LOCATION_PERMISSION_LEVEL.PRECISE,
      initialPrompt: 'already-granted',
    });
    expect(mockStorage.getItem).not.toHaveBeenCalled();
    expect(mockPermissionsAndroid.requestMultiple).not.toHaveBeenCalled();
  });

  test('first-launch flow does not repeat a previously attempted prompt', async () => {
    mockPermissionsAndroid.check
      .mockResolvedValueOnce(false)
      .mockResolvedValueOnce(false);
    mockStorage.getItem.mockResolvedValue('true');

    await expect(requestInitialForegroundLocationPermission()).resolves.toMatchObject({
      level: LOCATION_PERMISSION_LEVEL.DENIED,
      initialPrompt: 'already-attempted',
    });
    expect(mockPermissionsAndroid.requestMultiple).not.toHaveBeenCalled();
  });

  test('first-launch flow does not prompt when the OS permission check fails', async () => {
    mockPermissionsAndroid.check.mockRejectedValue(new Error('check failed'));

    await expect(requestInitialForegroundLocationPermission()).resolves.toMatchObject({
      level: LOCATION_PERMISSION_LEVEL.DENIED,
      initialPrompt: 'check-error',
      error: 'check failed',
    });
    expect(mockStorage.setItem).not.toHaveBeenCalled();
    expect(mockPermissionsAndroid.requestMultiple).not.toHaveBeenCalled();
  });

  test('records the initial attempt before requesting fine and coarse permission', async () => {
    mockPermissionsAndroid.check
      .mockResolvedValueOnce(false)
      .mockResolvedValueOnce(false);
    mockPermissionsAndroid.requestMultiple.mockResolvedValue({
      [mockFine]: mockPermissionsAndroid.RESULTS.DENIED,
      [mockCoarse]: mockPermissionsAndroid.RESULTS.DENIED,
    });

    await expect(requestInitialForegroundLocationPermission()).resolves.toMatchObject({
      level: LOCATION_PERMISSION_LEVEL.DENIED,
      initialPrompt: 'requested',
    });
    expect(mockStorage.setItem).toHaveBeenCalledWith(
      INITIAL_LOCATION_PERMISSION_ATTEMPTED_KEY,
      'true',
    );
    expect(mockStorage.setItem.mock.invocationCallOrder[0]).toBeLessThan(
      mockPermissionsAndroid.requestMultiple.mock.invocationCallOrder[0],
    );
  });

  test('does not open the native dialog after the app becomes inactive', async () => {
    let active = true;
    mockPermissionsAndroid.check
      .mockResolvedValueOnce(false)
      .mockResolvedValueOnce(false);
    mockStorage.setItem.mockImplementation(async () => {
      active = false;
    });

    await expect(requestInitialForegroundLocationPermission({
      shouldRequest: () => active,
    })).resolves.toMatchObject({
      initialPrompt: 'deferred-inactive',
    });

    expect(mockPermissionsAndroid.requestMultiple).not.toHaveBeenCalled();
    expect(mockStorage.removeItem).toHaveBeenCalledWith(
      INITIAL_LOCATION_PERMISSION_ATTEMPTED_KEY,
    );
  });

  test('logout storage cleanup preserves the initial permission sentinel', async () => {
    mockStorage.getAllKeys.mockResolvedValue([
      'userName',
      INITIAL_LOCATION_PERMISSION_ATTEMPTED_KEY,
      'companyCode',
    ]);

    await clearStoragePreservingInitialLocationPermission();

    expect(mockStorage.multiRemove).toHaveBeenCalledWith(['userName', 'companyCode']);
  });

  test.each(['read', 'write'])('storage %s failure skips the native prompt', async (operation) => {
    mockPermissionsAndroid.check
      .mockResolvedValueOnce(false)
      .mockResolvedValueOnce(false);
    if (operation === 'read') {
      mockStorage.getItem.mockRejectedValue(new Error('read failed'));
    } else {
      mockStorage.setItem.mockRejectedValue(new Error('write failed'));
    }

    await expect(requestInitialForegroundLocationPermission()).resolves.toMatchObject({
      level: LOCATION_PERMISSION_LEVEL.DENIED,
      initialPrompt: 'storage-error',
    });
    expect(mockPermissionsAndroid.requestMultiple).not.toHaveBeenCalled();
  });

  test('permission request exception is returned as denial and never blocks the caller', async () => {
    mockPermissionsAndroid.requestMultiple.mockRejectedValue(new Error('native failure'));

    await expect(requestForegroundLocationPermission()).resolves.toMatchObject({
      level: LOCATION_PERMISSION_LEVEL.DENIED,
      granted: false,
      canRequest: true,
      error: 'native failure',
    });
  });
});
