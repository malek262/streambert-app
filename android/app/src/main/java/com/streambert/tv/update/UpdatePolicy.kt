package com.streambert.tv.update

import java.net.URI

internal data class ApkIdentity(
    val name: String,
    val version: String,
    val code: Long,
    val signers: Set<String>,
)

internal object UpdatePolicy {
    private val release = Regex(
        """https://github\.com/malek262/streambert-app/releases/download/v(\d{1,6}\.\d{1,2}\.\d{1,2})/streambert-\1-android\.apk""",
    )
    private val hosts = setOf("release-assets.githubusercontent.com", "objects.githubusercontent.com")

    fun version(url: String): String? = release.matchEntire(url)?.groupValues?.get(1)

    fun validRedirect(url: String): Boolean = runCatching {
        val uri = URI(url)
        uri.scheme == "https" && uri.rawAuthority in hosts && uri.rawFragment == null
    }.getOrDefault(false)

    // Use the same monotonic code as app/build.gradle.kts.
    fun accepts(installed: ApkIdentity, candidate: ApkIdentity, targetVersion: String): Boolean {
        if (candidate.version != targetVersion || candidate.name != installed.name) return false
        if (installed.name != "com.streambert.tv" || installed.signers.isEmpty()) return false
        val parts = targetVersion.split('.').map { it.toLongOrNull() ?: return false }
        if (parts.size != 3 || parts[0] !in 0..999999 || parts.drop(1).any { it !in 0..99 }) return false
        val targetCode = parts[0] * 10000 + parts[1] * 100 + parts[2]
        return candidate.code == targetCode && candidate.code > installed.code && candidate.signers == installed.signers
    }
}
