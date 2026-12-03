package expo.modules.audiostream

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.media.AudioAttributes
import android.media.AudioFormat
import android.media.AudioManager
import android.media.AudioRecord
import android.media.AudioTrack
import android.media.MediaRecorder
import android.media.audiofx.AcousticEchoCanceler
import android.media.audiofx.AudioEffect
import android.media.audiofx.AutomaticGainControl
import android.media.audiofx.NoiseSuppressor
import android.util.Base64
import androidx.core.content.ContextCompat
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.util.concurrent.LinkedBlockingQueue
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean

/**
 * Full-duplex voice audio for Gemini Live:
 *  - capture: 16 kHz mono PCM16, source VOICE_COMMUNICATION (+ AEC / NS / AGC when the device has them),
 *             delivered as base64 chunks through the "onAudioChunk" event (~40 ms each)
 *  - playback: 24 kHz mono PCM16 streamed through AudioTrack; flush() drops queued audio instantly (barge-in)
 * Audio mode is switched to MODE_IN_COMMUNICATION while running and restored on stop().
 */
class AudioStreamModule : Module() {
  companion object {
    private const val IN_RATE = 16000
    private const val OUT_RATE = 24000
    private const val CHUNK_BYTES = 1280 // 40 ms of 16 kHz mono PCM16
  }

  private val running = AtomicBoolean(false)
  private val lock = Any()
  private var record: AudioRecord? = null
  private var track: AudioTrack? = null
  private var recordThread: Thread? = null
  private var playThread: Thread? = null
  private val playQueue = LinkedBlockingQueue<ByteArray>()
  private val effects = mutableListOf<AudioEffect>()
  private var savedMode: Int? = null
  private var savedSpeaker: Boolean? = null

  override fun definition() = ModuleDefinition {
    Name("AudioStream")

    Events("onAudioChunk", "onError")

    AsyncFunction("start") { -> startInternal() }
    AsyncFunction("stop") { -> stopInternal() }
    Function("play") { base64: String -> enqueue(base64) }
    Function("flush") { -> flushInternal() }
    Function("isRunning") { -> running.get() }

    OnDestroy { stopInternal() }
  }

  private fun audioManager(): AudioManager? {
    val ctx = appContext.reactContext ?: return null
    return ctx.getSystemService(Context.AUDIO_SERVICE) as? AudioManager
  }

  @Suppress("DEPRECATION")
  private fun enterCommunicationMode() {
    val am = audioManager() ?: return
    savedMode = am.mode
    savedSpeaker = am.isSpeakerphoneOn
    am.mode = AudioManager.MODE_IN_COMMUNICATION
    am.isSpeakerphoneOn = true
  }

  @Suppress("DEPRECATION")
  private fun restoreAudioMode() {
    val am = audioManager() ?: return
    savedSpeaker?.let { am.isSpeakerphoneOn = it }
    savedMode?.let { am.mode = it }
    savedSpeaker = null
    savedMode = null
  }

