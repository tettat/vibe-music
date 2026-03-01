package com.vibemusic.core.notation

import com.vibemusic.core.model.DiagnosticSeverity
import com.vibemusic.core.model.NotationDiagnostic
import com.vibemusic.core.model.ParsedNoteEvent
import kotlin.math.pow

class NotationParser {

    fun parse(input: String): NotationParseResult {
        val parser = Parser(input)
        val sequence = parser.parseSequence(stopChar = null)
        parser.skipWhitespace()
        if (!parser.isAtEnd()) {
            parser.error("存在未解析的字符", parser.index)
        }
        return NotationParseResult(
            events = sequence.events.sortedBy { it.startUnit },
            dynamicMarks = sequence.dynamicMarks.sortedBy { it.startUnit },
            diagnostics = parser.diagnostics,
        )
    }

    private class Parser(private val source: String) {

        data class ElementBuild(
            val events: List<ParsedNoteEvent>,
            val durationUnit: Double,
            val dynamicMarks: List<ParsedDynamicMark> = emptyList(),
        )

        data class AtomicToken(
            val degree: Int?,
            val accidentalSemitone: Int,
            val octaveShift: Int,
            val durationUnit: Double,
            val startIndex: Int,
            val endIndex: Int,
        ) {
            fun pitchFingerprint(): String? {
                val currentDegree = degree ?: return null
                return "$currentDegree|$accidentalSemitone|$octaveShift"
            }

            fun sourceText(source: String): String {
                val safeStart = startIndex.coerceIn(0, source.length)
                val safeEnd = endIndex.coerceIn(safeStart, source.length)
                return source.substring(safeStart, safeEnd)
            }
        }

        val diagnostics: MutableList<NotationDiagnostic> = mutableListOf()
        var index: Int = 0
            private set

        private var tieGroupCounter = 0

        fun parseSequence(stopChar: Char?): ElementBuild {
            val events = mutableListOf<ParsedNoteEvent>()
            val dynamicMarks = mutableListOf<ParsedDynamicMark>()
            var timeline = 0.0

            while (true) {
                skipWhitespace()

                if (isAtEnd()) {
                    if (stopChar != null) {
                        error("缺少结束符 '$stopChar'", index)
                    }
                    break
                }

                if (stopChar != null && peek() == stopChar) {
                    advance()
                    break
                }

                val element = when (peek()) {
                    '(' -> parseGroup()
                    '[' -> parseChord(prefixDashCount = 0)
                    '-' -> {
                        val dashStart = index
                        val prefixDashCount = readDashCount()
                        if (!isAtEnd() && peek() == '[') {
                            parseChord(prefixDashCount = prefixDashCount)
                        } else {
                            index = dashStart
                            parseTiedEvent()
                        }
                    }
                    ')' -> {
                        error("存在多余的 ')'", index)
                        advance()
                        continue
                    }
                    ']' -> {
                        error("存在多余的 ']'", index)
                        advance()
                        continue
                    }
                    else -> {
                        if (isDynamicTokenStart(peek())) {
                            parseDynamicMark()
                        } else {
                            parseTiedEvent()
                        }
                    }
                }

                events += element.events.map { it.copy(startUnit = it.startUnit + timeline) }
                dynamicMarks += element.dynamicMarks.map { it.copy(startUnit = it.startUnit + timeline) }
                timeline += element.durationUnit
            }

            return ElementBuild(events = events, durationUnit = timeline, dynamicMarks = dynamicMarks)
        }

        private fun parseGroup(): ElementBuild {
            val start = index
            advance() // (
            val inner = parseSequence(stopChar = ')')
            if (inner.durationUnit <= 0.0) {
                warning("空分组不会产生声音", start)
            }
            return inner
        }

