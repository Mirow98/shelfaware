import unicodedata

from shelfaware.text import fold


def key(name):
    """Drop case, accents, punctuation and extra spaces, to compare names.

    Services and the catalogue rarely agree on dashes, colons and apostrophes.
    """
    plain = "".join(
        " " if unicodedata.category(char)[0] in "PS" else char for char in fold(name)
    )
    # A name made only of punctuation must not become the same as any other.
    return " ".join(plain.split()) or fold(name)
