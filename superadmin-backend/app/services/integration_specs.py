"""What each integration provider needs, so the console can ask for the right credentials."""
from typing import Dict, List

# field: key (stored name), label, secret (masked in the UI), required, help
_F = lambda key, label, secret=False, required=True, help="": {"key": key, "label": label, "secret": secret, "required": required, "help": help}

PROVIDER_FIELDS: Dict[str, List[dict]] = {
    "dhl": [_F("api_key", "API key", True), _F("api_secret", "API secret", True), _F("account_number", "Account number", False, True, "The DHL Express account the shipments are billed to.")],
    "fedex": [_F("api_key", "Client ID", True), _F("api_secret", "Client secret", True), _F("account_number", "Account number"), _F("meter_number", "Meter number", False, False)],
    "ups": [_F("api_key", "Client ID", True), _F("api_secret", "Client secret", True), _F("account_number", "Account number")],
    "aramex": [_F("api_key", "Username", True), _F("api_secret", "Password", True), _F("account_number", "Account number"), _F("account_pin", "Account PIN", True, False)],
    "bluedart": [_F("api_key", "Login ID", True), _F("api_secret", "License key", True), _F("account_number", "Customer code")],
    "dtdc": [_F("api_key", "API key", True), _F("account_number", "Customer code"), _F("api_secret", "API secret", True, False)],
    "razorpay": [_F("api_key", "Key ID", False, True, "Starts with rzp_test_ for sandbox or rzp_live_ for production."), _F("api_secret", "Key secret", True),
                 _F("webhook_secret", "Webhook secret", True, False, "Used to verify payment webhooks sent by Razorpay.")],
    "twilio": [_F("api_key", "Account SID", False), _F("api_secret", "Auth token", True), _F("account_number", "Sender number", False, True, "The SMS / WhatsApp number messages are sent from.")],
    "msg91": [_F("api_key", "Auth key", True), _F("account_number", "Sender ID", False, True, "The 6-character sender ID registered for SMS."), _F("template_id", "DLT template ID", False, False)],
    "smtp": [_F("host", "SMTP host", False), _F("port", "Port", False), _F("username", "Username", False), _F("password", "Password", True), _F("from_email", "From address", False)],
}

_DEFAULT = [_F("api_key", "API key", True), _F("api_secret", "API secret", True, False), _F("account_number", "Account number", False, False)]


def fields_for(provider_code: str) -> List[dict]:
    return PROVIDER_FIELDS.get(provider_code, _DEFAULT)


def allowed_keys(provider_code: str) -> set:
    return {f["key"] for f in fields_for(provider_code)} | {"api_key", "api_secret", "account_number", "webhook_secret"}


def validate_value(provider_code: str, key: str, value: str) -> str:
    """Return an error message for an obviously wrong value, or ''."""
    v = value.strip()
    if provider_code == "razorpay" and key == "api_key" and not v.startswith(("rzp_test_", "rzp_live_")):
        return "A Razorpay Key ID starts with rzp_test_ or rzp_live_."
    if provider_code == "twilio" and key == "api_key" and not (v.startswith("AC") and len(v) >= 30):
        return "A Twilio Account SID starts with AC and is 34 characters long."
    if provider_code == "msg91" and key == "account_number" and not (3 <= len(v) <= 11):
        return "A sender ID is 3–11 characters."
    return ""
