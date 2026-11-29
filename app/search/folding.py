# SPDX-License-Identifier: AGPL-3.0-or-later

"""One spelling for titles and typed words: case, umlauts and accents never matter."""

import re
import unicodedata

_GERMAN = (("ä", "ae"), ("ö", "oe"), ("ü", "ue"))
# Combining accents left over after decomposing. A pattern keeps this fast enough
# to run inside SQLite for every title and description.
_MARKS = re.compile("[̀-ͯ]+")
# Separates the two spellings of a value. Search words are letters and digits only,
# so a word can never match across the two.
VARIANT_SEPARATOR = "\x1f"


def _without_marks(value: str) -> str:
    return value if value.isascii() else _MARKS.sub("", unicodedata.normalize("NFKD", value))


def _lowered(value: str) -> str:
    return unicodedata.normalize("NFC", value).casefold()


def _written_out(lowered: str) -> str:
    for umlaut, letters in _GERMAN:
        lowered = lowered.replace(umlaut, letters)
    return _without_marks(lowered)


def fold(value: str | None) -> str:
    """Lower case with umlauts written out ("Übung" becomes "uebung")."""
    if not value:
        return ""
    return value.lower() if value.isascii() else _written_out(_lowered(value))


def variants(value: str | None) -> tuple[str, ...]:
    """Both spellings people type for the same title: "uebung" and "ubung"."""
    if not value:
        return ("",)
    if value.isascii():
        return (value.lower(),)
    lowered = _lowered(value)
    primary, plain = _written_out(lowered), _without_marks(lowered)
    return (primary,) if plain == primary else (primary, plain)


def searchable(value: str | None) -> str:
    """SQL function body: a substring test against this matches either spelling."""
    return VARIANT_SEPARATOR.join(variants(value))
