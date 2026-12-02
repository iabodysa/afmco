# Copyright (c) 2026, AFMCO and contributors
# For license information, please see license.txt

from frappe.model.document import Document

from afmco.people_and_payroll.advance_leave_salary import (
    APPROVED,
    follow_status_switch,
    note_leave_application,
    recompute_advance,
    refuse_settled_employee,
    refuse_unearned_rows,
    refuse_unfinished_contract_year,
    sync_last_clearance,
)
from afmco.people_and_payroll.doctype.temporary_iban.temporary_iban import set_payment_bank
from afmco.people_and_payroll.employee import validate_not_on_hold


class AdvanceLeaveSalary(Document):
    def validate(self):
        validate_not_on_hold(self.employee)
        if self.has_value_changed("employee"):
            refuse_settled_employee(self)
        set_payment_bank(self)
        recompute_advance(self)
        follow_status_switch(self)
        refuse_unearned_rows(self)
        if self.workflow_state == APPROVED and self.has_value_changed("workflow_state"):
            refuse_unfinished_contract_year(self)

    def on_update(self):
        sync_last_clearance(self)

    def on_submit(self):
        note_leave_application(self)

    def on_update_after_submit(self):
        sync_last_clearance(self)

    def on_cancel(self):
        note_leave_application(self, cancelled=True)
        sync_last_clearance(self)
