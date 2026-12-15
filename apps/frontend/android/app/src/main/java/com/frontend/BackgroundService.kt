package com.frontend

import android.Manifest
import android.app.*
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.location.Geocoder
import android.location.Location
import android.location.LocationManager
import android.os.*
import android.util.Log
import androidx.core.content.ContextCompat
import androidx.core.app.NotificationCompat
import android.app.NotificationManager
import androidx.work.*
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.ReactContext
import com.facebook.react.bridge.WritableMap
import com.facebook.react.modules.core.DeviceEventManagerModule
import com.google.android.gms.location.*
import okhttp3.*
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONObject
import android.content.SharedPreferences
import java.util.Locale
import java.util.concurrent.TimeUnit

class BackgroundService : Service() {

    companion object {
        const val ACTION_START = "com.frontend.ACTION_START"
        const val ACTION_STOP = "com.frontend.ACTION_STOP"
        const val ACTION_START_TRACKING = "com.frontend.ACTION_START_TRACKING"
        const val ACTION_STOP_TRACKING = "com.frontend.ACTION_STOP_TRACKING"
        const val ACTION_UPDATE_CONFIG = "com.frontend.ACTION_UPDATE_CONFIG"
        
        private const val CHANNEL_ID = "background_service_channel"
        private const val NOTIFICATION_ID = 101
        private const val WAKE_LOCK_TAG = "com.frontend::BackgroundServiceWakelock"
        private const val HEARTBEAT_INTERVAL = 30 * 60 * 1000L // 30 minutes
        private const val LOCATION_RETRY_BASE_MS = 5000L
        private const val LOCATION_RETRY_MAX_MS = 60000L
        private const val LOCATION_REQUEST_TIMEOUT_MS = 15000L
        private const val LOCATION_WATCHDOG_INTERVAL_MS = 10000L
        private const val LOCATION_STALE_TIMEOUT_MS = 30000L
        private const val MAX_LOCATION_AGE_MS = 120000L
        private const val MAX_FUTURE_LOCATION_SKEW_MS = 10000L
        private const val TAG = "BackgroundService"

        // Default values loaded from BuildConfig (which reads .env at build time)
        val DEFAULT_LOCATION_INTERVAL = BuildConfig.LOCATION_INTERVAL.toLongOrNull() ?: 5000L
        val DEFAULT_FASTEST_INTERVAL = BuildConfig.LOCATION_FASTEST_INTERVAL.toLongOrNull() ?: 3000L
        val DEFAULT_MIN_DISTANCE = BuildConfig.LOCATION_MIN_DISTANCE.toFloatOrNull() ?: 3f

        var isTrackingEnabled = false
            private set
        var reactContext: ReactContext? = null
        var trackingConfig = TrackingConfig(
            interval = DEFAULT_LOCATION_INTERVAL,
            fastestInterval = DEFAULT_FASTEST_INTERVAL,
            priority = LocationRequest.PRIORITY_HIGH_ACCURACY,
            apiUrl = BuildConfig.LOCATION_API_URL,
            maxWaitTime = DEFAULT_LOCATION_INTERVAL * 2,
            minUpdateDistance = DEFAULT_MIN_DISTANCE
        )

        private const val SHARED_PREFS_NAME = "TrackingPrefs"

        fun getAppPreferences(context: Context): SharedPreferences {
            return context.getSharedPreferences(SHARED_PREFS_NAME, Context.MODE_PRIVATE)
        }
    }

    private var wakeLock: PowerManager.WakeLock? = null
    private var handler: Handler? = null
    private var heartbeatRunnable: Runnable? = null
    private var fusedLocationClient: FusedLocationProviderClient? = null
    private var locationCallback: LocationCallback? = null
    private var locationRequest: LocationRequest? = null
    private var locationRequestPending = false
    private var locationRequestGeneration = 0
    private var locationRetryAttempt = 0
    private var locationRetryRunnable: Runnable? = null
    private var locationRequestTimeoutRunnable: Runnable? = null
    private var locationWatchdogRunnable: Runnable? = null
    private var lastLocationElapsedRealtimeMs = 0L
    private var trackingStartedWhileForeground = false
    private val okHttpClient = OkHttpClient()

