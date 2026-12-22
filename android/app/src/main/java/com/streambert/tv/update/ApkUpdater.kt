package com.streambert.tv.update

import android.content.ActivityNotFoundException
import android.content.Intent
import android.content.pm.PackageInfo
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.provider.Settings
import androidx.core.content.FileProvider
import androidx.core.content.pm.PackageInfoCompat
import androidx.lifecycle.Lifecycle
import com.streambert.tv.BuildConfig
import com.streambert.tv.MainActivity
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.runBlocking
import okhttp3.Call
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.ResponseBody
import org.json.JSONObject
import java.io.File
import java.io.IOException
import java.security.MessageDigest
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicReference

internal class ApkUpdater(private val activity: MainActivity, private val progress: (Int) -> Unit) {
    private val active = AtomicReference<Attempt?>()
    private val client by lazy {
        OkHttpClient.Builder().followRedirects(false).followSslRedirects(false)
            .connectTimeout(15, TimeUnit.SECONDS).readTimeout(30, TimeUnit.SECONDS).build()
    }

    private class Attempt {
        val deadline = System.nanoTime() + TimeUnit.MINUTES.toNanos(5)
        @Volatile var cancelled = false
        @Volatile var call: Call? = null
        fun ensureActive() {
            check(!cancelled) { "Update cancelled." }
            check(deadline - System.nanoTime() > 0) { "Update timed out. Try again." }
        }
    }

    fun cancel() {
        active.get()?.let {
            it.cancelled = true
            it.call?.cancel()
        }
    }

    fun prepare(url: String, version: String, digest: String): (() -> JSONObject)? {
        val attempt = Attempt()
        if (!active.compareAndSet(null, attempt)) return null
        return {
            try {
                check(!BuildConfig.DEBUG && UpdatePolicy.version(url) == version) { "Invalid Streambert release." }
                check(digest.matches(Regex("[0-9a-fA-F]{64}"))) { "Missing release checksum." }
                attempt.ensureActive()
                val stage = if (!activity.packageManager.canRequestPackageInstalls()) {
                    try {
                        launch(attempt, Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:${activity.packageName}")))
                    } catch (_: ActivityNotFoundException) {
                        launch(attempt, Intent(Settings.ACTION_SECURITY_SETTINGS))
                    }
                    "permission"
                } else {
                    downloadAndOpen(attempt, url, version, digest)
                    "installer"
                }
                JSONObject().put("ok", true).put("stage", stage)
            } catch (e: Exception) {
                val message = when (e) {
                    is ActivityNotFoundException -> "Android could not open installation settings or the installer."
                    is SecurityException -> "Android blocked installation. Check permission to install apps from Streambert."
                    is IOException -> "APK download failed. Check your connection and free space."
                    is IllegalStateException -> e.message
                    else -> "Could not verify or open the update."
                }
                JSONObject().put("ok", false).put("error", message)
            } finally {
                active.compareAndSet(attempt, null)
            }
        }
    }

    private fun launch(attempt: Attempt, intent: Intent) = runBlocking(Dispatchers.Main) {
        attempt.ensureActive()
        check(activity.lifecycle.currentState.isAtLeast(Lifecycle.State.RESUMED)) { "Return to Streambert and retry." }
        activity.startActivity(intent)
    }

    private fun downloadAndOpen(attempt: Attempt, url: String, version: String, digest: String) {
        val folder = File(activity.cacheDir, "updates")
        check(folder.isDirectory || folder.mkdirs()) { "Cannot prepare update storage." }
        folder.listFiles()?.forEach { it.delete() }
        val apk = File.createTempFile("streambert-", ".apk", folder)
        try {
            download(attempt, url, apk, digest)
            attempt.ensureActive()
            verifyArchive(apk, version)
            val uri = FileProvider.getUriForFile(activity, "${activity.packageName}.fileprovider", apk)
            launch(attempt, installerIntent(uri))
            // The installer reads asynchronously. Keep its private file until the next attempt.
        } catch (error: Exception) {
            apk.delete()
            throw error
        }
    }

    @Suppress("DEPRECATION")
    private fun installerIntent(uri: Uri): Intent {
        val intent = Intent(Intent.ACTION_VIEW).setDataAndType(uri, "application/vnd.android.package-archive")
            .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        val flags = PackageManager.MATCH_DEFAULT_ONLY or PackageManager.MATCH_SYSTEM_ONLY
        val installer = activity.packageManager.queryIntentActivities(intent, flags)
            .firstOrNull { it.activityInfo.exported }?.activityInfo ?: throw ActivityNotFoundException()
        return intent.setClassName(installer.packageName, installer.name)
    }

    private fun download(attempt: Attempt, url: String, apk: File, digest: String) {
        var target = url
        repeat(4) {
            val call = client.newCall(Request.Builder().url(target).build())
            call.timeout().deadlineNanoTime(attempt.deadline)
            attempt.call = call
            attempt.ensureActive()
            call.execute().use { response ->
                if (response.isRedirect) {
                    val next = response.header("Location").orEmpty()
                    check(UpdatePolicy.validRedirect(next)) { "Untrusted APK redirect." }
                    target = next
                } else {
                    check(response.code == 200) { "APK download failed (HTTP ${response.code})." }
                    val body = checkNotNull(response.body) { "Empty APK response." }
                    copyVerified(attempt, body, apk, digest)
                    return
                }
            }
        }
        error("Too many APK redirects.")
    }

    private fun copyVerified(attempt: Attempt, body: ResponseBody, apk: File, digest: String) {
        val size = body.contentLength()
        check(size in 1L..MAX_BYTES) { "Invalid APK size." }
        check(apk.parentFile!!.usableSpace >= size) { "Not enough space for the update." }
        val hash = MessageDigest.getInstance("SHA-256")
        val buffer = ByteArray(64 * 1024)
        var written = 0L
        var percent = -1
        val input = body.byteStream()
        apk.outputStream().use { output ->
            while (true) {
                attempt.ensureActive()
                val count = input.read(buffer)
                if (count < 0) break
                written += count
                check(written <= size) { "Invalid APK length." }
                output.write(buffer, 0, count)
                hash.update(buffer, 0, count)
                val value = (written * 100 / size).toInt()
                if (value != percent) {
                    percent = value
                    progress(value)
                }
            }
        }
        val actual = hash.digest().joinToString("") { "%02x".format(it) }
        check(written == size && actual.equals(digest, ignoreCase = true)) { "APK checksum mismatch." }
    }

    @Suppress("DEPRECATION")
    private fun verifyArchive(apk: File, version: String) {
        val pm = activity.packageManager
        val flags = if (Build.VERSION.SDK_INT >= 28) PackageManager.GET_SIGNING_CERTIFICATES else PackageManager.GET_SIGNATURES
        val installed = pm.getPackageInfo(activity.packageName, flags)
        val candidate = checkNotNull(pm.getPackageArchiveInfo(apk.path, flags)) { "Android could not read the APK." }
        check(UpdatePolicy.accepts(identity(installed), identity(candidate), version)) {
            "The APK must be a newer Streambert version signed by the installed app's publisher."
        }
    }

    @Suppress("DEPRECATION")
    private fun identity(info: PackageInfo): ApkIdentity {
        val signatures = if (Build.VERSION.SDK_INT >= 28) info.signingInfo?.apkContentsSigners else info.signatures
        return ApkIdentity(info.packageName, info.versionName.orEmpty(), PackageInfoCompat.getLongVersionCode(info),
            signatures.orEmpty().map { it.toCharsString() }.toSet())
    }

    private companion object { const val MAX_BYTES = 200L * 1024 * 1024 }
}
