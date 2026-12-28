// Written by tests/unit/apple.test.ts from src/lib/colors.ts and src/lib/fonts.ts, do
// not edit by hand.

enum LookData {
    /// marker and ink of the categories, the first is for whatever is not known
    static let categories: [(key: String, marker: String, ink: String)] = [
        ("gelb", "#e3d29a", "#86691f"),
        ("orange", "#e4bca6", "#94523a"),
        ("rosa", "#e2bcc0", "#8f4f5b"),
        ("lila", "#cdbfd6", "#6a5580"),
        ("blau", "#bccbd9", "#3f5d78"),
        ("tuerkis", "#b3cfca", "#2f6660"),
        ("gruen", "#c8d4b6", "#56703f"),
        ("oliv", "#d6d3a8", "#69682e"),
        ("braun", "#ddcdb6", "#7a6047"),
        ("grau", "#c9cbcf", "#4e555e"),
    ]
    static let projects: [(key: String, ink: String)] = [
        ("tinte", "#2b2b30"),
        ("gelb", "#86691f"),
        ("orange", "#94523a"),
        ("rosa", "#8f4f5b"),
        ("lila", "#6a5580"),
        ("blau", "#3f5d78"),
        ("tuerkis", "#2f6660"),
        ("gruen", "#56703f"),
        ("oliv", "#69682e"),
        ("braun", "#7a6047"),
        ("grau", "#4e555e"),
    ]
    static let covers: [(key: String, color: String)] = [
        ("nachtblau", "#2c3a52"),
        ("taubenblau", "#5b6f87"),
        ("petrol", "#2e5256"),
        ("tanne", "#33473a"),
        ("salbei", "#8a9982"),
        ("cognac", "#7a5034"),
        ("bordeaux", "#5a2f37"),
        ("altrosa", "#ad8884"),
        ("anthrazit", "#37363a"),
        ("leinen", "#d8d0c1"),
    ]
    static let fonts: [HandFont] = [
        HandFont(key: "patrick", name: "PatrickHand-Regular", size: 21),
        HandFont(key: "kalam", name: "Kalam-Regular", size: 19),
        HandFont(key: "handlee", name: "Handlee-Regular", size: 19),
        HandFont(key: "neucha", name: "Neucha", size: 21),
        HandFont(key: "schoolbell", name: "Schoolbell-Regular", size: 20),
        HandFont(key: "indie", name: "IndieFlower", size: 20),
        HandFont(key: "shadows", name: "ShadowsIntoLightTwo-Regular", size: 21),
        HandFont(key: "annie", name: "AnnieUseYourTelescope-Regular", size: 22),
        HandFont(key: "sueellen", name: "SueEllenFrancisco", size: 25),
        HandFont(key: "covered", name: "CoveredByYourGrace", size: 22),
        HandFont(key: "delicious", name: "DeliciousHandrawn-Regular", size: 22),
        HandFont(key: "gaegu", name: "Gaegu-Regular", size: 23),
    ]
}
