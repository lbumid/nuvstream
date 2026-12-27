// Runs the module's platform-independent Kotlin on the JVM, so most tests need no emulator.
plugins { alias(libs.plugins.kotlin.jvm) }

kotlin {
    compilerOptions.jvmTarget.set(org.jetbrains.kotlin.gradle.dsl.JvmTarget.JVM_17)
    sourceSets.main { kotlin.srcDir("../android/src/main/java"); kotlin.include("nuvstream/**") }
    sourceSets.main { resources.srcDir("../android/src/main/resources") }
}
java { targetCompatibility = JavaVersion.VERSION_17 }

dependencies {
    implementation(libs.quickjs)
    implementation(libs.okhttp)
    implementation(libs.coroutines)
    implementation(libs.serialization.json)
    testImplementation(libs.mockwebserver)
    testImplementation(platform(libs.junit.bom))
    testImplementation(libs.junit.jupiter)
    testRuntimeOnly(libs.junit.launcher)
}

tasks.test {
    useJUnitPlatform()
    testLogging { events("passed", "failed", "skipped") }
    systemProperty("fixtures", rootDir.resolve("fixtures").canonicalPath)
}
