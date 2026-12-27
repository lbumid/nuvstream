package nuvstream.nuvio

import okhttp3.Dns
import okhttp3.HttpUrl
import okhttp3.HttpUrl.Companion.toHttpUrlOrNull
import okhttp3.Interceptor
import okhttp3.OkHttpClient
import okhttp3.Response
import java.io.IOException
import java.net.Inet4Address
import java.net.Inet6Address
import java.net.InetAddress

class SsrfBlockedException(message: String) : IOException(message)

/**
 * Blocks requests to loopback, private, link-local, multicast, unspecified,
 * CGNAT and unique-local addresses — directly, across redirects, and at DNS lookup (SEC-3).
 */
object SsrfGuard {
    /** Request tag: return a redirect response instead of following it. */
    object ManualRedirect

    private const val MAX_REDIRECTS = 5
    private val REDIRECT_CODES = setOf(301, 302, 303, 307, 308)

    fun isBlockedAddress(address: InetAddress): Boolean {
        if (
            address.isAnyLocalAddress ||
            address.isLoopbackAddress ||
            address.isLinkLocalAddress ||
            address.isSiteLocalAddress ||
            address.isMulticastAddress
        ) {
            return true
        }
        return when (address) {
            is Inet4Address -> isBlockedIpv4(address.address)
            is Inet6Address -> isBlockedIpv6(address.address)
            else -> true
        }
    }

    private fun isBlockedIpv4(bytes: ByteArray): Boolean {
        if (bytes.size != 4) return true
        val b0 = bytes[0].toInt() and 0xFF
        val b1 = bytes[1].toInt() and 0xFF
        return when {
            b0 == 0 -> true // 0.0.0.0/8 ("this network")
            b0 == 10 -> true // 10.0.0.0/8 (RFC 1918)
            b0 == 100 && b1 in 64..127 -> true // 100.64.0.0/10 (CGNAT)
            b0 == 127 -> true // 127.0.0.0/8 (loopback)
            b0 == 169 && b1 == 254 -> true // 169.254.0.0/16 (link-local / cloud metadata)
            b0 == 172 && b1 in 16..31 -> true // 172.16.0.0/12 (RFC 1918)
            b0 == 192 && b1 == 0 -> true // 192.0.0.0/24 (IETF protocol assignments)
            b0 == 192 && b1 == 168 -> true // 192.168.0.0/16 (RFC 1918)
            b0 == 198 && b1 in 18..19 -> true // 198.18.0.0/15 (benchmarking)
            b0 >= 224 -> true // multicast & reserved
            else -> false
        }
    }

    private fun isBlockedIpv6(bytes: ByteArray): Boolean {
        if (bytes.size != 16) return true
        val allZeroPrefix = (0..9).all { bytes[it] == 0.toByte() }
        // IPv4-mapped IPv6 (::ffff:a.b.c.d)
        if (allZeroPrefix && bytes[10] == 0xFF.toByte() && bytes[11] == 0xFF.toByte()) {
            return isBlockedIpv4(bytes.copyOfRange(12, 16))
        }
        // IPv4-compatible IPv6 (::a.b.c.d)
        if (allZeroPrefix && bytes[10] == 0.toByte() && bytes[11] == 0.toByte()) {
            return isBlockedIpv4(bytes.copyOfRange(12, 16))
        }
        val b0 = bytes[0].toInt() and 0xFF
        val b1 = bytes[1].toInt() and 0xFF
        // fc00::/7 (unique local address)
        if ((b0 and 0xFE) == 0xFC) return true
        // fe80::/10 (link-local)
        if (b0 == 0xFE && (b1 and 0xC0) == 0x80) return true
        return false
    }

    fun parseAndValidateLiteralOrHost(url: HttpUrl, dns: Dns): List<InetAddress> {
        if (url.scheme != "http" && url.scheme != "https") {
            throw SsrfBlockedException("Blocked non-http(s) scheme: ${url.scheme}")
        }
        val addresses = dns.lookup(url.host)
        if (addresses.isEmpty()) {
            throw SsrfBlockedException("Host resolved to no addresses")
        }
        for (addr in addresses) {
            if (isBlockedAddress(addr)) {
                throw SsrfBlockedException("Blocked private or local address")
            }
        }
        return addresses
    }

    fun safeDns(delegate: Dns = Dns.SYSTEM): Dns = object : Dns {
        override fun lookup(hostname: String): List<InetAddress> {
            val addresses = delegate.lookup(hostname)
            if (addresses.isEmpty()) {
                throw SsrfBlockedException("Host resolved to no addresses")
            }
            for (addr in addresses) {
                if (isBlockedAddress(addr)) {
                    throw SsrfBlockedException("Blocked private or local address")
                }
            }
            return addresses
        }
    }

    fun safeRedirectInterceptor(dns: Dns = Dns.SYSTEM): Interceptor = Interceptor { chain ->
        var request = chain.request()
        parseAndValidateLiteralOrHost(request.url, dns)

        var redirects = 0
        var response: Response = chain.proceed(request)
        if (request.tag(ManualRedirect::class.java) != null) return@Interceptor response
        while (response.code in REDIRECT_CODES) {
            val location = response.header("Location") ?: return@Interceptor response
            redirects++
            if (redirects > MAX_REDIRECTS) {
                response.close()
                throw SsrfBlockedException("Too many redirects")
            }
            val nextUrl = request.url.resolve(location)
                ?: location.toHttpUrlOrNull()
                ?: run {
                    response.close()
                    throw SsrfBlockedException("Invalid redirect URL")
                }
            // Validate redirect target BEFORE following it.
            try {
                parseAndValidateLiteralOrHost(nextUrl, dns)
            } catch (e: SsrfBlockedException) {
                response.close()
                throw e
            }
            val preserveBody = response.code == 307 || response.code == 308
            val nextBuilder = request.newBuilder().url(nextUrl)
            if (!preserveBody && request.method != "GET" && request.method != "HEAD") {
                nextBuilder.method("GET", null)
                nextBuilder.removeHeader("Transfer-Encoding")
                nextBuilder.removeHeader("Content-Length")
                nextBuilder.removeHeader("Content-Type")
            }
            // Drop sensitive headers on cross-origin redirect.
            if (nextUrl.host != request.url.host || nextUrl.port != request.url.port || nextUrl.scheme != request.url.scheme) {
                nextBuilder.removeHeader("Authorization")
                nextBuilder.removeHeader("Cookie")
            }
            response.close()
            request = nextBuilder.build()
            response = chain.proceed(request)
        }
        response
    }

    fun newSafeHttpClient(
        base: OkHttpClient = OkHttpClient(),
        dns: Dns = Dns.SYSTEM,
    ): OkHttpClient = base.newBuilder()
        .followRedirects(false)
        .followSslRedirects(false)
        .dns(safeDns(dns))
        .addInterceptor(safeRedirectInterceptor(dns))
        .build()
}
