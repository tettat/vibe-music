import Foundation

// MARK: - NotationParseResult

struct NotationParseResult {
    let events: [ParsedNoteEvent]
    let dynamicMarks: [ParsedDynamicMark]
    let diagnostics: [NotationDiagnostic]
}

// MARK: - DynamicMarkType

enum DynamicMarkType {
    case setLevel
    case crescStart
    case descrescStart
    case crescEnd
    case descrescEnd
}

// MARK: - DynamicLevel

enum DynamicLevel {
    case ppp
    case pp
    case p
    case mp
    case mf
    case f
    case ff
    case fff

    var token: String {
        switch self {
        case .ppp: return "ppp"
        case .pp:  return "pp"
        case .p:   return "p"
        case .mp:  return "mp"
        case .mf:  return "mf"
        case .f:   return "f"
        case .ff:  return "ff"
        case .fff: return "fff"
        }
    }

    var velocity: Int {
        switch self {
        case .ppp: return 28
        case .pp:  return 40
        case .p:   return 52
        case .mp:  return 68
        case .mf:  return 84
        case .f:   return 100
        case .ff:  return 114
        case .fff: return 124
        }
    }
}

// MARK: - ParsedDynamicMark

struct ParsedDynamicMark {
    let startUnit: Double
    let type: DynamicMarkType
    let level: DynamicLevel?
    let source: String

    init(
        startUnit: Double,
        type: DynamicMarkType,
        level: DynamicLevel? = nil,
        source: String
    ) {
        self.startUnit = startUnit
        self.type = type
        self.level = level
        self.source = source
    }

    func copy(startUnit: Double? = nil) -> ParsedDynamicMark {
        ParsedDynamicMark(
            startUnit: startUnit ?? self.startUnit,
            type: self.type,
            level: self.level,
            source: self.source
        )
    }
}

// MARK: - NotationParser

class NotationParser {

    func parse(input: String) -> NotationParseResult {
        let parser = Parser(source: input)
        let sequence = parser.parseSequence(stopChar: nil)
        parser.skipWhitespace()
        if !parser.isAtEnd() {
            parser.error("存在未解析的字符", position: parser.index)
        }
        return NotationParseResult(
            events: sequence.events.sorted { $0.startUnit < $1.startUnit },
            dynamicMarks: sequence.dynamicMarks.sorted { $0.startUnit < $1.startUnit },
            diagnostics: parser.diagnostics
        )
    }

    // MARK: - Parser (internal recursive-descent)

    private class Parser {

        struct ElementBuild {
            let events: [ParsedNoteEvent]
            let durationUnit: Double
            let dynamicMarks: [ParsedDynamicMark]

            init(
                events: [ParsedNoteEvent],
                durationUnit: Double,
                dynamicMarks: [ParsedDynamicMark] = []
            ) {
                self.events = events
                self.durationUnit = durationUnit
                self.dynamicMarks = dynamicMarks
            }
        }

        struct AtomicToken {
            let degree: Int?
            let accidentalSemitone: Int
            let octaveShift: Int
            let durationUnit: Double
            let startIndex: Int
            let endIndex: Int

            func pitchFingerprint() -> String? {
                guard let currentDegree = degree else { return nil }
                return "\(currentDegree)|\(accidentalSemitone)|\(octaveShift)"
            }

            func sourceText(from source: String) -> String {
                let safeStart = min(max(startIndex, 0), source.count)
                let safeEnd = min(max(endIndex, safeStart), source.count)
                let startIdx = source.index(source.startIndex, offsetBy: safeStart)
                let endIdx = source.index(source.startIndex, offsetBy: safeEnd)
                return String(source[startIdx..<endIdx])
            }
        }

        let source: String
        private let sourceChars: [Character]
        var diagnostics: [NotationDiagnostic] = []
        private(set) var index: Int = 0
        private var tieGroupCounter: Int = 0

