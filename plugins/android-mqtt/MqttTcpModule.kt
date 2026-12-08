package com.smartpower.stripmobile.mqtt

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import android.net.wifi.WifiManager
import android.net.wifi.WifiNetworkSuggestion
import android.os.Build
import android.provider.Settings
import com.facebook.react.bridge.Arguments
import com.facebook.react.bridge.Promise
import com.facebook.react.bridge.ReactApplicationContext
import com.facebook.react.bridge.ReactContextBaseJavaModule
import com.facebook.react.bridge.ReactMethod
import com.facebook.react.bridge.ReadableArray
import com.facebook.react.bridge.ReadableMap
import com.facebook.react.bridge.WritableMap
import com.facebook.react.modules.core.DeviceEventManagerModule
import org.eclipse.paho.client.mqttv3.IMqttDeliveryToken
import org.eclipse.paho.client.mqttv3.MqttAsyncClient
import org.eclipse.paho.client.mqttv3.MqttCallbackExtended
import org.eclipse.paho.client.mqttv3.MqttConnectOptions
import org.eclipse.paho.client.mqttv3.MqttException
import org.eclipse.paho.client.mqttv3.MqttMessage
import org.eclipse.paho.client.mqttv3.persist.MemoryPersistence
import java.nio.charset.StandardCharsets
import java.util.UUID
import java.util.concurrent.Executors

/**
 * Direct Native Android MQTT v3.1.1 over TCP/SSL transport (`tcp://smartnest.cz:1883`)
 * powered by Eclipse Paho (`org.eclipse.paho.client.mqttv3`).
 *
 * Eliminates any laptop/WebSocket bridge dependency on Android while maintaining
 * 100% Smartnest topic, QoS, keep-alive, and `CONNACK` return-code parity.
 */
