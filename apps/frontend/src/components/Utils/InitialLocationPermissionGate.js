import { AppState } from 'react-native';
import { requestInitialForegroundLocationPermission } from './ForegroundLocationPermission';

export function startInitialLocationPermissionFlow({
  appState = AppState,
  requestPermission = requestInitialForegroundLocationPermission,
} = {}) {
  let disposed = false;
  let started = false;

  const startWhenActive = () => {
    if (disposed || started || appState.currentState !== 'active') return;

    started = true;
    Promise.resolve(requestPermission({
      shouldRequest: () => !disposed && appState.currentState === 'active',
    })).then(result => {
      if (result?.initialPrompt === 'deferred-inactive' && !disposed) {
        started = false;
        startWhenActive();
      }
    }).catch(() => undefined);
  };

  const subscription = appState.addEventListener('change', (nextState) => {
    if (nextState === 'active') startWhenActive();
  });

  startWhenActive();

  return () => {
    disposed = true;
    subscription?.remove?.();
  };
}
