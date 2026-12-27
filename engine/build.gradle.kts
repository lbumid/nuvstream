plugins { alias(libs.plugins.kotlin.jvm) apply false }

subprojects {
    tasks.withType<org.jetbrains.kotlin.gradle.tasks.KotlinJvmCompile>().configureEach {
        compilerOptions.jvmTarget.set(org.jetbrains.kotlin.gradle.dsl.JvmTarget.JVM_17)
    }
    tasks.withType<JavaCompile>().configureEach { options.release.set(17) }
    tasks.withType<Test>().configureEach {
        // Live tests use the internet, so they run only with -Plive.
        useJUnitPlatform { if (!providers.gradleProperty("live").isPresent) excludeTags("live") }
        testLogging { events("passed", "failed", "skipped"); showStandardStreams = true
            exceptionFormat = org.gradle.api.tasks.testing.logging.TestExceptionFormat.FULL }
        systemProperty("fixtures", rootDir.resolve("../fixtures").canonicalPath)
        systemProperty("cacheDir", layout.buildDirectory.dir("plugin-cache").get().asFile.path)
    }
}