        init(source: String) {
            self.source = source
            self.sourceChars = Array(source)
        }

        // MARK: - parseSequence

        func parseSequence(stopChar: Character?) -> ElementBuild {
            var events: [ParsedNoteEvent] = []
            var dynamicMarks: [ParsedDynamicMark] = []
            var timeline: Double = 0.0

            while true {
                skipWhitespace()

                if isAtEnd() {
                    if let stop = stopChar {
                        error("缺少结束符 '\(stop)'", position: index)
                    }
                    break
                }

                if let stop = stopChar, peek() == stop {
                    advance()
                    break
                }

                let element: ElementBuild
                let ch = peek()

                switch ch {
                case "(":
                    element = parseGroup()
                case "[":
                    element = parseChord(prefixDashCount: 0)
                case "-":
                    let dashStart = index
                    let prefixDashCount = readDashCount()
                    if !isAtEnd() && peek() == "[" {
                        element = parseChord(prefixDashCount: prefixDashCount)
                    } else {
                        index = dashStart
                        element = parseTiedEvent()
                    }
                case ")":
                    error("存在多余的 ')'", position: index)
                    advance()
                    continue
                case "]":
                    error("存在多余的 ']'", position: index)
                    advance()
                    continue
                default:
                    if isDynamicTokenStart(ch) {
                        element = parseDynamicMark()
                    } else {
                        element = parseTiedEvent()
                    }
                }

                events += element.events.map {
                    ParsedNoteEvent(
                        startUnit: $0.startUnit + timeline,
                        durationUnit: $0.durationUnit,
                        degree: $0.degree,
                        accidentalSemitone: $0.accidentalSemitone,
                        octaveShift: $0.octaveShift,
                        tieGroupId: $0.tieGroupId,
                        source: $0.source
                    )
                }
                dynamicMarks += element.dynamicMarks.map { $0.copy(startUnit: $0.startUnit + timeline) }
                timeline += element.durationUnit
            }

            return ElementBuild(events: events, durationUnit: timeline, dynamicMarks: dynamicMarks)
        }

        // MARK: - parseGroup

        private func parseGroup() -> ElementBuild {
            let start = index
            advance() // (
            let inner = parseSequence(stopChar: ")")
            if inner.durationUnit <= 0.0 {
                warning("空分组不会产生声音", position: start)
            }
            return inner
        }

        // MARK: - parseChord

        private func parseChord(prefixDashCount: Int) -> ElementBuild {
            let chordStart = index
            advance() // [
            var items: [AtomicToken] = []

            while true {
                skipWhitespace()
                if isAtEnd() {
                    error("和弦缺少 ']'", position: chordStart)
                    break
                }

                if peek() == "]" {
                    advance()
                    break
                }

                let atomic = parseAtomic(allowDurationPrefix: false, allowDurationSuffix: false)
                if atomic.degree == nil {
                    error("和弦中不允许休止符", position: atomic.startIndex)
                } else {
                    items.append(atomic)
                }

                skipWhitespace()
            }

            let suffixCount = readDashCount()
            let chordDuration = pow(2.0, Double(suffixCount - prefixDashCount))

            if items.isEmpty {
                warning("空和弦已忽略", position: chordStart)
                return ElementBuild(events: [], durationUnit: chordDuration)
            }

            let sourceStart = max(chordStart - prefixDashCount, 0)
            let sourceEnd = max(index, sourceStart)
            let startIdx = source.index(source.startIndex, offsetBy: sourceStart)
            let endIdx = source.index(source.startIndex, offsetBy: min(sourceEnd, source.count))
            let sourceText = String(source[startIdx..<endIdx])

            let events = items.map { item in
                ParsedNoteEvent(
                    startUnit: 0.0,
                    durationUnit: chordDuration,
                    degree: item.degree,
                    accidentalSemitone: item.accidentalSemitone,
                    octaveShift: item.octaveShift,
                    tieGroupId: nil,
                    source: sourceText
                )
            }

            return ElementBuild(events: events, durationUnit: chordDuration)
        }

