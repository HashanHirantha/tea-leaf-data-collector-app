allprojects {
    repositories {
        maven {
            url = uri("https://maven-central.storage-download.googleapis.com/maven2/")
        }
        google()
        mavenCentral()
    }
}

val newBuildDir: Directory =
    rootProject.layout.buildDirectory
        .dir("../../build")
        .get()
rootProject.layout.buildDirectory.value(newBuildDir)

subprojects {
    val newSubprojectBuildDir: Directory = newBuildDir.dir(project.name)
    project.layout.buildDirectory.value(newSubprojectBuildDir)
}
subprojects {
    if (project.name != "app") {
        afterEvaluate {
            extensions.findByName("android")?.let { ext ->
                try {
                    val rawSdk = (
                        ext.javaClass.methods.firstOrNull {
                            it.name == "getCompileSdkVersion" && it.parameterCount == 0
                        }?.invoke(ext)
                            ?: ext.javaClass.methods.firstOrNull {
                                it.name == "getCompileSdk" && it.parameterCount == 0
                            }?.invoke(ext)
                        )?.toString() ?: ""
                    val sdkNum = rawSdk.removePrefix("android-").toIntOrNull() ?: 0
                    if (sdkNum < 36) {
                        val legacySetter = ext.javaClass.methods.firstOrNull {
                            it.name == "compileSdkVersion" &&
                                it.parameterCount == 1 &&
                                it.parameterTypes[0] == Int::class.javaPrimitiveType
                        }
                        if (legacySetter != null) {
                            legacySetter.invoke(ext, 36)
                        } else {
                            ext.javaClass.methods.firstOrNull {
                                it.name == "setCompileSdk" && it.parameterCount == 1
                            }?.invoke(ext, 36)
                        }
                    }
                } catch (_: Exception) {
                }
            }
        }
    }
}
subprojects {
    project.evaluationDependsOn(":app")
}

tasks.register<Delete>("clean") {
    delete(rootProject.layout.buildDirectory)
}
