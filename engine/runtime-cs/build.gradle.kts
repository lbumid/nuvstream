plugins { alias(libs.plugins.kotlin.jvm) }

dependencies {
    api(libs.cloudstream.jvm)
    implementation(libs.nicehttp)
    implementation(libs.okhttp)
    implementation(libs.coroutines)
    testImplementation(platform(libs.junit.bom))
    testImplementation(libs.junit.jupiter)
    testRuntimeOnly(libs.junit.launcher)
}
