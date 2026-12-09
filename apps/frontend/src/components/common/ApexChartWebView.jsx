import React, { useCallback, useMemo } from 'react';
import { View } from 'react-native';
import WebView from 'react-native-webview';
import { useAppTheme } from '../../theme';
import { recordNewRelicErrorEvent } from '../../utils/NewRelicLogger';

/**
 * Builds standalone HTML that renders an ApexCharts configuration inside a WebView.
 */
export function buildApexChartHtml({
    chartId = 'chart',
    optionsJson,
    height = 280,
    includeInterFont = false,
}) {
    const fontTag = includeInterFont
        ? '<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;600;700&display=swap" rel="stylesheet">'
        : '';
    const fontCss = includeInterFont ? "font-family:'Inter',sans-serif!important;" : '';

    return `<!DOCTYPE html>
<html>
<head>
  <meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,user-scalable=no">
  <script src="https://cdn.jsdelivr.net/npm/apexcharts"></script>
  ${fontTag}
  <style>
    * { ${fontCss} box-sizing: border-box; margin: 0; padding: 0; }
    html, body { width: 100%; height: ${height}px; background: transparent; overflow: hidden; }
    #${chartId} { width: 100%; height: ${height}px; }
    .apexcharts-text, .apexcharts-legend-text { font-size: 11px !important; }
  </style>
</head>
<body>
  <div id="${chartId}"></div>
  <script>
    document.addEventListener('DOMContentLoaded', function () {
      try {
        var options = ${optionsJson};
        options.chart = options.chart || {};
        options.chart.height = ${height};
        options.chart.width = '100%';
        options.chart.background = 'transparent';
        options.chart.toolbar = options.chart.toolbar || { show: false };
        var chart = new ApexCharts(document.getElementById('${chartId}'), options);
        chart.render();
      } catch (e) {
        if (window.ReactNativeWebView && window.ReactNativeWebView.postMessage) {
          window.ReactNativeWebView.postMessage(JSON.stringify({
            type: 'chartError',
            error: e.message || 'Chart rendering failed'
          }));
        }
        document.body.innerHTML =
          '<p style="color:red;font-size:12px;padding:8px">Chart error: ' + e.message + '</p>';
      }
    });
  </script>
</body>
</html>`;
}

/**
 * Theme-aware ApexCharts WebView wrapper with NewRelic error reporting.
 */
export default function ApexChartWebView({
    chartId = 'chart',
    chartKey,
    options,
    height = 280,
    telemetrySource = 'Dashboard',
    loadErrorDescription = 'Dashboard chart WebView failed to load',
    includeInterFont = false,
}) {
    const { theme } = useAppTheme();

    const html = useMemo(() => {
        const themedOptions = {
            ...options,
            theme: options?.theme || { mode: theme.mode },
            chart: {
                ...options?.chart,
                foreColor: options?.chart?.foreColor || theme.colors.textSecondary,
            },
            grid: options?.grid
                ? { ...options.grid, borderColor: options.grid.borderColor || theme.colors.divider }
                : { borderColor: theme.colors.divider },
        };
        return buildApexChartHtml({
            chartId,
            optionsJson: JSON.stringify(themedOptions),
            height,
            includeInterFont,
        });
    }, [chartId, height, includeInterFont, options, theme]);

    const handleChartMessage = useCallback(
        (event) => {
            try {
                const message = JSON.parse(event.nativeEvent.data);
                if (message?.type === 'chartError') {
                    recordNewRelicErrorEvent(
                        `${telemetrySource}.webViewChart`,
                        new Error(message.error || 'Chart rendering failed'),
                    );
                }
            } catch (error) {
                recordNewRelicErrorEvent(`${telemetrySource}.handleChartMessage`, error);
            }
        },
        [telemetrySource],
    );

    const handleChartError = useCallback(() => {
        recordNewRelicErrorEvent(
            `${telemetrySource}.webViewLoad`,
            new Error(loadErrorDescription),
        );
    }, [loadErrorDescription, telemetrySource]);

    return (
        <View style={{ height, width: '100%' }}>
            <WebView
                key={chartKey || chartId}
                originWhitelist={['*']}
                source={{ html }}
                style={{ flex: 1, backgroundColor: 'transparent' }}
                scrollEnabled={false}
                javaScriptEnabled
                nestedScrollEnabled={false}
                onMessage={handleChartMessage}
                onError={handleChartError}
            />
        </View>
    );
}