  private fun startInternal() {
    synchronized(lock) {
      if (running.get()) return

      val ctx = appContext.reactContext
        ?: throw CodedException("ERR_NO_CONTEXT", "React context is not available", null)

      if (ContextCompat.checkSelfPermission(ctx, Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
        throw CodedException("ERR_NO_MIC_PERMISSION", "RECORD_AUDIO permission is not granted", null)
      }

      val minIn = AudioRecord.getMinBufferSize(IN_RATE, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT)
      val minOut = AudioTrack.getMinBufferSize(OUT_RATE, AudioFormat.CHANNEL_OUT_MONO, AudioFormat.ENCODING_PCM_16BIT)
      if (minIn <= 0 || minOut <= 0) {
        throw CodedException("ERR_AUDIO_INIT", "Unsupported audio configuration", null)
      }

      enterCommunicationMode()

      val rec = AudioRecord(
        MediaRecorder.AudioSource.VOICE_COMMUNICATION,
        IN_RATE,
        AudioFormat.CHANNEL_IN_MONO,
        AudioFormat.ENCODING_PCM_16BIT,
        maxOf(minIn * 2, CHUNK_BYTES * 4)
      )
      if (rec.state != AudioRecord.STATE_INITIALIZED) {
        rec.release()
        restoreAudioMode()
        throw CodedException("ERR_AUDIO_INIT", "Microphone could not be initialised (in use by another app?)", null)
      }

      try {
        if (AcousticEchoCanceler.isAvailable()) {
          AcousticEchoCanceler.create(rec.audioSessionId)?.let { it.enabled = true; effects.add(it) }
        }
        if (NoiseSuppressor.isAvailable()) {
          NoiseSuppressor.create(rec.audioSessionId)?.let { it.enabled = true; effects.add(it) }
        }
        if (AutomaticGainControl.isAvailable()) {
          AutomaticGainControl.create(rec.audioSessionId)?.let { it.enabled = true; effects.add(it) }
        }
      } catch (_: Throwable) {
        // Effects are best-effort; capture still works without them.
      }

      val trk = AudioTrack.Builder()
        .setAudioAttributes(
          AudioAttributes.Builder()
            .setUsage(AudioAttributes.USAGE_VOICE_COMMUNICATION)
            .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
            .build()
        )
        .setAudioFormat(
          AudioFormat.Builder()
            .setEncoding(AudioFormat.ENCODING_PCM_16BIT)
            .setSampleRate(OUT_RATE)
            .setChannelMask(AudioFormat.CHANNEL_OUT_MONO)
            .build()
        )
        .setBufferSizeInBytes(maxOf(minOut * 2, OUT_RATE)) // about 0.5 s
        .setTransferMode(AudioTrack.MODE_STREAM)
        .build()

      record = rec
      track = trk
      playQueue.clear()
      running.set(true)

      try {
        rec.startRecording()
        trk.play()
      } catch (t: Throwable) {
        running.set(false)
        releaseAll()
        throw CodedException("ERR_AUDIO_START", t.message ?: "Failed to start audio", t)
      }

      recordThread = Thread({
        val buf = ByteArray(CHUNK_BYTES)
        while (running.get()) {
          val n = rec.read(buf, 0, buf.size)
          if (n > 0) {
            try {
              sendEvent("onAudioChunk", mapOf("data" to Base64.encodeToString(buf, 0, n, Base64.NO_WRAP)))
            } catch (_: Throwable) {
              // JS side gone; loop ends when stop() is called.
            }
          } else if (n < 0) {
            sendEvent("onError", mapOf("code" to n, "message" to "AudioRecord read error"))
            break
          }
        }
      }, "audio-stream-record").also { it.start() }

      playThread = Thread({
        while (running.get()) {
          val chunk = try {
            playQueue.poll(100, TimeUnit.MILLISECONDS)
          } catch (_: InterruptedException) {
            null
          } ?: continue
          try {
            trk.write(chunk, 0, chunk.size)
          } catch (_: Throwable) {
            // Track released during write on stop().
          }
        }
      }, "audio-stream-play").also { it.start() }
    }
  }

  private fun enqueue(base64: String) {
    if (!running.get()) return
    val bytes = try {
      Base64.decode(base64, Base64.DEFAULT)
    } catch (_: IllegalArgumentException) {
      return
    }
    val even = bytes.size - (bytes.size % 2) // PCM16 needs whole samples
    if (even > 0) playQueue.offer(if (even == bytes.size) bytes else bytes.copyOf(even))
  }

  private fun flushInternal() {
    playQueue.clear()
    val trk = track ?: return
    try {
      trk.pause()
      trk.flush()
      trk.play()
    } catch (_: Throwable) {
      // ignore
    }
  }

  private fun releaseAll() {
    effects.forEach { try { it.release() } catch (_: Throwable) {} }
    effects.clear()
    record?.let { try { it.stop() } catch (_: Throwable) {}; try { it.release() } catch (_: Throwable) {} }
    track?.let {
      try { it.pause() } catch (_: Throwable) {}
      try { it.flush() } catch (_: Throwable) {}
      try { it.release() } catch (_: Throwable) {}
    }
    record = null
    track = null
    restoreAudioMode()
  }

  private fun stopInternal() {
    synchronized(lock) {
      if (!running.getAndSet(false) && record == null && track == null) return
      playQueue.clear()
      playThread?.interrupt()
      try { recordThread?.join(300) } catch (_: InterruptedException) {}
      try { playThread?.join(300) } catch (_: InterruptedException) {}
      recordThread = null
      playThread = null
      releaseAll()
    }
  }
}
