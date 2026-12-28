import Foundation
import Testing
@testable import BulletCore

@Test func jsonStaysAsWritten() throws {
    let text = #"{"b":1,"a":[22.5,-0.1,1e21,true,false,null],"text":"Grüße \"hier\" \\ 🙂","z":{},"y":[]}"#
    #expect(try JSON.parse(text).text == text)
    // as PHP or a person might write it: read all the same, written as JavaScript does
    #expect(try JSON.parse(" { \"a\\/b\" : \"\\u00fc\\ud83d\\ude42\\u0007\\n\" } ").text == "{\"a/b\":\"ü🙂\\u0007\\n\"}")
    #expect(try JSON.parse(#""\ud83d""#).string == "\u{FFFD}")
}

@Test func brokenJsonIsRefused() {
    for text in ["", "{", "[1,]", "{\"a\" 1}", "\"abc", "tru", "1 2", "{\"a\":1,}", "[1 2]", "-", "nul"] {
        #expect(throws: JSONError.self) { try JSON.parse(text) }
    }
    #expect(throws: JSONError.self) { try JSON.parse(String(repeating: "[", count: 5000)) }
}

@Test func fieldsKeepTheirPlace() {
    var f = Fields([("a", JSON(1)), ("b", JSON(2)), ("c", JSON(3))])
    f["b"] = JSON(22.5)
    f["d"] = JSON(4)
    f["a"] = nil
    #expect(JSON.object(f).text == #"{"b":22.5,"c":3,"d":4}"#)
}
