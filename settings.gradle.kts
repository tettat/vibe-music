pluginManagement {
    repositories {
        google()
        mavenCentral()
        gradlePluginPortal()
    }
    plugins {
        id("com.android.application") version "8.5.2"
        id("com.android.library") version "8.5.2"
        kotlin("android") version "2.0.20"
        kotlin("jvm") version "2.0.20"
        id("org.jetbrains.kotlin.plugin.compose") version "2.0.20"
        kotlin("plugin.serialization") version "2.0.20"
    }
}

dependencyResolutionManagement {
    repositoriesMode.set(RepositoriesMode.FAIL_ON_PROJECT_REPOS)
    repositories {
        google()
        mavenCentral()
    }
}

rootProject.name = "vibe-music-monorepo"
include(":app-android")
include(":core:model")
include(":core:notation")

