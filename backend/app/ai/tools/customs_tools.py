"""
AI Tool: Customs Screening and Prohibited Goods Verifier.
"""

from typing import Dict, Any, List
import re
from app.ai.tools.registry import tool_registry

PROHIBITED_KEYWORDS = [
    r"\bperfumes?\b", r"\bdeodorants?\b", r"\baerosols?\b", r"\bsprays?\b",
    r"\bflammables?\b", r"\bliquids?\b", r"\bpaints?\b", r"\bexplosives?\b",
    r"\bpower banks?\b", r"\bloose batter(?:y|ies)\b", r"\blithium batter(?:y|ies)\b",
    r"\blighters?\b", r"\bfireworks?\b", r"\bguns?\b", r"\bfirearms?\b",
    r"\bweapons?\b", r"\bbullets?\b", r"\bammunition\b", r"\bcurrency\b",
    r"\bcash\b", r"\bgold bars?\b", r"\bsilver bars?\b", r"\bnarcotics?\b",
    r"\bdrugs?\b", r"\bivory\b", r"\banimal hides?\b", r"\braw meat\b",
]

RESTRICTED_KEYWORDS = {
    "medicine": "Doctor prescription, pharmacy tax invoice, patient ID copy required.",
    "pharmaceutical": "Doctor prescription, pharmacy tax invoice, patient ID copy required.",
    "tablets": "Doctor prescription, pharmacy tax invoice, patient ID copy required.",
    "sweet": "Commercially sealed package, vacuum packed, non-perishable only.",
    "food": "Must be non-perishable, airtight sealed, commercially labeled.",
    "pickle": "Leak-proof sealed plastic jars only, double bubble wrapped, non-glass.",
    "laptop": "1 unit with installed internal battery under 100 Wh, invoice with serial number.",
    "phone": "1 unit with installed internal battery, original invoice required.",
}


_COMPLIANCE_SCRUB_PATTERNS = [
    r"\b(?:cash\s+on\s+(?:pickup|delivery)|collect\s+on\s+delivery|cod(?:\s+payment|\s+mode)?)\b",
    r"\b(?:phone|mobile|tel|contact)\s*(?:no\.?|number|is|:)?\s*[+\d][\d\s\-]{1,20}",
]


@tool_registry.register(
    name="check_item_customs_compliance",
    description="Check whether a specific commodity or item is prohibited, restricted, or allowed for international courier export from India, and return required documentation.",
    parameters={
        "type": "object",
        "properties": {
            "item_description": {
                "type": "string",
                "description": "Description of items being shipped (e.g. 'homemade sweets and clothes', 'laptop with battery', 'perfume', 'blood pressure medicines').",
            },
            "destination_country": {
                "type": "string",
                "description": "Destination country name.",
                "default": "United States",
            }
        },
        "required": ["item_description"],
    },
    category="website_assistant",
)
def check_item_customs_compliance(
    item_description: str,
    destination_country: str = "United States",
) -> Dict[str, Any]:
    text = item_description.lower()
    for scrub in _COMPLIANCE_SCRUB_PATTERNS:
        text = re.sub(scrub, " ", text)
    prohibited_matches = []
    for pattern in PROHIBITED_KEYWORDS:
        if re.search(pattern, text):
            prohibited_matches.append(pattern)

    restricted_notes = []
    for keyword, condition in RESTRICTED_KEYWORDS.items():
        if re.search(rf"\b{re.escape(keyword)}s?\b", text):
            restricted_notes.append({"item_type": keyword, "requirement": condition})

    is_prohibited = len(prohibited_matches) > 0
    is_restricted = len(restricted_notes) > 0

    if is_prohibited:
        status = "PROHIBITED"
        recommendation = f"Cannot be shipped by air cargo due to aviation safety regulations ({', '.join(prohibited_matches)})."
    elif is_restricted:
        status = "CONDITIONALLY_ALLOWED"
        recommendation = "Allowed for export provided mandatory compliance documents are attached."
    else:
        status = "ALLOWED"
        recommendation = "Standard personal/commercial goods. Requires standard KYC and Commercial Invoice."

    return {
        "item_description": item_description,
        "destination_country": destination_country,
        "status": status,
        "prohibited_flags": prohibited_matches,
        "restricted_guidelines": restricted_notes,
        "recommendation": recommendation,
        "mandatory_documents": [
            "Sender KYC ID (Passport or Aadhaar)",
            "Commercial Invoice / Proforma Invoice (3 signed copies)",
            "Detailed Packing List",
        ] + ([r["requirement"] for r in restricted_notes] if restricted_notes else []),
    }
