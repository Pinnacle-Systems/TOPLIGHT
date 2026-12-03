import { AppState, InteractionManager } from 'react-native';
import { requestInitialForegroundLocationPermission } from './ForegroundLocationPermission';

export function startInitialLocationPermissionFlow({
  appState = AppState,
  interactionManager = InteractionManager,
  requestPermission = requestInitialForegroundLocationPermission,
} = {}) {
  let disposed = false;
  let started = false;
  let scheduled = false;
  let interactionHandle = null;

  const scheduleWhenReady = () => {
    if (disposed || started || scheduled || appState.currentState !== 'active') return;

    scheduled = true;
    interactionHandle = interactionManager.runAfterInteractions(() => {
      scheduled = false;
      if (disposed || started || appState.currentState !== 'active') return;

      started = true;
      Promise.resolve(requestPermission()).catch(() => undefined);
    });
  };

  const subscription = appState.addEventListener('change', (nextState) => {
    if (nextState === 'active') scheduleWhenReady();
  });

  scheduleWhenReady();

  return () => {
    disposed = true;
    subscription?.remove?.();
    interactionHandle?.cancel?.();
  };
}
