import java.util.Properties

val relProps = Properties().also { p -> val f = rootProject.file("keys/signing.properties"); if (f.exists()) f.inputStream().use { p.load(it) } }

plugins { id("com.android.application") }

android {
    namespace = "com.sandpos.app"
    compileSdk = 34

    signingConfigs {
        create("rel") {
            if (relProps.isNotEmpty()) {
                storeFile = rootProject.file("keys/" + relProps.getProperty("storeFile"))
                storePassword = relProps.getProperty("storePassword")
                keyAlias = relProps.getProperty("alias")
                keyPassword = relProps.getProperty("keyPassword")
            }
        }
    }

    defaultConfig {
        applicationId = "com.sandpos.app"
        minSdk = 26
        targetSdk = 34
        versionCode = 1
        versionName = "0.1.0"
        buildConfigField("String", "VERSION_URL", "\"https://raw.githubusercontent.com/bcashapp-mm625/sand-pos-app/main/version.json\"")
    }

    buildTypes {
        release {
            signingConfig = if (relProps.isNotEmpty()) signingConfigs.getByName("rel") else signingConfigs.getByName("debug")
            isMinifyEnabled = false
        }
    }
    buildFeatures { buildConfig = true }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    lint { abortOnError = false; checkReleaseBuilds = false }
}

dependencies {
    implementation("androidx.webkit:webkit:1.11.0")
    implementation("androidx.work:work-runtime:2.9.1")
    implementation("androidx.core:core:1.13.1")
}
