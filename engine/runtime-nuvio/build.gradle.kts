plugins { alias(libs.plugins.kotlin.jvm) }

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
