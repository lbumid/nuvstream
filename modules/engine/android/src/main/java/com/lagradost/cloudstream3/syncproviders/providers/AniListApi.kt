package com.lagradost.cloudstream3.syncproviders.providers

import com.lagradost.cloudstream3.syncproviders.SyncAPI

/**
 * The shapes of AniList's answers, which extensions read their own requests into.
 * Extensions read `$stable`, which the Compose compiler adds to CloudStream's classes.
 */
class AniListApi : SyncAPI() {
  data class Title(val english: String?, val romaji: String?) {
    companion object {
      @JvmField
      val `$stable`: Int = 0
    }
  }

  data class CoverImage(val medium: String?, val large: String?, val extraLarge: String?) {
    companion object {
      @JvmField
      val `$stable`: Int = 0
    }
  }

  data class MediaTitle(val romaji: String?, val english: String?, val native: String?, val userPreferred: String?)

  data class MediaCoverImage(val extraLarge: String?, val large: String?, val medium: String?, val color: String?)

  data class SeasonNextAiringEpisode(val episode: Int?, val timeUntilAiring: Int?) {
    companion object {
      @JvmField
      val `$stable`: Int = 0
    }
  }

  data class LikePageInfo(
    val total: Int?,
    val currentPage: Int?,
    val lastPage: Int?,
    val perPage: Int?,
    val hasNextPage: Boolean?,
  ) {
    companion object {
      @JvmField
      val `$stable`: Int = 0
    }
  }

  data class RecommendedMedia(val id: Int?, val title: MediaTitle?, val coverImage: MediaCoverImage?)

  data class Recommendation(val mediaRecommendation: RecommendedMedia?)

  data class RecommendationEdge(val node: Recommendation)

  data class RecommendationConnection(
    val edges: List<RecommendationEdge> = emptyList(),
    val nodes: List<Recommendation> = emptyList(),
  ) {
    companion object {
      @JvmField
      val `$stable`: Int = 0
    }
  }
}
