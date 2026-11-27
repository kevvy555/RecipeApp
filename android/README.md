# Recipe App for Android

An offline Android WebView host for the shared HTML/CSS/JavaScript Recipe App.
Gradle copies the web assets from the repository root at build time. Do not duplicate
or edit the application UI and business logic in this folder. The existing website
remains unchanged. Android uses a restricted HTTPS virtual asset origin, localStorage,
system document pickers for JSON import/export, Android printing and app-aware Back.
No network permission is required. The existing JSON backup schema is unchanged.

## Build and validate

Requirements: JDK 17, Gradle 8.9, Android SDK 35, Android emulator API 34
or a connected device with a current Android System WebView.

From the repository root:

```sh
npm test
gradle -p android :app:lintDebug :app:testDebugUnitTest :app:assembleDebug
gradle -p android :app:connectedDebugAndroidTest
```

CI runs the same checks and uploads the debug APK only if all pass. The APK is
at `android/app/build/outputs/apk/debug/app-debug.apk`. Use Android's install
confirmation or `adb install -r app-debug.apk`. CI-generated debug signing keys
may change between runs; export backups before uninstalling or replacing a build
signed with a different key. A stable release signing key is a separate decision.

## Acceptance checks

The existing web tests exercise catalogue, nutrition, recipe, planner, shopping
and backup/migration logic. Instrumentation exercises the actual bundled app,
route changes, catalogue search/add, recipe creation, custom meal, shopping lock,
collection and persistence after recreation. Physical device verification should
also cover native document picker import/export and cancellation, print preview
and page layout, keyboard, Back, orientation, and visual comparison on the user's
phone. Browser localStorage is independent; export a website backup and import
it on Android to transfer the existing data. No new sync service is introduced.
Android minimum API 23, target API 34, compile API 35; current Android System
WebView required. Debug builds are for testing rather than Play Store release.
