const MAX_LENGTH = 320;

const SIGN_OFFS = [
    /(?:^|(?<=[.!?…\]]))\s*(?:read more|more…|continue reading|this story continues)(?:\s+(?:at|on)\s[^.]{1,60})?[.…→»\s]*$/i,
    /\s*\[(?:…|\.{3})\]\s*$/,
];

/** Drops a feed summary's sign-off and shortens it. */
export function tidySummary(text: string): string {
    const tidy = SIGN_OFFS.reduce((rest, pattern) => rest.replace(pattern, ''), text).trim();
    if (tidy.length <= MAX_LENGTH) return tidy;
    const end = tidy.lastIndexOf(' ', MAX_LENGTH);
    return `${tidy.slice(0, end > 0 ? end : MAX_LENGTH)}…`;
}
