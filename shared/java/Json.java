package com.dzmm.workbench;

import java.util.*;
import java.util.regex.Pattern;

final class Json {
    private static final Pattern TOKEN = Pattern.compile(
        "\\s*(\"|"
        + "-?(?:0|[1-9][0-9]*)(?:\\.[0-9]+)?(?:[eE][+-]?[0-9]+)?|true|false|null|[\\[\\]{},:])");
    private final String source;
    private final java.util.regex.Matcher matcher;
    private final boolean allowDuplicateKeys;
    private int offset;
    private String token;

    private Json(String source, boolean allowDuplicateKeys) {
        this.source = source;
        this.matcher = TOKEN.matcher(source);
        this.allowDuplicateKeys = allowDuplicateKeys;
        advance();
    }

    private void advance() {
        if (offset == source.length()) {
            token = "";
            return;
        }
        matcher.region(offset, source.length());
        if (matcher.lookingAt()) {
            token = matcher.group(1);
            offset = matcher.end();
            if (token.equals("\"")) token = readString();
        } else if (blank(source.substring(offset))) {
            token = "";
        } else {
            throw new IllegalArgumentException();
        }
    }

    // A single Base64 string can span several MB. Keep it out of the regex engine.
    private String readString() {
        int start = offset - 1;
        while (offset < source.length()) {
            char c = source.charAt(offset++);
            if (c == '"') return source.substring(start, offset);
            if (c < 32) throw new IllegalArgumentException();
            if (c != '\\') continue;
            if (offset == source.length()) throw new IllegalArgumentException();
            char escape = source.charAt(offset++);
            if (escape == 'u') {
                for (int i = 0; i < 4; i++) {
                    if (offset == source.length() || "0123456789abcdefABCDEF".indexOf(source.charAt(offset++)) < 0)
                        throw new IllegalArgumentException();
                }
            } else if ("\"\\/bfnrt".indexOf(escape) < 0) throw new IllegalArgumentException();
        }
        throw new IllegalArgumentException();
    }

    static boolean blank(String value) {
        return value.codePoints().allMatch(Character::isWhitespace);
    }

    private boolean take(String expected) {
        if (!token.equals(expected)) return false;
        advance();
        return true;
    }

    private void require(String expected) {
        if (!take(expected)) throw new IllegalArgumentException();
    }

    static Object parse(String source) {
        return parse(source, false);
    }

    // Match desktop JSON.parse for provider responses only. Keep local data strict.
    static Object parseProviderResponse(String source) {
        return parse(source, true);
    }

    private static Object parse(String source, boolean allowDuplicateKeys) {
        var parser = new Json(source, allowDuplicateKeys);
        Object value = parser.value(0);
        if (!parser.token.isEmpty()) throw new IllegalArgumentException();
        return value;
    }

    private Object value(int depth) {
        if (depth > 128) throw new IllegalArgumentException();
        if (take("{")) {
            var map = new LinkedHashMap<String, Object>();
            if (take("}")) return map;
            do {
                if (!token.startsWith("\"")) throw new IllegalArgumentException();
                String key = unquote(token);
                advance();
                require(":");
                if (!allowDuplicateKeys && map.containsKey(key)) throw new IllegalArgumentException();
                map.put(key, value(depth + 1));
            } while (take(","));
            require("}");
            return map;
        }
        if (take("[")) {
            var list = new ArrayList<>();
            if (take("]")) return list;
            do { list.add(value(depth + 1)); } while (take(","));
            require("]");
            return list;
        }
        String current = token;
        if (current.isEmpty()) throw new IllegalArgumentException();
        advance();
        if (current.startsWith("\"")) return unquote(current);
        return switch (current) {
            case "null" -> null;
            case "true" -> true;
            case "false" -> false;
            default -> new java.math.BigDecimal(current);
        };
    }

    private static String unquote(String string) {
        if (string.indexOf('\\') < 0) return string.substring(1, string.length() - 1);
        var result = new StringBuilder();
        for (int index = 1; index < string.length() - 1; index++) {
            char character = string.charAt(index);
            if (character == '\\') {
                character = string.charAt(++index);
                if (character == 'u') {
                    character = (char) Integer.parseInt(string.substring(index + 1, index + 5), 16);
                    index += 4;
                } else {
                    character = switch (character) {
                        case 'b' -> '\b'; case 'f' -> '\f'; case 'n' -> '\n';
                        case 'r' -> '\r'; case 't' -> '\t'; default -> character;
                    };
                }
            }
            result.append(character);
        }
        return result.toString();
    }

    static String stringify(Object value) {
        if (value == null) return "null";
        if (value instanceof Map<?, ?> map) {
            var joined = new StringJoiner(",", "{", "}");
            map.forEach((key, item) -> joined.add(stringify(key) + ":" + stringify(item)));
            return joined.toString();
        }
        if (value instanceof List<?> list) {
            var joined = new StringJoiner(",", "[", "]");
            list.forEach(item -> joined.add(stringify(item)));
            return joined.toString();
        }
        if (value instanceof String string) {
            var result = new StringBuilder("\"");
            for (int index = 0; index < string.length(); index++) {
                char character = string.charAt(index);
                switch (character) {
                    case '"', '\\' -> result.append('\\').append(character);
                    default -> {
                        if (character < 32) result.append(String.format("\\u%04x", (int) character));
                        else result.append(character);
                    }
                }
            }
            return result.append('"').toString();
        }
        return value.toString();
    }
}