        // MARK: - parseDynamicMark

        private func parseDynamicMark() -> ElementBuild {
            let tokenStart = index
            let token = readDynamicTokenCandidate()
            let dynamic: ParsedDynamicMark?

            switch token.lowercased() {
            case "ppp":
                dynamic = ParsedDynamicMark(startUnit: 0.0, type: .setLevel, level: .ppp, source: token)
            case "pp":
                dynamic = ParsedDynamicMark(startUnit: 0.0, type: .setLevel, level: .pp, source: token)
            case "p":
                dynamic = ParsedDynamicMark(startUnit: 0.0, type: .setLevel, level: .p, source: token)
            case "mp":
                dynamic = ParsedDynamicMark(startUnit: 0.0, type: .setLevel, level: .mp, source: token)
            case "mf":
                dynamic = ParsedDynamicMark(startUnit: 0.0, type: .setLevel, level: .mf, source: token)
            case "f":
                dynamic = ParsedDynamicMark(startUnit: 0.0, type: .setLevel, level: .f, source: token)
            case "ff":
                dynamic = ParsedDynamicMark(startUnit: 0.0, type: .setLevel, level: .ff, source: token)
            case "fff":
                dynamic = ParsedDynamicMark(startUnit: 0.0, type: .setLevel, level: .fff, source: token)
            case "<<":
                dynamic = ParsedDynamicMark(startUnit: 0.0, type: .crescStart, source: token)
            case ">>":
                dynamic = ParsedDynamicMark(startUnit: 0.0, type: .descrescStart, source: token)
            case "!<":
                dynamic = ParsedDynamicMark(startUnit: 0.0, type: .crescEnd, source: token)
            case "!>":
                dynamic = ParsedDynamicMark(startUnit: 0.0, type: .descrescEnd, source: token)
            default:
                error("非法力度记号 '\(token)'", position: tokenStart)
                dynamic = nil
            }

            if let d = dynamic {
                return ElementBuild(events: [], durationUnit: 0.0, dynamicMarks: [d])
            } else {
                return ElementBuild(events: [], durationUnit: 0.0)
            }
        }

        // MARK: - parseTiedEvent

        private func parseTiedEvent() -> ElementBuild {
            var atomics: [AtomicToken] = []
            atomics.append(parseAtomic(allowDurationPrefix: true, allowDurationSuffix: true))
            skipWhitespace()

            while !isAtEnd() && peek() == "+" {
                advance()
                skipWhitespace()
                atomics.append(parseAtomic(allowDurationPrefix: true, allowDurationSuffix: true))
                skipWhitespace()
            }

            let tieGroup: String?
            if atomics.count > 1 {
                tieGroupCounter += 1
                tieGroup = "tie-\(tieGroupCounter)"
            } else {
                tieGroup = nil
            }
            if tieGroup != nil {
                let basePitch = atomics.first?.pitchFingerprint()
                for atomic in atomics.dropFirst() {
                    if atomic.pitchFingerprint() != basePitch || atomic.degree == nil {
                        error("'+' 两侧必须是同一最终音高", position: atomic.startIndex)
                    }
                }
            }

            var cursor: Double = 0.0
            let events: [ParsedNoteEvent] = atomics.map { atomic in
                let event = ParsedNoteEvent(
                    startUnit: cursor,
                    durationUnit: atomic.durationUnit,
                    degree: atomic.degree,
                    accidentalSemitone: atomic.accidentalSemitone,
                    octaveShift: atomic.octaveShift,
                    tieGroupId: tieGroup,
                    source: atomic.sourceText(from: source)
                )
                cursor += atomic.durationUnit
                return event
            }

            return ElementBuild(events: events, durationUnit: cursor)
        }

        // MARK: - parseAtomic

