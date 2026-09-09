# R8 keep rules for the release build.
#
# Release builds shipped unshrunk until now: no `minifyEnabled`, no
# `shrinkResources`, no rules file. Every user on a mid-range Android phone and
# a Saudi mobile network paid for the whole unshrunk Java/Kotlin side of
# Firebase, Mapbox and the plugins on first download — which is exactly the
# audience AGENTS.md names as the performance target.
#
# What follows is deliberately conservative. R8 breaks reflection, and every
# library below finds classes by name at runtime, so each entry is a thing that
# would fail *silently in release only* — the worst failure mode there is,
# because the debug build a developer tests never reproduces it.

# ---------------------------------------------------------------- Flutter
# The engine's own rules ship with the plugin, but the embedding's entry points
# are reached from native code and must survive.
-keep class io.flutter.app.** { *; }
-keep class io.flutter.plugin.** { *; }
-keep class io.flutter.embedding.** { *; }
-dontwarn io.flutter.embedding.**

# ---------------------------------------------------------------- Firebase
# Firestore and the Realtime Database deserialise into model classes by
# reflection, and Crashlytics/Messaging register services by name. Renaming any
# of them turns a working read into an empty object with no error.
-keep class com.google.firebase.** { *; }
-keep class com.google.android.gms.** { *; }
-dontwarn com.google.firebase.**
-dontwarn com.google.android.gms.**
# Annotated model fields, for anything using the Firestore POJO mapper.
-keepclassmembers class * {
  @com.google.firebase.firestore.PropertyName <fields>;
  @com.google.firebase.firestore.PropertyName <methods>;
}

# ---------------------------------------------------------------- Mapbox
# The Maps SDK loads renderer and style components reflectively, and its native
# bindings resolve Java classes by name from C++. `MapsConfig.canRenderMaps`
# decides at runtime whether a map is built at all, so a rule miss here is a
# crash on one screen out of a dozen — easy to ship and easy to miss.
-keep class com.mapbox.** { *; }
-dontwarn com.mapbox.**

# ---------------------------------------------------------------- Play Core
# Flutter's deferred-components code references these even when the app uses no
# dynamic feature modules, and R8 reports them as missing without this.
-dontwarn com.google.android.play.core.**

# ---------------------------------------------------------------- Kotlin
-dontwarn kotlin.**
-keepattributes *Annotation*
# Line numbers in a Crashlytics stack trace, without which a release crash
# report names a method and no position inside it.
-keepattributes SourceFile,LineNumberTable
-renamesourcefileattribute SourceFile
