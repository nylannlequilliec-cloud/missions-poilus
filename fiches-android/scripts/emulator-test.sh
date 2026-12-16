#!/usr/bin/env bash
# Lancé dans l'émulateur CI : installe l'APK debug et exécute le test e2e natif.
set -u
mkdir -p emulator-results
adb install -r app-debug.apk
adb shell pm grant com.missionpoilus.fiches android.permission.POST_NOTIFICATIONS || true
OUT=emulator-results node fiches-android/scripts/emulator-test.js
code=$?
adb logcat -d > emulator-results/logcat.txt 2>/dev/null || true
exit $code