    data class TrackingConfig(
        val interval: Long,
        val fastestInterval: Long,
        val priority: Int,
        val apiUrl: String,
        val maxWaitTime: Long,
        val minUpdateDistance: Float = DEFAULT_MIN_DISTANCE
    )

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onCreate() {
        super.onCreate()
        Log.d(TAG, "Service onCreate")
        initializeWakeLock()
        startForegroundService()
        startHeartbeat()
    }

    private fun initializeWakeLock() {
        val powerManager = getSystemService(Context.POWER_SERVICE) as PowerManager
        wakeLock = powerManager.newWakeLock(
            PowerManager.PARTIAL_WAKE_LOCK or PowerManager.ON_AFTER_RELEASE,
            WAKE_LOCK_TAG
        ).apply {
            setReferenceCounted(false)
            acquire(HEARTBEAT_INTERVAL * 2)
        }
    }

    private fun startForegroundService() {
        createNotificationChannel()
        val notification = buildPersistentNotification()
        try {
            startForeground(NOTIFICATION_ID, notification)
            Log.d(TAG, "Foreground service started")
        } catch (e: Exception) {
            Log.e(TAG, "Foreground service start failed", e)
            sendErrorToJS("SERVICE_ERROR", e.message ?: "Foreground GPS service could not start")
            stopSelf()
        }
    }

