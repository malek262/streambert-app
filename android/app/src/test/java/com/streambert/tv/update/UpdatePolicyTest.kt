package com.streambert.tv.update

import org.junit.Assert.*
import org.junit.Test

class UpdatePolicyTest {
    private val url = "https://github.com/malek262/streambert-app/releases/download/v2.7.5/streambert-2.7.5-android.apk"

    @Test fun onlyCanonicalReleases() {
        assertEquals("2.7.5", UpdatePolicy.version(url))
        for (bad in listOf(url.replace("https:", "http:"), url.replace("github.com", "github.com.evil.test"),
            url.replace("streambert-app", "streambert"), url.replace("v2.7.5", "v2.7.6"), "$url?x=1")) {
            assertNull(UpdatePolicy.version(bad))
        }
        assertTrue(UpdatePolicy.validRedirect("https://release-assets.githubusercontent.com/path?sig=test"))
        assertFalse(UpdatePolicy.validRedirect("https://github.com@evil.test/file"))
        assertFalse(UpdatePolicy.validRedirect("http://objects.githubusercontent.com/file"))
        assertFalse(UpdatePolicy.validRedirect("https://release-assets.githubusercontent.com:8080/file"))
    }

    @Test fun onlySameSignedNewerBuild() {
        val installed = ApkIdentity("com.streambert.tv", "2.7.4", 20704, setOf("issuer"))
        val upgrade = installed.copy(version = "2.7.5", code = 20705)
        assertTrue(UpdatePolicy.accepts(installed, upgrade, "2.7.5"))
        for (bad in listOf(upgrade.copy(code = 20704), upgrade.copy(code = 20703),
            upgrade.copy(signers = emptySet()), upgrade.copy(signers = setOf("other")),
            upgrade.copy(name = "other.app"), upgrade.copy(version = "2.7.6"))) {
            assertFalse(UpdatePolicy.accepts(installed, bad, "2.7.5"))
        }
    }
}
