package com.lagradost.cloudstream3.network

import okhttp3.Headers
import okhttp3.Interceptor
import okhttp3.Response

/**
 * Present so that extensions which mention it can load. It does not solve Cloudflare challenges:
 * requests pass through unchanged, and sites that require a challenge fail.
 */
class CloudflareKiller : Interceptor {
  val savedCookies: MutableMap<String, Map<String, String>> = mutableMapOf()

  override fun intercept(chain: Interceptor.Chain): Response = chain.proceed(chain.request())

  fun getCookieHeaders(url: String): Headers = Headers.Builder().build()
}
