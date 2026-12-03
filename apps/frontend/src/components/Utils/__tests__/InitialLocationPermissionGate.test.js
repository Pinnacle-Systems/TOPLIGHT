jest.mock('react-native', () => ({
  AppState: {},
  InteractionManager: {},
}));

jest.mock('../ForegroundLocationPermission', () => ({
  requestInitialForegroundLocationPermission: jest.fn(),
}));

const { startInitialLocationPermissionFlow } = require('../InitialLocationPermissionGate');

const createHarness = (initialState = 'active') => {
  let onChange;
  let interactionCallback;
  const remove = jest.fn();
  const cancel = jest.fn();
  const requestPermission = jest.fn().mockResolvedValue({ level: 'denied' });
  const appState = {
    currentState: initialState,
    addEventListener: jest.fn((event, callback) => {
      expect(event).toBe('change');
      onChange = callback;
      return { remove };
    }),
  };
  const interactionManager = {
    runAfterInteractions: jest.fn((callback) => {
      interactionCallback = callback;
      return { cancel };
    }),
  };

  return {
    appState,
    interactionManager,
    requestPermission,
    activate() {
      appState.currentState = 'active';
      onChange('active');
    },
    background() {
      appState.currentState = 'background';
      onChange('background');
    },
    finishInteractions() {
      interactionCallback();
    },
    remove,
    cancel,
  };
};

describe('startInitialLocationPermissionFlow', () => {
  test('waits for an active application before scheduling the prompt', () => {
    const harness = createHarness('background');

    const cleanup = startInitialLocationPermissionFlow(harness);

    expect(harness.interactionManager.runAfterInteractions).not.toHaveBeenCalled();
    harness.activate();
    expect(harness.interactionManager.runAfterInteractions).toHaveBeenCalledTimes(1);
    harness.finishInteractions();
    expect(harness.requestPermission).toHaveBeenCalledTimes(1);
    cleanup();
  });

  test('does not request permission if the app becomes inactive before interactions finish', () => {
    const harness = createHarness('active');

    const cleanup = startInitialLocationPermissionFlow(harness);
    harness.background();
    harness.finishInteractions();

    expect(harness.requestPermission).not.toHaveBeenCalled();
    harness.activate();
    harness.finishInteractions();
    expect(harness.requestPermission).toHaveBeenCalledTimes(1);
    cleanup();
  });

  test('cleanup removes the listener, cancels scheduled work and invalidates late callbacks', () => {
    const harness = createHarness('active');

    const cleanup = startInitialLocationPermissionFlow(harness);
    cleanup();
    harness.finishInteractions();

    expect(harness.remove).toHaveBeenCalledTimes(1);
    expect(harness.cancel).toHaveBeenCalledTimes(1);
    expect(harness.requestPermission).not.toHaveBeenCalled();
  });
});
