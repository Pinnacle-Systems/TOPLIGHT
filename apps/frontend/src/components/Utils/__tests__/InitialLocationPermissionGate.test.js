jest.mock('react-native', () => ({
  AppState: {},
}));

jest.mock('../ForegroundLocationPermission', () => ({
  requestInitialForegroundLocationPermission: jest.fn(),
}));

const { startInitialLocationPermissionFlow } = require('../InitialLocationPermissionGate');

const createHarness = (initialState = 'active') => {
  let onChange;
  const remove = jest.fn();
  const requestPermission = jest.fn().mockResolvedValue({ level: 'denied' });
  const appState = {
    currentState: initialState,
    addEventListener: jest.fn((event, callback) => {
      expect(event).toBe('change');
      onChange = callback;
      return { remove };
    }),
  };
  return {
    appState,
    requestPermission,
    activate() {
      appState.currentState = 'active';
      onChange('active');
    },
    background() {
      appState.currentState = 'background';
      onChange('background');
    },
    remove,
  };
};

describe('startInitialLocationPermissionFlow', () => {
  test('waits for an active application before starting the prompt', () => {
    const harness = createHarness('background');

    const cleanup = startInitialLocationPermissionFlow(harness);

    expect(harness.requestPermission).not.toHaveBeenCalled();
    harness.activate();
    expect(harness.requestPermission).toHaveBeenCalledTimes(1);
    cleanup();
  });

  test('passes a live active-state guard to the asynchronous permission flow', () => {
    const harness = createHarness('active');

    const cleanup = startInitialLocationPermissionFlow(harness);
    const options = harness.requestPermission.mock.calls[0][0];
    expect(options.shouldRequest()).toBe(true);
    harness.background();
    expect(options.shouldRequest()).toBe(false);
    cleanup();
  });

  test('cleanup removes the listener and invalidates the active-state guard', () => {
    const harness = createHarness('active');

    const cleanup = startInitialLocationPermissionFlow(harness);
    const options = harness.requestPermission.mock.calls[0][0];
    cleanup();

    expect(harness.remove).toHaveBeenCalledTimes(1);
    expect(options.shouldRequest()).toBe(false);
  });
});
