import unicodedata


def fold(text):
    """Drop case, accents and extra spaces, to compare what people type."""
    decomposed = unicodedata.normalize("NFKD", text.casefold())
    plain = "".join(char for char in decomposed if not unicodedata.combining(char))
    return " ".join(plain.split())
