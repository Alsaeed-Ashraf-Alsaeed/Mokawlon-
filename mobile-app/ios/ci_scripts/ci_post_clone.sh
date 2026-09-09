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

HOMEBREW_NO_AUTO_UPDATE=1 brew install cocoapods

cd ios
pod install

exit 0