    private fun createNotificationChannel() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val channel = NotificationChannel(
                CHANNEL_ID,
                "Live Tracking Service",
                NotificationManager.IMPORTANCE_LOW
            ).apply {
                description = "Running in background to track your location"
                setShowBadge(false)
                lockscreenVisibility = Notification.VISIBILITY_PUBLIC
                enableVibration(false)
                enableLights(false)
            }
            (getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager)
                .createNotificationChannel(channel)
        }
    }

    private fun buildPersistentNotification(): Notification {
        val launchIntent = packageManager.getLaunchIntentForPackage(packageName)?.apply {
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TASK
        }

        val pendingIntent = PendingIntent.getActivity(
            this,
            0,
            launchIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )

        val prefs = getSharedPreferences(SHARED_PREFS_NAME, Context.MODE_PRIVATE)
        val docID = prefs?.getString("docId", null)
        val notifTitle = if (isTrackingEnabled) BuildConfig.LOCATION_NOTIFICATION_TITLE else "TOPLIGHT App"
        
        return NotificationCompat.Builder(this, CHANNEL_ID)
            .setContentTitle(notifTitle)
            .setContentText(if (isTrackingEnabled && docID != null) "Your Onduty ID: $docID" else "Service active")
            .setSmallIcon(android.R.drawable.ic_menu_mylocation)
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .setOngoing(true)
            .setAutoCancel(false)
            .setCategory(NotificationCompat.CATEGORY_SERVICE)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setContentIntent(pendingIntent)
            .setSound(null)
            .build()
    }

    private fun startHeartbeat() {
        handler = Handler(Looper.getMainLooper())
        heartbeatRunnable = object : Runnable {
            override fun run() {
                handler?.postDelayed(this, HEARTBEAT_INTERVAL)
            }
        }
        handler?.post(heartbeatRunnable!!)
    }

    private fun updateNotification() {
        val notification = buildPersistentNotification()
        (getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager)
            .notify(NOTIFICATION_ID, notification)
    }

    private fun hasForegroundLocationPermission(): Boolean {
        val fineGranted = ContextCompat.checkSelfPermission(
            this,
            Manifest.permission.ACCESS_FINE_LOCATION
        ) == PackageManager.PERMISSION_GRANTED
        val coarseGranted = ContextCompat.checkSelfPermission(
            this,
            Manifest.permission.ACCESS_COARSE_LOCATION
        ) == PackageManager.PERMISSION_GRANTED
        return fineGranted || coarseGranted
    }

    private fun hasBackgroundLocationPermission(): Boolean {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) return true
        return ContextCompat.checkSelfPermission(
            this,
            Manifest.permission.ACCESS_BACKGROUND_LOCATION
        ) == PackageManager.PERMISSION_GRANTED
    }

    private fun isDeviceLocationEnabled(): Boolean {
        val manager = getSystemService(Context.LOCATION_SERVICE) as? LocationManager ?: return false
        return try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                manager.isLocationEnabled
            } else {
                manager.isProviderEnabled(LocationManager.GPS_PROVIDER) ||
                    manager.isProviderEnabled(LocationManager.NETWORK_PROVIDER)
            }
        } catch (e: Exception) {
            Log.w(TAG, "Could not read device location settings", e)
            false
        }
    }

    private fun hasActiveTrackingConfig(): Boolean {
        val prefs = getSharedPreferences(SHARED_PREFS_NAME, Context.MODE_PRIVATE)
        return !prefs.getString("docId", null).isNullOrEmpty() &&
            !prefs.getString("userId", null).isNullOrEmpty()
    }

    private fun cancelLocationRetry() {
        locationRetryRunnable?.let { handler?.removeCallbacks(it) }
        locationRetryRunnable = null
    }

    private fun cancelLocationWatchdog() {
        locationWatchdogRunnable?.let { handler?.removeCallbacks(it) }
        locationWatchdogRunnable = null
    }

    private fun cancelLocationRequestTimeout() {
        locationRequestTimeoutRunnable?.let { handler?.removeCallbacks(it) }
        locationRequestTimeoutRunnable = null
    }

    private fun scheduleLocationRetry() {
        if (!hasActiveTrackingConfig() || locationRetryRunnable != null) return

        val multiplier = 1L shl locationRetryAttempt.coerceAtMost(4)
        val delayMs = (LOCATION_RETRY_BASE_MS * multiplier).coerceAtMost(LOCATION_RETRY_MAX_MS)
        locationRetryAttempt = (locationRetryAttempt + 1).coerceAtMost(5)
        val serviceHandler = handler ?: Handler(Looper.getMainLooper()).also { handler = it }
        val retry = Runnable {
            locationRetryRunnable = null
            if (!hasActiveTrackingConfig()) return@Runnable
            clearLocationRequest()
            startLocationUpdates()
        }
        locationRetryRunnable = retry
        serviceHandler.postDelayed(retry, delayMs)
    }

    private fun reportLocationFailure(code: String, message: String) {
        sendErrorToJS(code, message)
        scheduleLocationRetry()
    }

    private fun scheduleLocationWatchdog() {
        cancelLocationWatchdog()
        val generation = locationRequestGeneration
        val serviceHandler = handler ?: Handler(Looper.getMainLooper()).also { handler = it }
        val watchdog = Runnable {
            locationWatchdogRunnable = null
            if (generation != locationRequestGeneration || !isTrackingEnabled) return@Runnable

            val elapsed = SystemClock.elapsedRealtime() - lastLocationElapsedRealtimeMs
            if (elapsed >= LOCATION_STALE_TIMEOUT_MS) {
                reportLocationFailure("LOCATION_TIMEOUT", "No fresh GPS update was received")
            } else {
                scheduleLocationWatchdog()
            }
        }
        locationWatchdogRunnable = watchdog
        serviceHandler.postDelayed(watchdog, LOCATION_WATCHDOG_INTERVAL_MS)
    }

    private fun isFreshLocation(location: Location): Boolean {
        if (!location.latitude.isFinite() || !location.longitude.isFinite() ||
            location.latitude !in -90.0..90.0 || location.longitude !in -180.0..180.0 ||
            !location.hasAccuracy() || !location.accuracy.isFinite() ||
            location.accuracy < 0f || location.time <= 0L) return false
        val age = System.currentTimeMillis() - location.time
        return age >= -MAX_FUTURE_LOCATION_SKEW_MS && age <= MAX_LOCATION_AGE_MS
    }

    private fun clearLocationRequest() {
        locationRequestGeneration += 1
        locationRequestPending = false
        isTrackingEnabled = false
        cancelLocationRequestTimeout()
        cancelLocationWatchdog()
        val callback = locationCallback
        locationCallback = null
        if (callback != null) {
            fusedLocationClient?.removeLocationUpdates(callback)
                ?.addOnFailureListener { error ->
                    Log.w(TAG, "Could not remove stale location callback", error)
                }
        }
    }

    private fun startLocationUpdates() {
        if (isTrackingEnabled || locationRequestPending || !hasActiveTrackingConfig()) return

        if (isAppInForeground()) trackingStartedWhileForeground = true
        if (!hasForegroundLocationPermission()) {
            reportLocationFailure(
                "LOCATION_PERMISSION_REQUIRED",
                "Foreground location permission is not granted"
            )
            return
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q &&
            !trackingStartedWhileForeground &&
            !isAppInForeground() &&
            !hasBackgroundLocationPermission()
        ) {
            reportLocationFailure(
                "BACKGROUND_LOCATION_PERMISSION_REQUIRED",
                "Background location permission is required to resume tracking while the app is closed"
            )
            return
        }
        if (!isDeviceLocationEnabled()) {
            reportLocationFailure("LOCATION_DISABLED", "Enable device location services to resume tracking")
            return
        }

        fusedLocationClient = LocationServices.getFusedLocationProviderClient(this)

        locationRequest = LocationRequest.create().apply {
            interval = trackingConfig.interval
            fastestInterval = trackingConfig.fastestInterval
            priority = trackingConfig.priority
            maxWaitTime = trackingConfig.maxWaitTime
            smallestDisplacement = trackingConfig.minUpdateDistance
        }

        val generation = ++locationRequestGeneration
        locationCallback = object : LocationCallback() {
            override fun onLocationResult(locationResult: LocationResult) {
                super.onLocationResult(locationResult)
                if (generation != locationRequestGeneration) return
                val location = locationResult.locations.lastOrNull(::isFreshLocation)
                if (location == null) {
                    reportLocationFailure("LOCATION_TIMEOUT", "No fresh GPS update was received")
                    return
                }
                locationRequestPending = false
                cancelLocationRequestTimeout()
                isTrackingEnabled = true
                lastLocationElapsedRealtimeMs = SystemClock.elapsedRealtime()
                locationRetryAttempt = 0
                cancelLocationRetry()
                updateNotification()
                scheduleLocationWatchdog()
                Log.d(TAG, "New location: ${location.latitude}, ${location.longitude}")
                sendLocationToApi(location)
                sendLocationToJS(location)
            }

            override fun onLocationAvailability(availability: LocationAvailability) {
                super.onLocationAvailability(availability)
                if (generation != locationRequestGeneration) return
                if (!availability.isLocationAvailable) {
                    if (!hasForegroundLocationPermission()) {
                        reportLocationFailure(
                            "LOCATION_PERMISSION_REQUIRED",
                            "Foreground location permission is not granted"
                        )
                    } else if (!isDeviceLocationEnabled()) {
                        reportLocationFailure("LOCATION_DISABLED", "Enable device location services to resume tracking")
                    } else {
                        Log.w(TAG, "Location not available")
                        val fixAge = if (lastLocationElapsedRealtimeMs > 0L) {
                            SystemClock.elapsedRealtime() - lastLocationElapsedRealtimeMs
                        } else {
                            Long.MAX_VALUE
                        }
                        if (isTrackingEnabled && fixAge >= LOCATION_STALE_TIMEOUT_MS) {
                            reportLocationFailure("LOCATION_UNAVAILABLE", "Location services are temporarily unavailable")
                        } else {
                            scheduleLocationRetry()
                        }
                    }
                }
            }
        }

        try {
            locationRequestPending = true
            val serviceHandler = handler ?: Handler(Looper.getMainLooper()).also { handler = it }
            val requestTimeout = Runnable {
                locationRequestTimeoutRunnable = null
                if (generation == locationRequestGeneration && locationRequestPending) {
                    locationRequestPending = false
                    reportLocationFailure("LOCATION_TIMEOUT", "Location request timed out")
                }
            }
            locationRequestTimeoutRunnable = requestTimeout
            serviceHandler.postDelayed(requestTimeout, LOCATION_REQUEST_TIMEOUT_MS)
            fusedLocationClient?.requestLocationUpdates(
                locationRequest!!,
                locationCallback!!,
                Looper.getMainLooper()
            )?.addOnSuccessListener {
                if (generation != locationRequestGeneration) return@addOnSuccessListener
                locationRequestPending = false
                cancelLocationRequestTimeout()
                isTrackingEnabled = true
                lastLocationElapsedRealtimeMs = SystemClock.elapsedRealtime()
                Log.d(TAG, "Location updates started")
                updateNotification()
                scheduleLocationWatchdog()
            }?.addOnFailureListener { error ->
                if (generation != locationRequestGeneration) return@addOnFailureListener
                locationRequestPending = false
                cancelLocationRequestTimeout()
                isTrackingEnabled = false
                val permissionDenied = error is SecurityException
                Log.e(TAG, "Failed to register location updates", error)
                reportLocationFailure(
                    if (permissionDenied) "LOCATION_PERMISSION_REQUIRED" else "LOCATION_ERROR",
                    error.message ?: "Failed to register location updates"
                )
            }
        } catch (e: SecurityException) {
            locationRequestPending = false
            cancelLocationRequestTimeout()
            isTrackingEnabled = false
            Log.e(TAG, "Location permission not granted", e)
            reportLocationFailure("LOCATION_PERMISSION_REQUIRED", "Location permission not granted")
        } catch (e: Exception) {
            locationRequestPending = false
            cancelLocationRequestTimeout()
            isTrackingEnabled = false
            Log.e(TAG, "Failed to start location updates", e)
            reportLocationFailure("LOCATION_ERROR", e.message ?: "Unknown error")
        }
    }

    private fun stopLocationUpdates(clearTrackingConfig: Boolean = true) {
        cancelLocationRetry()
        cancelLocationWatchdog()
        clearLocationRequest()
        locationRetryAttempt = 0
        if (clearTrackingConfig) {
            val prefs = getSharedPreferences(SHARED_PREFS_NAME, Context.MODE_PRIVATE)
            prefs.edit().remove("docId").remove("COMPCODE").remove("apiUrl").remove("userId").apply()
            trackingStartedWhileForeground = false
        }
        Log.d(TAG, "Location updates stopped")
        updateNotification()
    }

    private fun getHumanReadableAddress(lat: Double, lon: Double): String? {
        return try {
            if (!Geocoder.isPresent()) null
            else {
                val geocoder = Geocoder(this, Locale.getDefault())
                val addresses = geocoder.getFromLocation(lat, lon, 1)
                if (!addresses.isNullOrEmpty()) {
                    val addr = addresses[0]
                    val sb = StringBuilder()
                    for (i in 0..addr.maxAddressLineIndex) {
                        if (i > 0) sb.append(", ")
                        sb.append(addr.getAddressLine(i))
                    }
                    val res = sb.toString().trim()
                    if (res.isNotEmpty()) res else null
                } else null
            }
        } catch (e: Exception) {
            null
        }
    }

    private fun sendLocationToApi(location: Location) {
        val prefs = getSharedPreferences(SHARED_PREFS_NAME, Context.MODE_PRIVATE)
        val userId = prefs?.getString("userId", null)
        val docId = prefs?.getString("docId", null)
        val compcode = prefs?.getString("COMPCODE", null)
        val savedApiUrl = prefs?.getString("apiUrl", null)

        // API URL prioritized: 1) SharedPreferences, 2) trackingConfig, 3) BuildConfig (from .env)
        val targetUrl = when {
            !savedApiUrl.isNullOrEmpty() -> savedApiUrl
            !trackingConfig.apiUrl.isNullOrEmpty() -> trackingConfig.apiUrl
            else -> BuildConfig.LOCATION_API_URL
        }

        val address = getHumanReadableAddress(location.latitude, location.longitude)

        val json = JSONObject().apply {
            put("latitude", location.latitude)
            put("longitude", location.longitude)
            if (!address.isNullOrEmpty()) {
                put("address", address)
                put("locationName", address)
            }
            put("timestamp", location.time)
            put("timeStamp", location.time)
            put("accuracy", location.accuracy)
            put("speed", location.speed)
            put("bearing", location.bearing)
            put("altitude", location.altitude)
            put("provider", location.provider)
            put("userId", userId)
            put("docId", docId)
        }

        val requestBody = json.toString().toRequestBody("application/json".toMediaType())

        val request = Request.Builder()
            .url(targetUrl)
            .post(requestBody)
            .addHeader("COMPCODE", "" + compcode)
            .build()

        okHttpClient.newCall(request).enqueue(object : Callback {
            override fun onFailure(call: Call, e: java.io.IOException) {
                Log.e(TAG, "Failed to send location to API: $targetUrl", e)
                sendErrorToJS("API_ERROR", e.message ?: "Failed to send location")
            }

            override fun onResponse(call: Call, response: Response) {
                if (!response.isSuccessful) {
                    Log.e(TAG, "API response not successful: ${response.code}")
                    sendErrorToJS("API_ERROR", "Response code: ${response.code}")
                } else {
                    Log.d(TAG, "Location sent successfully to: $targetUrl")
                }
                response.close()
            }
        })
    }

    private fun sendLocationToJS(location: Location) {
        reactContext?.let { ctx ->
            val params: WritableMap = Arguments.createMap().apply {
                putDouble("latitude", location.latitude)
                putDouble("longitude", location.longitude)
                putDouble("accuracy", location.accuracy.toDouble())
                putDouble("timestamp", location.time.toDouble())
                putDouble("speed", location.speed.toDouble())
                putDouble("bearing", location.bearing.toDouble())
                putDouble("altitude", location.altitude)
                putString("provider", location.provider)
            }
            ctx.getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
                .emit("onLocationUpdate", params)
        }
    }

    private fun sendErrorToJS(errorCode: String, errorMessage: String) {
        reactContext?.let { ctx ->
            val params: WritableMap = Arguments.createMap().apply {
                putString("code", errorCode)
                putString("message", errorMessage)
            }
            ctx.getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
                .emit("onLocationError", params)
        }
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        Log.d(TAG, "onStartCommand with action: ${intent?.action}")
        when (intent?.action) {
            ACTION_START -> {
                trackingStartedWhileForeground = trackingStartedWhileForeground || isAppInForeground()
                startHeartbeat()
                schedulePeriodicRestart()
                scheduleAlarmManagerRestart()
                if (hasActiveTrackingConfig()) startLocationUpdates()
            }
            ACTION_STOP -> stopSelf()
            ACTION_START_TRACKING -> {
                trackingStartedWhileForeground = trackingStartedWhileForeground || isAppInForeground()
                val intentApiUrl = intent?.getStringExtra("apiUrl")
                if (!intentApiUrl.isNullOrEmpty()) {
                    trackingConfig = trackingConfig.copy(apiUrl = intentApiUrl)
                }
                startLocationUpdates()
            }
            ACTION_STOP_TRACKING -> stopLocationUpdates()
            ACTION_UPDATE_CONFIG -> {
                val intentApiUrl = intent?.getStringExtra("apiUrl") ?: trackingConfig.apiUrl
                trackingConfig = trackingConfig.copy(
                    interval = intent?.getLongExtra("interval", DEFAULT_LOCATION_INTERVAL) ?: DEFAULT_LOCATION_INTERVAL,
                    fastestInterval = intent?.getLongExtra("fastestInterval", DEFAULT_FASTEST_INTERVAL) ?: DEFAULT_FASTEST_INTERVAL,
                    priority = intent?.getIntExtra("priority", LocationRequest.PRIORITY_HIGH_ACCURACY) ?: LocationRequest.PRIORITY_HIGH_ACCURACY,
                    apiUrl = intentApiUrl
                )
                if (hasActiveTrackingConfig()) {
                    stopLocationUpdates(clearTrackingConfig = false)
                    startLocationUpdates()
                } else {
                    updateNotification()
                }
            }
            null -> {
                trackingStartedWhileForeground = isAppInForeground()
                if (hasActiveTrackingConfig()) startLocationUpdates()
            }
        }
        return START_STICKY
    }

    private fun schedulePeriodicRestart() {
        val constraints = Constraints.Builder()
            .setRequiredNetworkType(NetworkType.CONNECTED)
            .build()

        val workRequest = PeriodicWorkRequestBuilder<ServiceRestartWorker>(
            15, TimeUnit.MINUTES
        ).setConstraints(constraints).build()

        WorkManager.getInstance(this).enqueueUniquePeriodicWork(
            "ServiceRestartWork",
            ExistingPeriodicWorkPolicy.KEEP,
            workRequest
        )
        Log.d(TAG, "Periodic restart scheduled with WorkManager")
    }

    private fun scheduleAlarmManagerRestart() {
        val alarmManager = getSystemService(ALARM_SERVICE) as AlarmManager
        val intent = Intent(this, ServiceRestartReceiver::class.java)
        val pendingIntent = PendingIntent.getBroadcast(
            this,
            0,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        
        val triggerAtMillis = System.currentTimeMillis() + 15 * 60 * 1000
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S && !alarmManager.canScheduleExactAlarms()) {
            alarmManager.setAndAllowWhileIdle(
                AlarmManager.RTC_WAKEUP,
                triggerAtMillis,
                pendingIntent
            )
            Log.w(TAG, "Exact alarms unavailable; scheduled an inexact restart")
            return
        }

        try {
            alarmManager.setExactAndAllowWhileIdle(
                AlarmManager.RTC_WAKEUP,
                triggerAtMillis,
                pendingIntent
            )
            Log.d(TAG, "Exact AlarmManager restart scheduled")
        } catch (e: SecurityException) {
            Log.w(TAG, "Exact alarm permission unavailable; scheduling an inexact restart", e)
            alarmManager.setAndAllowWhileIdle(
                AlarmManager.RTC_WAKEUP,
                triggerAtMillis,
                pendingIntent
            )
        }
    }

    override fun onDestroy() {
        Log.d(TAG, "Service onDestroy")
        cleanupResources()
        super.onDestroy()
        if (!isAppInForeground()) {
            val restartIntent = Intent(this, BackgroundService::class.java).apply {
                action = ACTION_START
            }
            startService(restartIntent)
        }
    }

    private fun isAppInForeground(): Boolean {
        val activityManager = getSystemService(ACTIVITY_SERVICE) as ActivityManager
        val runningProcesses = activityManager.runningAppProcesses ?: return false
        val packageName = this.packageName
        for (processInfo in runningProcesses) {
            if (processInfo.importance == ActivityManager.RunningAppProcessInfo.IMPORTANCE_FOREGROUND &&
                processInfo.processName == packageName) {
                return true
            }
        }
        return false
    }

    private fun cleanupResources() {
        heartbeatRunnable?.let { handler?.removeCallbacks(it) }
        wakeLock?.let {
            if (it.isHeld) {
                it.release()
            }
        }
        stopLocationUpdates(clearTrackingConfig = false)
        Log.d(TAG, "Resources cleaned up")
    }
}
