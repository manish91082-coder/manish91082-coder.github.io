"""Fictional non-contact registration payload shared by disposable QA checks."""


def registration_request():
    schema = "gramsetu-registration/1.2"
    notice = "GRAMSETU-REGISTRATION-PRIVACY-1.0"
    consent_fields = dict(application_processing=True, accuracy_declaration=True,
                          approval_boundary_acknowledged=True)
    consent = dict(privacy_notice_version=notice, **consent_fields)
    payload = {
        "schema_version": schema,
        "application_type": "PRODUCER",
        "client_state": "SUBMITTED",
        "organisation": {"public_name": "काल्पनिक उत्पादक समूह"},
        "applicant": {"representative_name": "काल्पनिक आवेदक"},
        "operating_site": {"state": "Madhya Pradesh", "district": "Ujjain"},
        "profile": {},
        "evidence": {"upload_status": "NOT_ENABLED_PRIVATE_EVIDENCE_REQUIRED"},
        "consent": dict(notice_version=notice, **consent_fields),
    }
    return schema, payload, consent
