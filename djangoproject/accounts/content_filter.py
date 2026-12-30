"""Short blocklist for text other users see."""

import re
import unicodedata

# shortcut: whole words only, so spacing or symbol tricks get through. Extend if abuse shows up.
ABUSIVE_TERMS = [
    "nigger", "niggers", "faggot", "faggots", "tranny", "wetback", "wetbacks",
    "raghead", "towelhead", "kill yourself", "kill urself", "child porn",
]
# Too common in conversation to block in notes, but not fit for a public name.
NAME_ONLY_TERMS = ["fuck", "fucker", "fucking", "motherfucker", "shit", "cunt", "bitch", "whore", "slut"]

BLOCKED_MESSAGE = "This contains language that isn't allowed."

_LEET = str.maketrans("013457@$", "oieastas")


def _pattern(terms):
    words = "|".join(re.escape(term).replace(r"\ ", r"\s+") for term in terms)
    return re.compile(rf"\b(?:{words})\b")


_ABUSIVE = _pattern(ABUSIVE_TERMS)
_NAME = _pattern(ABUSIVE_TERMS + NAME_ONLY_TERMS)


def has_blocked_terms(text, *, name=False):
    if not text:
        return False
    normalized = unicodedata.normalize("NFKD", text).casefold().replace("’", "'")
    normalized = "".join(ch for ch in normalized if unicodedata.category(ch) not in ("Mn", "Cf")).translate(_LEET)
    return bool((_NAME if name else _ABUSIVE).search(normalized))
