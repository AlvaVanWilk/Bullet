// JSON as it was written: fields keep their order and numbers their spelling. So
// a record goes back to the server with everything in it, also what this app
// does not know (fields a newer version of the web app added), and when two
// versions of a record are equally old, every device compares the same text.

import Foundation

public enum JSON: Equatable, Sendable {
    case null
    case bool(Bool)
    /// as it was written, e.g. "22.5"
    case number(String)
    case string(String)
    case array([JSON])
    case object(Fields)
}

public struct Fields: Equatable, Sendable {
    public struct Field: Equatable, Sendable {
        public var key: String
        public var value: JSON
    }

    public private(set) var all: [Field] = []

    public init() {}
    public init(_ pairs: [(String, JSON)]) { all = pairs.map { Field(key: $0.0, value: $0.1) } }

    public subscript(key: String) -> JSON? {
        get { all.first { $0.key == key }?.value }
        set {
            if let i = all.firstIndex(where: { $0.key == key }) {
                if let newValue { all[i].value = newValue } else { all.remove(at: i) }
            } else if let newValue {
                all.append(Field(key: key, value: newValue))
            }
        }
    }

    mutating func append(_ key: String, _ value: JSON) { all.append(Field(key: key, value: value)) }

    public func string(_ key: String) -> String? { self[key]?.string }
    public func number(_ key: String) -> Double? { self[key]?.number }
    public func bool(_ key: String) -> Bool { self[key]?.bool ?? false }
}

public enum JSONError: Error, Equatable { case broken(at: Int) }

extension JSON {
    public var string: String? { if case .string(let s) = self { s } else { nil } }
    public var number: Double? { if case .number(let n) = self { Double(n) } else { nil } }
    public var bool: Bool? { if case .bool(let b) = self { b } else { nil } }
    public var array: [JSON]? { if case .array(let a) = self { a } else { nil } }
    public var fields: Fields? { if case .object(let f) = self { f } else { nil } }

    /// A number as JavaScript writes it: whole ones without a decimal point.
    public init(_ n: Double) {
        self = .number(n == n.rounded() && abs(n) < 1e15 ? String(Int64(n)) : String(describing: n))
    }
    public init(_ n: Int) { self = .number(String(n)) }
    public init(_ s: String?) { self = s.map { .string($0) } ?? .null }

    // --- reading ---------------------------------------------------------------

    public static func parse(_ data: Data) throws -> JSON {
        try data.withUnsafeBytes { (raw: UnsafeRawBufferPointer) in
            var reader = Reader(bytes: raw.bindMemory(to: UInt8.self))
            let value = try reader.value(depth: 0)
            reader.skipSpace()
            guard reader.at == reader.bytes.count else { throw JSONError.broken(at: reader.at) }
            return value
        }
    }

    public static func parse(_ text: String) throws -> JSON { try parse(Data(text.utf8)) }

    // --- writing ---------------------------------------------------------------

    public func write(into out: inout [UInt8]) {
        switch self {
        case .null: out.append(contentsOf: "null".utf8)
        case .bool(let b): out.append(contentsOf: (b ? "true" : "false").utf8)
        case .number(let n): out.append(contentsOf: n.utf8)
        case .string(let s): Self.write(s, into: &out)
        case .array(let list):
            out.append(UInt8(ascii: "["))
            for (i, v) in list.enumerated() {
                if i > 0 { out.append(UInt8(ascii: ",")) }
                v.write(into: &out)
            }
            out.append(UInt8(ascii: "]"))
        case .object(let fields):
            out.append(UInt8(ascii: "{"))
            for (i, f) in fields.all.enumerated() {
                if i > 0 { out.append(UInt8(ascii: ",")) }
                Self.write(f.key, into: &out)
                out.append(UInt8(ascii: ":"))
                f.value.write(into: &out)
            }
            out.append(UInt8(ascii: "}"))
        }
    }

    public var data: Data {
        var out: [UInt8] = []
        write(into: &out)
        return Data(out)
    }

    /// As JSON.stringify writes it.
    public var text: String {
        var out: [UInt8] = []
        write(into: &out)
        return String(decoding: out, as: UTF8.self)
    }

    private static func write(_ s: String, into out: inout [UInt8]) {
        let hex = Array("0123456789abcdef".utf8)
        out.append(UInt8(ascii: "\""))
        for c in s.utf8 {
            switch c {
            case UInt8(ascii: "\""): out.append(contentsOf: [UInt8(ascii: "\\"), c])
            case UInt8(ascii: "\\"): out.append(contentsOf: [c, c])
            case 0x08: out.append(contentsOf: "\\b".utf8)
            case 0x09: out.append(contentsOf: "\\t".utf8)
            case 0x0A: out.append(contentsOf: "\\n".utf8)
            case 0x0C: out.append(contentsOf: "\\f".utf8)
            case 0x0D: out.append(contentsOf: "\\r".utf8)
            case 0..<0x20: out.append(contentsOf: "\\u00".utf8); out.append(hex[Int(c >> 4)]); out.append(hex[Int(c & 15)])
            default: out.append(c)
            }
        }
        out.append(UInt8(ascii: "\""))
    }
}

