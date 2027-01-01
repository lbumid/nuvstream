import { useEventListener } from "expo";
import { useVideoPlayer, VideoView } from "expo-video";
import { useCallback, useEffect, useRef, useState } from "react";
import { StyleSheet, Text, View } from "react-native";
import {
  FastForward,
  Maximize2,
  Pause,
  Play,
  Rewind,
  Volume2,
  VolumeX,
} from "lucide-react-native";

import type { TrailerStream } from "./types";

import { Pressable } from "@/shared/ui/pressable";

interface TrailerPlayerProps {
  stream: TrailerStream;
  muted?: boolean;
  loop?: boolean;
  autoPlay?: boolean;
  /** "compact" renders a small custom control bar; "none" renders no controls. */
  controls?: "none" | "compact";
  /** Skips this many seconds at load so title/name cards don't show. */
  skipStartSeconds?: number;
  contentFit?: "contain" | "cover" | "fill";
  /** Called at most once per stream URL when native playback errors (e.g. expired URL). */
  onPlayerError?: () => void;
}

const CONTROLS_HIDE_MS = 3000;

function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
  const total = Math.floor(seconds);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

export function TrailerPlayer({
  stream,
  muted = false,
  loop = false,
  autoPlay = true,
  controls = "none",
  skipStartSeconds = 3,
  contentFit = "contain",
  onPlayerError,
}: TrailerPlayerProps) {
  const player = useVideoPlayer(null, (p) => {
    p.loop = loop;
    p.muted = muted;
    p.volume = 1;
    p.timeUpdateEventInterval = 0.25;
  });
  const erroredUrlRef = useRef<string | null>(null);
  const skippedUrlRef = useRef<string | null>(null);
  const hideTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const singleTapTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const feedbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastTapAtRef = useRef(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isMuted, setIsMuted] = useState(muted);
  const [volume, setVolume] = useState(1);
  const [volumeTrackWidth, setVolumeTrackWidth] = useState(0);
  const [position, setPosition] = useState(0);
  const [duration, setDuration] = useState(0);
  const [controlsVisible, setControlsVisible] = useState(true);
  const [trackWidth, setTrackWidth] = useState(0);
  const [playerWidth, setPlayerWidth] = useState(0);
  const [seekFeedback, setSeekFeedback] = useState<"back" | "forward" | null>(
    null,
  );

  const [prevMuted, setPrevMuted] = useState(muted);
  if (prevMuted !== muted) {
    setPrevMuted(muted);
    setIsMuted(muted);
  }

  // expo-video's player is a mutable native handle; property assignment is its API.
  /* eslint-disable react-hooks/immutability */
  useEffect(() => {
    player.muted = isMuted;
    player.volume = volume;
    player.loop = loop;
  }, [player, isMuted, volume, loop]);
  /* eslint-enable react-hooks/immutability */

  useEffect(() => {
    let cancelled = false;
    player
      // A data URI has no file extension to tell the player it is DASH.
      .replaceAsync(stream.mime === "dash" ? { uri: stream.url, contentType: "dash" } : stream.url)
      .then(() => {
        if (!cancelled && autoPlay) player.play();
      })
      .catch(() => {
        if (!cancelled && erroredUrlRef.current !== stream.url) {
          erroredUrlRef.current = stream.url;
          onPlayerError?.();
        }
      });
    return () => {
      cancelled = true;
      try {
        player.pause();
      } catch {
        // Native player may already be released during unmount.
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [player, stream.url]);

  const clearHideTimer = useCallback(() => {
    if (hideTimerRef.current) {
      clearTimeout(hideTimerRef.current);
      hideTimerRef.current = null;
    }
  }, []);

  const pokeControls = useCallback(() => {
    setControlsVisible(true);
    clearHideTimer();
    hideTimerRef.current = setTimeout(() => {
      setControlsVisible(false);
    }, CONTROLS_HIDE_MS);
  }, [clearHideTimer]);

  useEffect(() => {
    return () => {
      clearHideTimer();
      if (singleTapTimerRef.current) clearTimeout(singleTapTimerRef.current);
      if (feedbackTimerRef.current) clearTimeout(feedbackTimerRef.current);
    };
  }, [clearHideTimer]);

  // expo-video's player is a mutable native handle; seeking is its API.
  /* eslint-disable react-hooks/immutability */
  useEventListener(player, "statusChange", ({ status }) => {
    if (status === "error" && erroredUrlRef.current !== stream.url) {
      erroredUrlRef.current = stream.url;
      onPlayerError?.();
    }
    if (status === "readyToPlay") {
      const d = player.duration;
      if (Number.isFinite(d)) setDuration(d);
      if (skippedUrlRef.current !== stream.url) {
        skippedUrlRef.current = stream.url;
        if (Number.isFinite(d) && d > skipStartSeconds + 5) {
          player.currentTime = skipStartSeconds;
          setPosition(skipStartSeconds);
        } else {
          setPosition(0);
        }
      }
    }
  });
  /* eslint-enable react-hooks/immutability */

  useEventListener(player, "playingChange", ({ isPlaying: playing }) => {
    setIsPlaying(playing);
    if (playing) {
      pokeControls();
    } else {
      clearHideTimer();
      setControlsVisible(true);
    }
  });

  useEventListener(player, "timeUpdate", ({ currentTime }) => {
    setPosition(currentTime);
    const d = player.duration;
    if (Number.isFinite(d)) setDuration((prev) => (prev === d ? prev : d));
  });

  const togglePlay = () => {
    if (player.playing) player.pause();
    else player.play();
    pokeControls();
  };

  const toggleMute = () => {
    if (isMuted || volume === 0) {
      if (volume === 0) setVolume(1);
      setIsMuted(false);
    } else {
      setIsMuted(true);
    }
    pokeControls();
  };

  const onVolumeSeek = (locationX: number) => {
    if (volumeTrackWidth <= 0) return;
    const next = Math.min(Math.max(locationX / volumeTrackWidth, 0), 1);
    setVolume(next);
    setIsMuted(next === 0);
    pokeControls();
  };

  const quickSeek = (deltaSeconds: number) => {
    const max = duration > 0 ? duration : Number.MAX_SAFE_INTEGER;
    const target = Math.min(Math.max(position + deltaSeconds, 0), max);
    // eslint-disable-next-line react-hooks/immutability
    player.currentTime = target;
    setPosition(target);
    pokeControls();
  };

  const onSeek = (locationX: number) => {
    if (duration <= 0 || trackWidth <= 0) return;
    const ratio = Math.min(Math.max(locationX / trackWidth, 0), 1);
    const target = ratio * duration;
    // eslint-disable-next-line react-hooks/immutability
    player.currentTime = target;
    setPosition(target);
    pokeControls();
  };

  const showSeekFeedback = (direction: "back" | "forward") => {
    setSeekFeedback(direction);
    if (feedbackTimerRef.current) clearTimeout(feedbackTimerRef.current);
    feedbackTimerRef.current = setTimeout(() => {
      feedbackTimerRef.current = null;
      setSeekFeedback(null);
    }, 600);
  };

  // Double-tap left/right half of the video to quick-seek; a lone tap
  // (resolved after a short window) toggles the control overlay.
  const handleFillTap = (locationX: number) => {
    const now = Date.now();
    if (now - lastTapAtRef.current < 280) {
      lastTapAtRef.current = 0;
      if (singleTapTimerRef.current) {
        clearTimeout(singleTapTimerRef.current);
        singleTapTimerRef.current = null;
      }
      const backward = playerWidth > 0 && locationX < playerWidth / 2;
      showSeekFeedback(backward ? "back" : "forward");
      quickSeek(backward ? -10 : 10);
      return;
    }
    lastTapAtRef.current = now;
    singleTapTimerRef.current = setTimeout(() => {
      singleTapTimerRef.current = null;
      if (controlsVisible) {
        clearHideTimer();
        setControlsVisible(false);
      } else {
        pokeControls();
      }
    }, 280);
  };

  const videoViewRef = useRef<VideoView>(null);

  const handleFullscreen = () => {
    videoViewRef.current?.enterFullscreen();
  };

  const progress =
    duration > 0 ? Math.min(100, (position / duration) * 100) : 0;

  return (
    <View style={{ width: "100%", height: "100%" }}>
      <VideoView
        ref={videoViewRef}
        player={player}
        style={{ width: "100%", height: "100%" }}
        contentFit={contentFit}
        surfaceType="textureView"
        nativeControls={false}
      />

      {controls === "compact" ? (
        <>
          {/* eslint-disable react-hooks/immutability */}
          <Pressable
            style={StyleSheet.absoluteFill}
            onLayout={(e) => setPlayerWidth(e.nativeEvent.layout.width)}
            onPress={(e) => handleFillTap(e.nativeEvent.locationX)}
          />
          {/* eslint-enable react-hooks/immutability */}

          {/* Center Play/Pause Button */}
          {controlsVisible ? (
            <View
              pointerEvents="box-none"
              style={[
                StyleSheet.absoluteFill,
                {
                  alignItems: "center",
                  justifyContent: "center",
                },
              ]}
            >
              <Pressable
                onPress={togglePlay}
                style={{
                  width: 52,
                  height: 52,
                  borderRadius: 26,
                  alignItems: "center",
                  justifyContent: "center",
                  backgroundColor: "rgba(0, 0, 0, 0.65)",
                  borderWidth: 1,
                  borderColor: "rgba(255, 255, 255, 0.2)",
                  shadowColor: "#000",
                  shadowOffset: { width: 0, height: 2 },
                  shadowOpacity: 0.35,
                  shadowRadius: 4,
                  elevation: 5,
                }}
                hitSlop={8}
              >
                {isPlaying ? (
                  <Pause size={24} color="#ffffff" fill="#ffffff" />
                ) : (
                  <Play
                    size={24}
                    color="#ffffff"
                    fill="#ffffff"
                    style={{ marginLeft: 3 }}
                  />
                )}
              </Pressable>
            </View>
          ) : null}

          {seekFeedback ? (
            <View
              pointerEvents="none"
              style={{
                position: "absolute",
                top: "50%",
                marginTop: -30,
                left: seekFeedback === "back" ? "18%" : undefined,
                right: seekFeedback === "forward" ? "18%" : undefined,
                width: 60,
                height: 60,
                borderRadius: 30,
                backgroundColor: "rgba(0,0,0,0.55)",
                flexDirection: "row",
                alignItems: "center",
                justifyContent: "center",
                gap: 3,
              }}
            >
              {seekFeedback === "back" ? (
                <Rewind size={18} color="#ffffff" />
              ) : (
                <FastForward size={18} color="#ffffff" />
              )}
              <Text
                style={{ color: "#ffffff", fontSize: 11, fontWeight: "700" }}
              >
                10
              </Text>
            </View>
          ) : null}

          {controlsVisible ? (
            <View
              style={{
                position: "absolute",
                top: 8,
                right: 8,
                flexDirection: "row",
                alignItems: "center",
                gap: 8,
                borderRadius: 999,
                backgroundColor: "rgba(0,0,0,0.55)",
                paddingVertical: 5,
                paddingHorizontal: 10,
              }}
            >
              <Pressable
                onPress={toggleMute}
                hitSlop={6}
                accessibilityRole="button"
                accessibilityLabel={isMuted || volume === 0 ? "Unmute trailer" : "Mute trailer"}
              >
                {isMuted || volume === 0 ? (
                  <VolumeX size={16} color="#ffffff" />
                ) : (
                  <Volume2 size={16} color="#ffffff" />
                )}
              </Pressable>
              <View
                accessibilityRole="adjustable"
                accessibilityLabel="Trailer volume"
                accessibilityValue={{ min: 0, max: 100, now: Math.round((isMuted ? 0 : volume) * 100) }}
                style={{ width: 64, height: 18, justifyContent: "center" }}
                onLayout={(e) => setVolumeTrackWidth(e.nativeEvent.layout.width)}
                onStartShouldSetResponder={() => true}
                onMoveShouldSetResponder={() => true}
                onResponderGrant={(e) => onVolumeSeek(e.nativeEvent.locationX)}
                onResponderMove={(e) => onVolumeSeek(e.nativeEvent.locationX)}
              >
                <View
                  style={{
                    height: 3,
                    borderRadius: 2,
                    overflow: "hidden",
                    backgroundColor: "rgba(255,255,255,0.25)",
                  }}
                >
                  <View
                    style={{
                      width: `${Math.round((isMuted ? 0 : volume) * 100)}%`,
                      height: "100%",
                      backgroundColor: "#ffffff",
                    }}
                  />
                </View>
              </View>
            </View>
          ) : null}

          {controlsVisible ? (
            <View
              style={{
                position: "absolute",
                left: 6,
                right: 6,
                bottom: 6,
                flexDirection: "row",
                alignItems: "center",
                gap: 8,
                borderRadius: 10,
                backgroundColor: "rgba(0,0,0,0.55)",
                paddingVertical: 4,
                paddingHorizontal: 8,
              }}
            >
              <Pressable onPress={() => quickSeek(-10)} hitSlop={6}>
                <Rewind size={16} color="#ffffff" />
              </Pressable>

              <Pressable
                onPress={togglePlay}
                hitSlop={6}
                style={{
                  width: 26,
                  height: 26,
                  borderRadius: 13,
                  alignItems: "center",
                  justifyContent: "center",
                  backgroundColor: "rgba(255,255,255,0.16)",
                }}
              >
                {isPlaying ? (
                  <Pause size={13} color="#ffffff" fill="#ffffff" />
                ) : (
                  <Play size={13} color="#ffffff" fill="#ffffff" />
                )}
              </Pressable>

              <Pressable onPress={() => quickSeek(10)} hitSlop={6}>
                <FastForward size={16} color="#ffffff" />
              </Pressable>

              <Pressable
                style={{ flex: 1, height: 16, justifyContent: "center" }}
                onLayout={(e) => setTrackWidth(e.nativeEvent.layout.width)}
                onPress={(e) => onSeek(e.nativeEvent.locationX)}
              >
                <View
                  style={{
                    height: 3,
                    borderRadius: 2,
                    overflow: "hidden",
                    backgroundColor: "rgba(255,255,255,0.25)",
                  }}
                >
                  <View
                    style={{
                      width: `${progress}%`,
                      height: "100%",
                      backgroundColor: "#346bf1",
                    }}
                  />
                </View>
              </Pressable>

              <Text
                style={{
                  color: "#ffffff",
                  fontSize: 10,
                  fontVariant: ["tabular-nums"],
                }}
              >
                {formatTime(position)} / {formatTime(duration)}
              </Text>

              {/* Fullscreen Icon Button on right side of seeker */}
              <Pressable
                onPress={handleFullscreen}
                hitSlop={6}
                className="active:opacity-70 ml-0.5"
              >
                <Maximize2 size={15} color="#ffffff" />
              </Pressable>
            </View>
          ) : null}
        </>
      ) : null}
    </View>
  );
}
