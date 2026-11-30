// swift-tools-version: 6.2
import PackageDescription

// The inference half of the Apple runner: Apple's on-device Foundation Models, nothing else.
// No network code and no Firebase here, so an answer from this process cannot come from a cloud.
let package = Package(
  name: "tandem-afm",
  platforms: [.macOS("27.0")],
  targets: [
    .executableTarget(name: "tandem-afm", path: "Sources/tandem-afm")
  ]
)