private struct Reader {
    let bytes: UnsafeBufferPointer<UInt8>
    var at = 0

    init(bytes: UnsafeBufferPointer<UInt8>) { self.bytes = bytes }

    mutating func skipSpace() {
        while at < bytes.count, bytes[at] == 0x20 || bytes[at] == 0x0A || bytes[at] == 0x0D || bytes[at] == 0x09 { at += 1 }
    }

    func broken() -> JSONError { .broken(at: at) }

    mutating func expect(_ word: StaticString) throws {
        let n = word.utf8CodeUnitCount
        guard at + n <= bytes.count else { throw broken() }
        for i in 0..<n where bytes[at + i] != word.utf8Start[i] { throw broken() }
        at += n
    }

    mutating func value(depth: Int) throws -> JSON {
        guard depth < 64 else { throw broken() }
        skipSpace()
        guard at < bytes.count else { throw broken() }
        switch bytes[at] {
        case UInt8(ascii: "{"):
            at += 1
            var fields = Fields()
            skipSpace()
            if at < bytes.count, bytes[at] == UInt8(ascii: "}") { at += 1; return .object(fields) }
            while true {
                skipSpace()
                let key = try string()
                skipSpace()
                try expect(":")
                fields.append(key, try value(depth: depth + 1))
                skipSpace()
                guard at < bytes.count else { throw broken() }
                if bytes[at] == UInt8(ascii: ",") { at += 1; continue }
                try expect("}")
                return .object(fields)
            }
        case UInt8(ascii: "["):
            at += 1
            var list: [JSON] = []
            skipSpace()
            if at < bytes.count, bytes[at] == UInt8(ascii: "]") { at += 1; return .array(list) }
            while true {
                list.append(try value(depth: depth + 1))
                skipSpace()
                guard at < bytes.count else { throw broken() }
                if bytes[at] == UInt8(ascii: ",") { at += 1; continue }
                try expect("]")
                return .array(list)
            }
        case UInt8(ascii: "\""): return .string(try string())
        case UInt8(ascii: "t"): try expect("true"); return .bool(true)
        case UInt8(ascii: "f"): try expect("false"); return .bool(false)
        case UInt8(ascii: "n"): try expect("null"); return .null
        default: return try number()
        }
    }

    mutating func number() throws -> JSON {
        let start = at
        loop: while at < bytes.count {
            switch bytes[at] {
            case UInt8(ascii: "0")...UInt8(ascii: "9"), UInt8(ascii: "-"), UInt8(ascii: "+"), UInt8(ascii: "."), UInt8(ascii: "e"), UInt8(ascii: "E"): at += 1
            default: break loop
            }
        }
        let text = String(decoding: UnsafeBufferPointer(rebasing: bytes[start..<at]), as: UTF8.self)
        guard at > start, Double(text) != nil else { at = start; throw broken() }
        return .number(text)
    }

    mutating func string() throws -> String {
        guard at < bytes.count, bytes[at] == UInt8(ascii: "\"") else { throw broken() }
        at += 1
        let start = at
        while at < bytes.count, bytes[at] != UInt8(ascii: "\""), bytes[at] != UInt8(ascii: "\\") { at += 1 }
        guard at < bytes.count else { throw broken() }
        if bytes[at] == UInt8(ascii: "\"") {
            defer { at += 1 }
            return String(decoding: UnsafeBufferPointer(rebasing: bytes[start..<at]), as: UTF8.self)
        }
        var out = Array(bytes[start..<at])
        while true {
            guard at < bytes.count else { throw broken() }
            let c = bytes[at]
            at += 1
            if c == UInt8(ascii: "\"") { return String(decoding: out, as: UTF8.self) }
            guard c == UInt8(ascii: "\\") else { out.append(c); continue }
            guard at < bytes.count else { throw broken() }
            let e = bytes[at]
            at += 1
            switch e {
            case UInt8(ascii: "b"): out.append(0x08)
            case UInt8(ascii: "t"): out.append(0x09)
            case UInt8(ascii: "n"): out.append(0x0A)
            case UInt8(ascii: "f"): out.append(0x0C)
            case UInt8(ascii: "r"): out.append(0x0D)
            case UInt8(ascii: "u"):
                var unit = UInt32(try hex4())
                // two halves of one character
                if (0xD800..<0xDC00).contains(unit), at + 1 < bytes.count, bytes[at] == UInt8(ascii: "\\"), bytes[at + 1] == UInt8(ascii: "u") {
                    let mark = at
                    at += 2
                    let low = UInt32(try hex4())
                    if (0xDC00..<0xE000).contains(low) { unit = 0x10000 + ((unit - 0xD800) << 10) + (low - 0xDC00) } else { at = mark }
                }
                out.append(contentsOf: String(Character(Unicode.Scalar(unit) ?? "\u{FFFD}")).utf8)
            default: out.append(e)
            }
        }
    }

    mutating func hex4() throws -> UInt16 {
        guard at + 4 <= bytes.count,
              let v = UInt16(String(decoding: UnsafeBufferPointer(rebasing: bytes[at..<(at + 4)]), as: UTF8.self), radix: 16) else { throw broken() }
        at += 4
        return v
    }
}
