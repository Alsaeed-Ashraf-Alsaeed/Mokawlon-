#!/bin/sh
set -e

# Xcode Cloud clones the bare repo; Flutter's Generated.xcconfig and the Pods
# directory are build products, so recreate them before the archive step runs.

FLUTTER_VERSION=3.47.2

# `CI_PRIMARY_REPOSITORY_PATH` is the root of the clone, and since the repo was
# split into `mobile-app/` and `webapp/` there is no pubspec.yaml and no `ios/`
# there — both live one level down. Running `flutter pub get` in the root exits
# with "Expected to find project root in current working directory", `set -e`
# aborts, and the archive step never runs, so no Xcode Cloud build can succeed.
cd "$CI_PRIMARY_REPOSITORY_PATH/mobile-app"

git clone --depth 1 --branch "$FLUTTER_VERSION" https://github.com/flutter/flutter.git "$HOME/flutter"
export PATH="$HOME/flutter/bin:$PATH"

flutter precache --ios
flutter pub get

# The app is API-only and its address is decided at BUILD time
# (lib/data/api/api_config.dart): an archive without API_URL refuses every
# request. Set MOKAWLON_API_URL (the API's base address, ending /api/v1) in the
# Xcode Cloud workflow's environment; this stops the build when it is missing,
# rather than shipping one that cannot reach anything, and writes both defines
# into Generated.xcconfig, which the archive step reads.
: "${MOKAWLON_API_URL:?set MOKAWLON_API_URL in the Xcode Cloud workflow environment}"
APP_BUILD=$(sed -n 's/^version: .*+//p' pubspec.yaml)
flutter build ios --config-only --release \
  --dart-define=API_URL="$MOKAWLON_API_URL" \
  --dart-define=APP_BUILD="$APP_BUILD"

HOMEBREW_NO_AUTO_UPDATE=1 brew install cocoapods

cd ios
pod install

exit 0
