package com.lagradost.cloudstream3.syncproviders

import com.lagradost.cloudstream3.syncproviders.providers.AniListApi
import com.lagradost.cloudstream3.syncproviders.providers.SimklApi
import com.lagradost.cloudstream3.utils.UiText

/**
 * CloudStream's AniList and Simkl accounts, which some extensions show as extra rows.
 * Here nobody is ever signed in, and the extensions then leave those rows out.
 */
abstract class AccountManager {
  companion object {
    val aniListApi = AniListApi()
    val simklApi = SimklApi()
  }
}

data class AuthUser(val name: String?, val id: Int, val profilePicture: String? = null)

abstract class SyncAPI {
  data class LibraryList(val name: UiText, val items: List<Any>)

  data class LibraryMetadata(val allLibraryLists: List<LibraryList>)
}

class SyncRepo(val api: SyncAPI) {
  fun authUser(): AuthUser? = null

  suspend fun library(): Result<SyncAPI.LibraryMetadata?> = Result.success(null)
}
