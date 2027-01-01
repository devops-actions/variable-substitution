/**
 * Describes a parse error without repeating any content of the parsed file.
 * The messages of the JSON, XML and YAML parsers can quote the text around the error, and that
 * text can hold a secret. So only the type of the error and its position are used.
 */
export function describeParseError(exception) {
    let errorName = exception?.name ?? 'Error';
    // js-yaml: the mark holds the zero-based position
    if (exception?.mark) {
        return `${errorName} at line ${exception.mark.line + 1}, column ${exception.mark.column + 1}`;
    }
    // JSON.parse: the position is only available in the message
    let position = /at position \d+( \(line \d+ column \d+\))?/.exec(String(exception?.message));
    return position ? `${errorName} ${position[0]}` : errorName;
}
//# sourceMappingURL=parseErrorUtility.js.map