# CloudStream extensions are compiled separately and link to these classes by name,
# so R8 cannot see that they are used and must not remove or rename them.
-keep class com.lagradost.** { *; }
-keep class com.fasterxml.jackson.** { *; }
-keep class kotlin.** { *; }
-keep class kotlinx.coroutines.** { *; }
-keep class kotlinx.serialization.** { *; }
-keep class okhttp3.** { *; }
-keep class okio.** { *; }
-keep class org.jsoup.** { *; }
-keep class org.mozilla.javascript.** { *; }
-keep class org.schabi.newpipe.extractor.** { *; }
-keepattributes *Annotation*,Signature,InnerClasses,EnclosingMethod,Exceptions

# QuickJS calls these from native code.
-keep class com.dokar.quickjs.** { *; }

# Native code calls these by name.
-keep class com.nuvio.tv.libass.** { *; }
-keep class is.xyz.mpv.** { *; }
-keep class androidx.media3.decoder.** { *; }
# The libass extractor reads these private fields by reflection.
-keepclassmembers class androidx.media3.extractor.mkv.MatroskaExtractor { *; }

# Desktop Java classes that Android does not have.
-dontwarn java.beans.**
-dontwarn javax.script.**
-dontwarn jdk.dynalink.**
-dontwarn org.jspecify.annotations.**
-dontwarn com.google.re2j.**