        private fun parseChord(prefixDashCount: Int): ElementBuild {
            val chordStart = index
            advance() // [
            val items = mutableListOf<AtomicToken>()

            while (true) {
                skipWhitespace()
                if (isAtEnd()) {
                    error("和弦缺少 ']'", chordStart)
                    break
                }

                if (peek() == ']') {
                    advance()
                    break
                }

                val atomic = parseAtomic(allowDurationPrefix = false, allowDurationSuffix = false)
                if (atomic.degree == null) {
                    error("和弦中不允许休止符", atomic.startIndex)
                } else {
                    items += atomic
                }

                skipWhitespace()
            }

            val suffixCount = readDashCount()
            val chordDuration = 2.0.pow((suffixCount - prefixDashCount).toDouble())

            if (items.isEmpty()) {
                warning("空和弦已忽略", chordStart)
                return ElementBuild(events = emptyList(), durationUnit = chordDuration)
            }

            val sourceStart = (chordStart - prefixDashCount).coerceAtLeast(0)
            val sourceText = source.substring(sourceStart, index.coerceAtLeast(sourceStart))
            val events = items.map {
                ParsedNoteEvent(
                    startUnit = 0.0,
                    durationUnit = chordDuration,
                    degree = it.degree,
                    accidentalSemitone = it.accidentalSemitone,
                    octaveShift = it.octaveShift,
                    tieGroupId = null,
                    source = sourceText,
                )
            }

            return ElementBuild(events = events, durationUnit = chordDuration)
        }

        private fun parseDynamicMark(): ElementBuild {
            val tokenStart = index
            val token = readDynamicTokenCandidate()
            val dynamic = when (token.lowercase()) {
                "ppp" -> ParsedDynamicMark(0.0, DynamicMarkType.SET_LEVEL, DynamicLevel.PPP, token)
                "pp" -> ParsedDynamicMark(0.0, DynamicMarkType.SET_LEVEL, DynamicLevel.PP, token)
                "p" -> ParsedDynamicMark(0.0, DynamicMarkType.SET_LEVEL, DynamicLevel.P, token)
                "mp" -> ParsedDynamicMark(0.0, DynamicMarkType.SET_LEVEL, DynamicLevel.MP, token)
                "mf" -> ParsedDynamicMark(0.0, DynamicMarkType.SET_LEVEL, DynamicLevel.MF, token)
                "f" -> ParsedDynamicMark(0.0, DynamicMarkType.SET_LEVEL, DynamicLevel.F, token)
                "ff" -> ParsedDynamicMark(0.0, DynamicMarkType.SET_LEVEL, DynamicLevel.FF, token)
                "fff" -> ParsedDynamicMark(0.0, DynamicMarkType.SET_LEVEL, DynamicLevel.FFF, token)
                "<<" -> ParsedDynamicMark(0.0, DynamicMarkType.CRESC_START, null, token)
                ">>" -> ParsedDynamicMark(0.0, DynamicMarkType.DECRESC_START, null, token)
                "!<" -> ParsedDynamicMark(0.0, DynamicMarkType.CRESC_END, null, token)
                "!>" -> ParsedDynamicMark(0.0, DynamicMarkType.DECRESC_END, null, token)
                else -> {
                    error("非法力度记号 '$token'", tokenStart)
                    null
                }
            }

            return if (dynamic == null) {
                ElementBuild(events = emptyList(), durationUnit = 0.0)
            } else {
                ElementBuild(events = emptyList(), durationUnit = 0.0, dynamicMarks = listOf(dynamic))
            }
        }

        private fun parseTiedEvent(): ElementBuild {
            val atomics = mutableListOf<AtomicToken>()
            atomics += parseAtomic(allowDurationPrefix = true, allowDurationSuffix = true)
            skipWhitespace()

            while (!isAtEnd() && peek() == '+') {
                advance()
                skipWhitespace()
                atomics += parseAtomic(allowDurationPrefix = true, allowDurationSuffix = true)
                skipWhitespace()
            }

            val tieGroup = if (atomics.size > 1) "tie-${++tieGroupCounter}" else null
            if (tieGroup != null) {
                val basePitch = atomics.firstOrNull()?.pitchFingerprint()
                atomics.drop(1).forEach {
                    if (it.pitchFingerprint() != basePitch || it.degree == null) {
                        error("'+' 两侧必须是同一最终音高", it.startIndex)
                    }
                }
            }

            var cursor = 0.0
            val events = atomics.map { atomic ->
                val event = ParsedNoteEvent(
                    startUnit = cursor,
                    durationUnit = atomic.durationUnit,
                    degree = atomic.degree,
                    accidentalSemitone = atomic.accidentalSemitone,
                    octaveShift = atomic.octaveShift,
                    tieGroupId = tieGroup,
                    source = atomic.sourceText(source),
                )
                cursor += atomic.durationUnit
                event
            }

            return ElementBuild(events = events, durationUnit = cursor)
        }

