"""Server-side HTML / XSS Content Sanitizer for Blog Posts & CMS Sections.

Protects stored drafts and published content against stored XSS (`<script>`,
malformed nested tags, inline `on*` event handlers, `<svg onload=...>`,
`<iframe>`/`<object>`/`<embed>`, `javascript:`/`vbscript:`/`data:text/html` URIs,
and HTML-entity/whitespace obfuscated URI schemes).
"""
import html
import re
from html.parser import HTMLParser
from typing import Any, Dict, List, Optional, Tuple

_ALLOWED_TAGS = frozenset({
    "p", "br", "strong", "b", "em", "i", "u", "s",
    "ul", "ol", "li", "h1", "h2", "h3", "h4", "h5", "h6",
    "blockquote", "code", "pre", "hr", "span", "div", "a", "img",
})
_VOID_TAGS = frozenset({"br", "hr", "img"})
_DROP_SUBTREE_TAGS = frozenset({"script", "style", "iframe", "object", "embed", "svg", "math", "form", "noscript"})
_ALLOWED_ATTRS = {
    "a": frozenset({"href", "title", "target", "rel"}),
    "img": frozenset({"src", "alt", "title"}),
}


def _is_safe_uri(raw_uri: str, *, allow_mailto: bool = False) -> bool:
    """Decode HTML entities/control chars recursively and verify only safe schemes remain."""
    decoded = raw_uri or ""
    for _ in range(3):
        next_dec = html.unescape(decoded)
        if next_dec == decoded:
            break
        decoded = next_dec
    normalized = re.sub(r"[\x00-\x20\s]+", "", decoded).lower()
    if not normalized:
        return False
    if normalized.startswith(("javascript:", "vbscript:", "data:")):
        return False
    if normalized.startswith(("http://", "https://", "/", "#")):
        return True
    if allow_mailto and normalized.startswith("mailto:"):
        return True
    # Relative paths without scheme colon (e.g. "guides/export") are safe; anything with ":" is blocked
    return ":" not in normalized.split("/", 1)[0]


class _SafeHTMLSanitizer(HTMLParser):
    def __init__(self) -> None:
        super().__init__(convert_charrefs=False)
        self._out: List[str] = []
        self._drop_depth: int = 0

    def handle_starttag(self, tag: str, attrs: List[Tuple[str, Any]]) -> None:
        tag_l = (tag or "").lower()
        if tag_l in _DROP_SUBTREE_TAGS:
            self._drop_depth += 1
            return
        if self._drop_depth > 0 or tag_l not in _ALLOWED_TAGS:
            return

        allowed = _ALLOWED_ATTRS.get(tag_l, frozenset())
        safe_attrs: List[str] = []
        for k, v in attrs:
            k_l = (k or "").lower()
            if k_l.startswith("on") or k_l not in allowed or v is None:
                continue
            v_str = str(v)
            if k_l == "href" and not _is_safe_uri(v_str, allow_mailto=True):
                continue
            if k_l == "src" and not _is_safe_uri(v_str, allow_mailto=False):
                continue
            safe_attrs.append(f'{k_l}="{html.escape(v_str, quote=True)}"')

        if tag_l == "a" and safe_attrs:
            safe_attrs.append('rel="noopener noreferrer"')

        attr_sql = (" " + " ".join(safe_attrs)) if safe_attrs else ""
        self._out.append(f"<{tag_l}{attr_sql}>")

    def handle_endtag(self, tag: str) -> None:
        tag_l = (tag or "").lower()
        if tag_l in _DROP_SUBTREE_TAGS:
            if self._drop_depth > 0:
                self._drop_depth -= 1
            return
        if self._drop_depth > 0 or tag_l not in _ALLOWED_TAGS or tag_l in _VOID_TAGS:
            return
        self._out.append(f"</{tag_l}>")

    def handle_startendtag(self, tag: str, attrs: List[Tuple[str, Any]]) -> None:
        tag_l = (tag or "").lower()
        if tag_l in _DROP_SUBTREE_TAGS or self._drop_depth > 0:
            return
        if tag_l in _VOID_TAGS:
            self.handle_starttag(tag_l, attrs)

    def handle_data(self, data: str) -> None:
        if self._drop_depth > 0:
            return
        self._out.append(html.escape(data, quote=False))

    def handle_entityref(self, name: str) -> None:
        if self._drop_depth > 0:
            return
        decoded = html.unescape(f"&{name};")
        self._out.append(html.escape(decoded, quote=False))

    def handle_charref(self, name: str) -> None:
        if self._drop_depth > 0:
            return
        decoded = html.unescape(f"&#{name};")
        self._out.append(html.escape(decoded, quote=False))

    def get_html(self) -> str:
        return "".join(self._out)


def sanitize_rich_html(raw: Optional[str]) -> str:
    """Sanitize rich HTML content (blog body), stripping scripts, handlers, and unsafe URIs."""
    if not raw:
        return ""
    current = str(raw)
    # Multi-pass stabilizes malformed nested payloads like `<scr<script>ipt>`
    for _ in range(3):
        parser = _SafeHTMLSanitizer()
        parser.feed(current)
        parser.close()
        cleaned = parser.get_html()
        # Strip any residual encoded/obfuscated javascript: / onerror= literals outside tags
        cleaned = re.sub(r"(?i)javascript\s*:", "", cleaned)
        if cleaned == current:
            break
        current = cleaned
    return current.strip()


def sanitize_plain_text(raw: Optional[str]) -> Optional[str]:
    """Strip all HTML tags and dangerous URI schemes from titles, categories, excerpts, etc."""
    if raw is None:
        return None
    text = str(raw)
    # Remove script/style blocks completely first
    text = re.sub(r"(?is)<\s*(script|style|svg|iframe|object|embed)[^>]*>.*?<\s*/\s*\1\s*>", "", text)
    # Strip any remaining tags
    text = re.sub(r"<[^>]+>", "", text)
    text = html.unescape(text)
    # Re-strip in case entities decoded into tags (`&lt;script&gt;`)
    text = re.sub(r"(?is)<\s*(script|style|svg|iframe|object|embed)[^>]*>.*?<\s*/\s*\1\s*>", "", text)
    text = re.sub(r"<[^>]+>", "", text)
    text = re.sub(r"(?i)\b(?:javascript|vbscript)\s*:", "", text)
    text = re.sub(r"(?i)\bon\w+\s*=", "", text)
    return text.strip()


def sanitize_cms_content_dict(value: Any) -> Any:
    """Recursively sanitize CMS section JSON payload values."""
    if isinstance(value, str):
        return sanitize_plain_text(value) or ""
    if isinstance(value, list):
        return [sanitize_cms_content_dict(item) for item in value]
    if isinstance(value, dict):
        cleaned: Dict[str, Any] = {}
        for k, v in value.items():
            key_str = sanitize_plain_text(str(k)) or "field"
            if key_str.lower() in ("url", "href", "image_url", "cta_url", "link") and isinstance(v, str):
                cleaned[key_str] = v.strip() if _is_safe_uri(v.strip(), allow_mailto=True) else "#"
            else:
                cleaned[key_str] = sanitize_cms_content_dict(v)
        return cleaned
    return value