        private func parseAtomic(
            allowDurationPrefix: Bool,
            allowDurationSuffix: Bool
        ) -> AtomicToken {
            let tokenStart = index

            let leftDash: Int
            if allowDurationPrefix {
                leftDash = readDashCount()
            } else {
                if !isAtEnd() && peek() == "-" {
                    error("和弦内音符不支持前缀 '-'", position: index)
                }
                leftDash = 0
            }

            var accidental = 0
            if !isAtEnd() {
                switch peek() {
                case "#":
                    advance()
                    accidental = 1
                case "b":
                    advance()
                    accidental = -1
                case "n":
                    advance()
                    accidental = 0
                default:
                    break
                }
            }

            if isAtEnd() {
                error("音符 token 不完整", position: tokenStart)
                return fallbackAtomic(start: tokenStart)
            }

            let pitchChar = peek()
            let degree: Int?

            if pitchChar == "0" {
                advance()
                degree = nil
            } else if pitchChar >= "1" && pitchChar <= "7" {
                advance()
                degree = pitchChar.wholeNumberValue
            } else {
                error("非法音级 '\(pitchChar)'", position: index)
                advance()
                return fallbackAtomic(start: tokenStart)
            }

            var octaveShift = 0
            while !isAtEnd() && (peek() == "_" || peek() == "^") {
                octaveShift += (peek() == "^") ? 1 : -1
                advance()
            }

            let rightDash: Int
            if allowDurationSuffix {
                rightDash = readDashCount()
            } else {
                if !isAtEnd() && peek() == "-" {
                    error("和弦内音符不支持后缀 '-'", position: index)
                }
                rightDash = 0
            }

            let duration = pow(2.0, Double(rightDash - leftDash))
            return AtomicToken(
                degree: degree,
                accidentalSemitone: accidental,
                octaveShift: octaveShift,
                durationUnit: duration,
                startIndex: tokenStart,
                endIndex: index
            )
        }

        // MARK: - Helpers

        private func fallbackAtomic(start: Int) -> AtomicToken {
            let safeStart = min(max(start, 0), source.count)
            let safeEnd = min(max(index, safeStart), source.count)
            return AtomicToken(
                degree: nil,
                accidentalSemitone: 0,
                octaveShift: 0,
                durationUnit: 1.0,
                startIndex: safeStart,
                endIndex: safeEnd
            )
        }

        func skipWhitespace() {
            while !isAtEnd() && sourceChars[index].isWhitespace {
                advance()
            }
        }

        private func readDashCount() -> Int {
            var count = 0
            while !isAtEnd() && peek() == "-" {
                count += 1
                advance()
            }
            return count
        }

        private func readDynamicTokenCandidate() -> String {
            let start = index
            while !isAtEnd() {
                let ch = sourceChars[index]
                if ch.isWhitespace || ch == ")" || ch == "]" || ch == "(" || ch == "[" {
                    break
                }
                advance()
            }
            let safeStart = min(max(start, 0), source.count)
            let safeEnd = min(max(index, safeStart), source.count)
            let startIdx = source.index(source.startIndex, offsetBy: safeStart)
            let endIdx = source.index(source.startIndex, offsetBy: safeEnd)
            return String(source[startIdx..<endIdx])
        }

        private func isDynamicTokenStart(_ ch: Character) -> Bool {
            return ch == "p" || ch == "P" ||
                ch == "m" || ch == "M" ||
                ch == "f" || ch == "F" ||
                ch == "<" || ch == ">" || ch == "!"
        }

        func isAtEnd() -> Bool {
            return index >= sourceChars.count
        }

        private func peek() -> Character {
            return sourceChars[index]
        }

        private func advance() {
            index += 1
        }

        func error(_ message: String, position: Int) {
            diagnostics.append(NotationDiagnostic(
                message: message,
                position: position
            ))
        }

        func warning(_ message: String, position: Int) {
            diagnostics.append(NotationDiagnostic(
                message: message,
                position: position,
                severity: .warning
            ))
        }
    }
}
