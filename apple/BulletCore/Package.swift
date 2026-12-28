// swift-tools-version: 6.0
// The rules and the sync of Bullet for the native apps (iPhone, iPad, Watch and
// their widgets): the same as in src/lib and src/store of the web app, checked
// against it with fixtures (see Tests and tests/unit/apple.test.ts).

import PackageDescription

let package = Package(
    name: "BulletCore",
    platforms: [.iOS(.v17), .watchOS(.v10), .macOS(.v14)],
    products: [
        .library(name: "BulletCore", targets: ["BulletCore"]),
    ],
    targets: [
        .target(name: "BulletCore"),
        .testTarget(name: "BulletCoreTests", dependencies: ["BulletCore"], resources: [.copy("Fixtures")]),
    ]
)
