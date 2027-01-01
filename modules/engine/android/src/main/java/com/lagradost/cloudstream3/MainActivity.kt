package com.lagradost.cloudstream3

import com.lagradost.cloudstream3.utils.Event

/** Only the events extensions send to CloudStream's screen. Nothing here listens to them. */
class MainActivity {
  companion object {
    val afterPluginsLoadedEvent = Event<Boolean>()
    val reloadHomeEvent = Event<Boolean>()
  }
}
