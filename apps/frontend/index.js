/**
 * @format
 */
import NewRelic from 'newrelic-react-native-agent';
import { NEW_RELIC_ANDROID_APP_TOKEN, NEW_RELIC_IOS_APP_TOKEN } from '@env';
import { AppRegistry, Platform } from 'react-native';
import App from './App';
import { name as appName } from './app.json';

const appToken = Platform.select({
  android: NEW_RELIC_ANDROID_APP_TOKEN,
  ios: NEW_RELIC_IOS_APP_TOKEN,
});

if (appToken?.trim()) {
  NewRelic.startAgent(appToken, {
    analyticsEventEnabled: true,
    crashReportingEnabled: true,
    interactionTracingEnabled: true,
    networkRequestEnabled: true,
    networkErrorRequestEnabled: true,
    distributedTracingEnabled: true,
    jsErrorReportingEnabled: true,
  });
} else {
  console.warn(`[New Relic] No mobile app token configured for ${Platform.OS}.`);
}

AppRegistry.registerComponent(appName, () => App);