        private fun parseAtomic(
            allowDurationPrefix: Boolean,
            allowDurationSuffix: Boolean,
        ): AtomicToken {
            val tokenStart = index

            val leftDash = if (allowDurationPrefix) {
                readDashCount()
            } else {
                if (!isAtEnd() && peek() == '-') {
                    error("和弦内音符不支持前缀 '-'", index)
                }
                0
            }

            var accidental = 0
            if (!isAtEnd()) {
                accidental = when (peek()) {
                    '#' -> {
                        advance()
                        1
                    }
                    'b' -> {
                        advance()
                        -1
                    }
                    'n' -> {
                        advance()
                        0
                    }
                    else -> 0
                }
            }

            if (isAtEnd()) {
                error("音符 token 不完整", tokenStart)
                return fallbackAtomic(tokenStart)
            }

            val pitchChar = peek()
            val degree: Int? = when {
                pitchChar == '0' -> {
                    advance()
                    null
                }
                pitchChar in '1'..'7' -> {
                    advance()
                    pitchChar.digitToInt()
                }
                else -> {
                    error("非法音级 '$pitchChar'", index)
                    advance()
                    return fallbackAtomic(tokenStart)
                }
            }

            var octaveShift = 0
            while (!isAtEnd() && (peek() == '_' || peek() == '^')) {
                octaveShift += if (peek() == '^') 1 else -1
                advance()
            }

            val rightDash = if (allowDurationSuffix) {
                readDashCount()
            } else {
                if (!isAtEnd() && peek() == '-') {
                    error("和弦内音符不支持后缀 '-'", index)
                }
                0
            }

            val duration = 2.0.pow((rightDash - leftDash).toDouble())
            return AtomicToken(
                degree = degree,
                accidentalSemitone = accidental,
                octaveShift = octaveShift,
                durationUnit = duration,
                startIndex = tokenStart,
                endIndex = index,
            )
        }

        private fun fallbackAtomic(start: Int): AtomicToken {
            val safeStart = start.coerceIn(0, source.length)
            val safeEnd = index.coerceIn(safeStart, source.length)
            return AtomicToken(
                degree = null,
                accidentalSemitone = 0,
                octaveShift = 0,
                durationUnit = 1.0,
                startIndex = safeStart,
                endIndex = safeEnd,
            )
        }

        fun skipWhitespace() {
            while (!isAtEnd() && peek().isWhitespace()) {
                advance()
            }
        }

        private fun readDashCount(): Int {
            var count = 0
            while (!isAtEnd() && peek() == '-') {
                count += 1
                advance()
            }
            return count
        }

        private fun readDynamicTokenCandidate(): String {
            val start = index
            while (!isAtEnd()) {
                val ch = peek()
                if (ch.isWhitespace() || ch == ')' || ch == ']' || ch == '(' || ch == '[') {
                    break
                }
                advance()
            }
            val safeStart = start.coerceIn(0, source.length)
            val safeEnd = index.coerceIn(safeStart, source.length)
            return source.substring(safeStart, safeEnd)
        }

        private fun isDynamicTokenStart(ch: Char): Boolean {
            return ch == 'p' || ch == 'P' ||
                ch == 'm' || ch == 'M' ||
                ch == 'f' || ch == 'F' ||
                ch == '<' || ch == '>' || ch == '!'
        }

        fun isAtEnd(): Boolean = index >= source.length

        private fun peek(): Char = source[index]

        private fun advance() {
            index += 1
        }

        fun error(message: String, position: Int) {
            diagnostics += NotationDiagnostic(
                message = message,
                position = position,
            )
        }

        fun warning(message: String, position: Int) {
            diagnostics += NotationDiagnostic(
                message = message,
                position = position,
                severity = DiagnosticSeverity.WARNING,
            )
        }
    }
}

data class NotationParseResult(
    val events: List<ParsedNoteEvent>,
    val dynamicMarks: List<ParsedDynamicMark> = emptyList(),
    val diagnostics: List<NotationDiagnostic>,
)

enum class DynamicMarkType {
    SET_LEVEL,
    CRESC_START,
    DECRESC_START,
    CRESC_END,
    DECRESC_END,
}

enum class DynamicLevel(
    val token: String,
    val velocity: Int,
) {
    PPP("ppp", 28),
    PP("pp", 40),
    P("p", 52),
    MP("mp", 68),
    MF("mf", 84),
    F("f", 100),
    FF("ff", 114),
    FFF("fff", 124),
}

data class ParsedDynamicMark(
    val startUnit: Double,
    val type: DynamicMarkType,
    val level: DynamicLevel? = null,
    val source: String,
)