class MqttTcpModule(private val reactContext: ReactApplicationContext) :
  ReactContextBaseJavaModule(reactContext) {

  private val executor = Executors.newSingleThreadExecutor()
  private val stateLock = Any()

  @Volatile
  private var mqttClient: MqttAsyncClient? = null

  @Volatile
  private var activeBrokerUri: String? = null

  @Volatile
  private var activeClientId: String? = null

  @Volatile
  private var intentionalDisconnect: Boolean = false

  override fun getName(): String = NAME

  private fun emitEvent(payload: WritableMap) {
    if (!reactContext.hasActiveReactInstance()) return
    try {
      reactContext
        .getJSModule(DeviceEventManagerModule.RCTDeviceEventEmitter::class.java)
        .emit(EVENT_NAME, payload)
    } catch (_: Throwable) {
      // Ignore if React instance is tearing down
    }
  }

  private fun isValidAppMqttClientId(candidate: String): Boolean {
    val clean = candidate.trim()
    if (clean.isEmpty()) return false
    if (!Regex("^[A-Za-z0-9_-]+$").matches(clean)) return false
    if (clean.startsWith("EN-ESP32-", ignoreCase = true) ||
        clean.startsWith("sp-strip-", ignoreCase = true)) {
      return false
    }
    // Permit any valid 24-hex registered Smartnest Device ID (required by smartnest.cz:1883)
    if (Regex("^[0-9a-fA-F]{24}$").matches(clean)) {
      return true
    }
    return clean.length <= 23
  }

  private fun generateFallbackClientId(): String {
    val suffix = UUID.randomUUID().toString().replace("-", "").lowercase().take(10)
    return "electronova-$suffix"
  }

  private fun normalizeBrokerUri(rawUrl: String): String {
    val trimmed = rawUrl.trim()
    return when {
      trimmed.startsWith("tcp://", ignoreCase = true) ->
        "tcp://" + trimmed.substring(6).trimEnd('/')
      trimmed.startsWith("mqtt://", ignoreCase = true) ->
        "tcp://" + trimmed.substring(7).trimEnd('/')
      trimmed.startsWith("ssl://", ignoreCase = true) ->
        "ssl://" + trimmed.substring(6).trimEnd('/')
      trimmed.startsWith("mqtts://", ignoreCase = true) ->
        "ssl://" + trimmed.substring(8).trimEnd('/')
      trimmed.startsWith("tls://", ignoreCase = true) ->
        "ssl://" + trimmed.substring(6).trimEnd('/')
      else -> "tcp://" + trimmed.trimEnd('/')
    }
  }

  private fun closeClientInternal(client: MqttAsyncClient?, sendDisconnect: Boolean) {
    if (client == null) return
    try {
      client.setCallback(null)
    } catch (_: Throwable) {
    }
    try {
      if (sendDisconnect && client.isConnected) {
        client.disconnectForcibly(500, 500, true)
      } else {
        client.disconnectForcibly(100, 100, false)
      }
    } catch (_: Throwable) {
    }
    try {
      client.close(true)
    } catch (_: Throwable) {
    }
  }

  @ReactMethod
  fun connect(options: ReadableMap, promise: Promise) {
    executor.execute {
      val rawUrl = if (options.hasKey("brokerUrl") && !options.isNull("brokerUrl")) {
        options.getString("brokerUrl") ?: ""
      } else {
        ""
      }
      if (rawUrl.isBlank()) {
        val res = Arguments.createMap().apply {
          putBoolean("ok", false)
          putInt("returnCode", -1)
          putString("errorMessage", "Missing MQTT TCP broker URL")
        }
        promise.resolve(res)
        return@execute
      }

      val brokerUri = normalizeBrokerUri(rawUrl)
      val requestedClientId = if (options.hasKey("clientId") && !options.isNull("clientId")) {
        options.getString("clientId")?.trim() ?: ""
      } else {
        ""
      }
      val clientId = if (isValidAppMqttClientId(requestedClientId)) {
        requestedClientId
      } else {
        generateFallbackClientId()
      }

      val username = if (options.hasKey("username") && !options.isNull("username")) {
        options.getString("username")?.trim()
      } else {
        null
      }
      val password = if (options.hasKey("password") && !options.isNull("password")) {
        options.getString("password")?.trim()
      } else {
        null
      }
      val keepAliveSec = if (options.hasKey("keepAliveSec") && !options.isNull("keepAliveSec")) {
        options.getInt("keepAliveSec").coerceIn(15, 300)
      } else {
        60
      }
      val connectTimeoutMs = if (options.hasKey("connectTimeoutMs") && !options.isNull("connectTimeoutMs")) {
        options.getInt("connectTimeoutMs").coerceIn(2000, 30000)
      } else {
        15000
      }
      val cleanSession = if (options.hasKey("cleanSession") && !options.isNull("cleanSession")) {
        options.getBoolean("cleanSession")
      } else {
        true
      }

      synchronized(stateLock) {
        intentionalDisconnect = true
        val prev = mqttClient
        mqttClient = null
        closeClientInternal(prev, sendDisconnect = false)
        intentionalDisconnect = false
      }

      var client: MqttAsyncClient? = null
      try {
        val created = MqttAsyncClient(brokerUri, clientId, MemoryPersistence())
        client = created

        created.setCallback(object : MqttCallbackExtended {
          override fun connectComplete(reconnect: Boolean, serverURI: String?) {
            val evt = Arguments.createMap().apply {
              putString("type", "connected")
              putBoolean("reconnect", reconnect)
              putString("brokerUrl", serverURI ?: brokerUri)
              putString("clientId", clientId)
            }
            emitEvent(evt)
          }

          override fun connectionLost(cause: Throwable?) {
            val wasIntentional = synchronized(stateLock) {
              if (mqttClient === created) {
                mqttClient = null
              }
              intentionalDisconnect
            }
            if (wasIntentional) return

            val mqttErr = cause as? MqttException
            val evt = Arguments.createMap().apply {
              putString("type", "disconnected")
              putInt("reasonCode", mqttErr?.reasonCode ?: 0)
              putString("errorMessage", cause?.message ?: "MQTT TCP connection lost")
            }
            emitEvent(evt)
          }

          override fun messageArrived(topic: String?, message: MqttMessage?) {
            if (topic == null || message == null) return
            val payloadText = String(message.payload ?: ByteArray(0), StandardCharsets.UTF_8)
            val evt = Arguments.createMap().apply {
              putString("type", "message")
              putString("topic", topic)
              putString("payload", payloadText)
              putInt("qos", message.qos)
              putBoolean("retained", message.isRetained)
            }
            emitEvent(evt)
          }

          override fun deliveryComplete(token: IMqttDeliveryToken?) {
            // Delivery resolved directly on IMqttToken waitForCompletion in publish()
          }
        })

        val connOpts = MqttConnectOptions().apply {
          isCleanSession = cleanSession
          isAutomaticReconnect = false // JS DeviceConnectionService manages backoff & rc=5 circuit-breaker
          keepAliveInterval = keepAliveSec
          connectionTimeout = (connectTimeoutMs / 1000).coerceAtLeast(3)
          mqttVersion = MqttConnectOptions.MQTT_VERSION_3_1_1
          maxInflight = 32
          if (!username.isNullOrEmpty()) {
            userName = username
            if (!password.isNullOrEmpty()) {
              this.password = password.toCharArray()
            }
          }
        }

        val token = created.connect(connOpts)
        token.waitForCompletion(connectTimeoutMs.toLong() + 1500L)

        synchronized(stateLock) {
          mqttClient = created
          activeBrokerUri = brokerUri
          activeClientId = clientId
        }

        val res = Arguments.createMap().apply {
          putBoolean("ok", true)
          putInt("returnCode", 0)
          putString("brokerUrl", brokerUri)
          putString("clientId", clientId)
        }
        promise.resolve(res)
      } catch (mqttEx: MqttException) {
        closeClientInternal(client, sendDisconnect = false)
        val rc = mqttEx.reasonCode
        val rcDesc = when (rc) {
          4 -> "code=4 Bad User/Pass"
          5 -> "code=5 Not Authorized"
          else -> "code=$rc"
        }
        val res = Arguments.createMap().apply {
          putBoolean("ok", false)
          putInt("returnCode", rc)
          putString("brokerUrl", brokerUri)
          putString("clientId", clientId)
          putString(
            "errorMessage",
            "${mqttEx.message ?: "MQTT connect failed"} ($rcDesc, clientId=$clientId, username=${username ?: "(none)"}, host=$brokerUri, transport=native-tcp)"
          )
        }
        promise.resolve(res)
      } catch (err: Throwable) {
        closeClientInternal(client, sendDisconnect = false)
        val res = Arguments.createMap().apply {
          putBoolean("ok", false)
          putInt("returnCode", -1)
          putString("errorMessage", err.message ?: "TCP socket connection failed")
        }
        promise.resolve(res)
      }
    }
  }

  @ReactMethod
  fun subscribe(topics: ReadableArray, qos: Int, promise: Promise) {
    executor.execute {
      val client = mqttClient
      if (client == null || !client.isConnected) {
        promise.reject("MQTT_NOT_CONNECTED", "MQTT TCP client is not connected")
        return@execute
      }

      val topicList = mutableListOf<String>()
      for (i in 0 until topics.size()) {
        if (!topics.isNull(i)) {
          val t = topics.getString(i)?.trim()
          if (!t.isNullOrEmpty()) {
            topicList.add(t)
          }
        }
      }

      if (topicList.isEmpty()) {
        promise.resolve(true)
        return@execute
      }

      val safeQos = qos.coerceIn(0, 2)
      val topicArray = topicList.toTypedArray()
      val qosArray = IntArray(topicArray.size) { safeQos }

      try {
        val token = client.subscribe(topicArray, qosArray)
        token.waitForCompletion(8000L)
        promise.resolve(true)
      } catch (err: Throwable) {
        promise.reject(
          "MQTT_SUBSCRIBE_FAILED",
          err.message ?: "Failed to subscribe to Smartnest MQTT topics",
          err
        )
      }
    }
  }

  @ReactMethod
  fun publish(topic: String, payload: String, qos: Int, retained: Boolean, promise: Promise) {
    executor.execute {
      val client = mqttClient
      if (client == null || !client.isConnected) {
        promise.reject("MQTT_NOT_CONNECTED", "MQTT TCP client is not connected")
        return@execute
      }

      val cleanTopic = topic.trim()
      if (cleanTopic.isEmpty()) {
        promise.reject("MQTT_INVALID_TOPIC", "Cannot publish to empty MQTT topic")
        return@execute
      }

      try {
        val msg = MqttMessage(payload.toByteArray(StandardCharsets.UTF_8)).apply {
          this.qos = qos.coerceIn(0, 2)
          isRetained = retained
        }
        val token = client.publish(cleanTopic, msg)
        token.waitForCompletion(8000L)
        promise.resolve(true)
      } catch (err: Throwable) {
        promise.reject(
          "MQTT_PUBLISH_FAILED",
          err.message ?: "Failed to publish MQTT TCP message",
          err
        )
      }
    }
  }

  @ReactMethod
  fun ping(promise: Promise) {
    executor.execute {
      val client = mqttClient
      promise.resolve(client != null && client.isConnected)
    }
  }

  @ReactMethod
  fun isConnected(promise: Promise) {
    val client = mqttClient
    promise.resolve(client != null && client.isConnected)
  }

  @ReactMethod
  fun disconnect(promise: Promise) {
    executor.execute {
      val client = synchronized(stateLock) {
        intentionalDisconnect = true
        val c = mqttClient
        mqttClient = null
        activeBrokerUri = null
        activeClientId = null
        c
      }
      closeClientInternal(client, sendDisconnect = true)
      promise.resolve(true)
    }
  }

  @ReactMethod
  fun bindToSoftApWifi(promise: Promise) {
    executor.execute {
      try {
        val cm = reactContext.getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager
        if (cm == null) {
          promise.resolve(false)
          return@execute
        }

        val wm = reactContext.applicationContext.getSystemService(Context.WIFI_SERVICE) as? WifiManager
        @Suppress("DEPRECATION")
        val legacyWifiSsid = wm?.connectionInfo?.ssid?.replace("\"", "")?.trim() ?: ""

        var softApSsidMatch: Network? = null
        var wifiWithoutInternet: Network? = null
        var wifiUnvalidated: Network? = null
        var anyWifiNetwork: Network? = null

        @Suppress("DEPRECATION")
        val networks: Array<Network> = cm.allNetworks ?: emptyArray()
        for (net in networks) {
          val caps = cm.getNetworkCapabilities(net) ?: continue
          if (!caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI)) {
            continue
          }
          if (anyWifiNetwork == null) {
            anyWifiNetwork = net
          }

          var netSsid = ""
          if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            val wifiInfo = caps.transportInfo as? android.net.wifi.WifiInfo
            val raw = wifiInfo?.ssid?.replace("\"", "")?.trim() ?: ""
            if (raw.isNotEmpty() && raw != "<unknown ssid>") {
              netSsid = raw
            }
          }
          if (netSsid.isEmpty() && legacyWifiSsid.isNotEmpty() && legacyWifiSsid != "<unknown ssid>") {
            netSsid = legacyWifiSsid
          }

          if (netSsid.startsWith("ElectroNova-", ignoreCase = true)) {
            softApSsidMatch = net
            break
          }
          if (!caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET) && wifiWithoutInternet == null) {
            wifiWithoutInternet = net
          }
          if (
            Build.VERSION.SDK_INT >= Build.VERSION_CODES.M &&
              !caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED) &&
              wifiUnvalidated == null
          ) {
            wifiUnvalidated = net
          }
        }

        val targetNetwork = softApSsidMatch ?: wifiWithoutInternet ?: wifiUnvalidated ?: anyWifiNetwork
        if (targetNetwork == null) {
          promise.resolve(false)
          return@execute
        }

        val bound = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
          cm.bindProcessToNetwork(targetNetwork)
        } else {
          @Suppress("DEPRECATION")
          ConnectivityManager.setProcessDefaultNetwork(targetNetwork)
        }
        promise.resolve(bound)
      } catch (_: Throwable) {
        promise.resolve(false)
      }
    }
  }

  @ReactMethod
  fun unbindNetwork(promise: Promise) {
    executor.execute {
      try {
        val cm = reactContext.getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager
        val unbound = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
          cm?.bindProcessToNetwork(null) ?: true
        } else {
          @Suppress("DEPRECATION")
          ConnectivityManager.setProcessDefaultNetwork(null)
        }
        promise.resolve(unbound)
      } catch (_: Throwable) {
        promise.resolve(false)
      }
    }
  }

  @ReactMethod
  fun unbindProcessFromSoftAp(promise: Promise) {
    executor.execute {
      try {
        val cm = reactContext.getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
          cm?.bindProcessToNetwork(null)
        }
        val wm = reactContext.applicationContext.getSystemService(Context.WIFI_SERVICE) as? WifiManager
        val currentSsid = wm?.connectionInfo?.ssid?.replace("\"", "") ?: ""
        if (currentSsid.startsWith("ElectroNova-", ignoreCase = true)) {
          @Suppress("DEPRECATION")
          wm?.disconnect()
          @Suppress("DEPRECATION")
          wm?.reconnect()
        }
        promise.resolve(true)
      } catch (_: Throwable) {
        promise.resolve(false)
      }
    }
  }

  @ReactMethod
  fun reconnectToHomeWifi(ssid: String, password: String?, promise: Promise) {
    executor.execute {
      try {
        val cleanSsid = ssid.trim()
        if (cleanSsid.isEmpty()) {
          promise.resolve(false)
          return@execute
        }

        val cm = reactContext.getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
          cm?.bindProcessToNetwork(null)
        }

        val wm = reactContext.applicationContext.getSystemService(Context.WIFI_SERVICE) as? WifiManager
        if (wm == null) {
          promise.resolve(false)
          return@execute
        }

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
          val suggestionBuilder = WifiNetworkSuggestion.Builder()
            .setSsid(cleanSsid)
            .setIsAppInteractionRequired(false)
          if (!password.isNullOrEmpty()) {
            suggestionBuilder.setWpa2Passphrase(password)
          }
          val suggestions = listOf(suggestionBuilder.build())
          wm.removeNetworkSuggestions(suggestions)
          wm.addNetworkSuggestions(suggestions)
        }

        val currentSsid = wm.connectionInfo?.ssid?.replace("\"", "") ?: ""
        if (currentSsid.startsWith("ElectroNova-", ignoreCase = true)) {
          @Suppress("DEPRECATION")
          wm.disconnect()
        }
        @Suppress("DEPRECATION")
        wm.reconnect()
        promise.resolve(true)
      } catch (_: Throwable) {
        promise.resolve(false)
      }
    }
  }

  @ReactMethod
  fun openAndroidInternetPanel(ssid: String?, promise: Promise) {
    try {
      val cleanSsid = ssid?.trim() ?: ""
      if (cleanSsid.isNotEmpty()) {
        val clipboard = reactContext.getSystemService(Context.CLIPBOARD_SERVICE) as? ClipboardManager
        clipboard?.setPrimaryClip(ClipData.newPlainText("Wi-Fi SSID", cleanSsid))
      }

      val panelIntent = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
        Intent(Settings.Panel.ACTION_INTERNET_CONNECTIVITY)
      } else {
        Intent(Settings.ACTION_WIFI_SETTINGS)
      }
      panelIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
      reactContext.startActivity(panelIntent)
      promise.resolve(true)
    } catch (_: Throwable) {
      try {
        val fallbackIntent = Intent(Settings.ACTION_WIFI_SETTINGS).apply {
          addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        reactContext.startActivity(fallbackIntent)
        promise.resolve(true)
      } catch (_: Throwable) {
        promise.resolve(false)
      }
    }
  }

  @ReactMethod
  fun getNetworkConnectivityState(promise: Promise) {
    executor.execute {
      try {
        val cm = reactContext.getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager
        val wm = reactContext.applicationContext.getSystemService(Context.WIFI_SERVICE) as? WifiManager
        val rawSsid = wm?.connectionInfo?.ssid?.replace("\"", "")
        val ssid = if (rawSsid == "<unknown ssid>") null else rawSsid

        if (cm == null) {
          val res = Arguments.createMap().apply {
            putBoolean("isConnected", true)
            putBoolean("isInternetReachable", true)
            putBoolean("isWifi", false)
            putString("ssid", ssid)
          }
          promise.resolve(res)
          return@execute
        }

        val activeNet: Network? = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
          cm.activeNetwork
        } else {
          null
        }
        val caps = if (activeNet != null) cm.getNetworkCapabilities(activeNet) else null
        val hasInternet = caps?.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET) == true
        val isValidated = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
          caps?.hasCapability(NetworkCapabilities.NET_CAPABILITY_VALIDATED) == true
        } else {
          hasInternet
        }
        val isWifi = caps?.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) == true
        val onSoftAp = ssid != null && ssid.startsWith("ElectroNova-", ignoreCase = true)

        val res = Arguments.createMap().apply {
          putBoolean("isConnected", hasInternet && !onSoftAp)
          putBoolean("isInternetReachable", (isValidated || hasInternet) && !onSoftAp)
          putBoolean("isWifi", isWifi)
          putString("ssid", ssid)
        }
        promise.resolve(res)
      } catch (_: Throwable) {
        val res = Arguments.createMap().apply {
          putBoolean("isConnected", true)
          putBoolean("isInternetReachable", true)
          putBoolean("isWifi", false)
        }
        promise.resolve(res)
      }
    }
  }

  @ReactMethod
  fun addListener(eventName: String) {
    // Required by React Native NativeEventEmitter contract
  }

  @ReactMethod
  fun removeListeners(count: Int) {
    // Required by React Native NativeEventEmitter contract
  }

  override fun invalidate() {
    val client = synchronized(stateLock) {
      intentionalDisconnect = true
      val c = mqttClient
      mqttClient = null
      c
    }
    closeClientInternal(client, sendDisconnect = false)
    executor.shutdownNow()
    super.invalidate()
  }

  companion object {
    const val NAME = "ElectroNovaMqttTcp"
    const val EVENT_NAME = "ElectroNovaMqttEvent"
  }
}
