# Copyright (c) 2026, AFMCO and contributors
# For license information, please see license.txt

import frappe
from frappe import _

from afmco.people_and_payroll.doctype.iban_update.iban_update import validate_saudi_iban
from afmco.people_and_payroll.utils.iban import BANK_FIELDS, WHITESPACE, can_edit_freelancer_bank


@frappe.whitelist(methods=["POST"])
def update_freelancer_bank(employee: str, iban: str, iban_holder_name: str | None = None) -> None:
    doc = frappe.get_doc("Employee", employee)
    if not can_edit_freelancer_bank(doc):
        frappe.throw(_("Not permitted"), frappe.PermissionError)
    iban = WHITESPACE.sub("", iban).upper()
    bank_name = validate_saudi_iban(iban)
    previous = doc.bank_ac_no
    doc.flags.ignore_permlevel_for_fields = BANK_FIELDS
    doc.update(
        {
            "iban": iban,
            "bank_ac_no": iban,
            "bank_name": bank_name,
            "iban_holder_name": iban_holder_name or doc.iban_holder_name,
            "swift_code": None,
            "bank_country": None,
        }
    )
    doc.save()
    doc.add_comment(
        "Info",
        "<br>".join(
            [
                _("Freelancer bank details updated.", lang="ar"),
                _("Previous account:", lang="ar"),
                previous or "-",
                _("New account:", lang="ar"),
                iban,
            ]
        ),
    )
