# Copyright (c) 2026, AFMCO and contributors
# For license information, please see license.txt

import frappe
from frappe import _
from frappe.model.document import Document
from frappe.permissions import (
	add_user_permission,
	filter_allowed_docs_for_doctype,
	get_role_permissions,
	get_user_permissions,
)

RESTRICTED_DOCTYPE = "Payment Requisition"


class PaymentApprover(Document):
	def validate(self):
		self.permission_role = f"{self.name1 or ''} - {self.department or ''}"
		holder = frappe.db.exists(
			"Payment Approver", {"permission_role": self.permission_role, "name": ("!=", self.name)}
		)
		if holder:
			frappe.throw(
				_("Permission Role {0} is already held by Payment Approver {1}").format(
					frappe.bold(self.permission_role), frappe.bold(holder)
				),
				frappe.UniqueValidationError,
			)

	def on_update(self):
		if self.user:
			self.update_user_permission()

	def update_user_permission(self):
		if not any(self.has_value_changed(f) for f in ("user", "create_user_permission", "active")):
			return

		if not self.create_user_permission:
			granted = frappe.db.exists(
				"User Permission",
				{
					"allow": self.doctype,
					"for_value": self.name,
					"user": self.user,
					"applicable_for": RESTRICTED_DOCTYPE,
				},
			)
			if granted:
				frappe.delete_doc("User Permission", granted, force=True, ignore_permissions=True)
		elif self.active:
			grant_user_permission(self.name, self.user)


def employee_department(user):
	if get_user_permissions(user).get("Payment Approver"):
		return None
	if "read" not in (get_role_permissions(RESTRICTED_DOCTYPE, user).get("if_owner") or {}):
		return None
	departments = frappe.get_all(
		"Employee", filters={"user_id": user, "status": "Active"}, pluck="department", limit=2
	)
	if len(departments) == 1:
		return departments[0]


def approver_usage(user):
	used = frappe.get_all(
		"Payment Requisition",
		filters={"owner": user, "payment_approver": ("is", "set")},
		pluck="payment_approver",
		order_by="creation desc",
		limit=50,
	)
	if not used:
		return []
	permitted = filter_allowed_docs_for_doctype(
		get_user_permissions(user).get("Payment Approver", []), RESTRICTED_DOCTYPE, with_default_doc=False
	)
	candidates = [approver for approver in used if approver in permitted] if permitted else used
	if not candidates:
		return []
	active = set(
		frappe.get_all("Payment Approver", filters={"name": ("in", candidates), "active": 1}, pluck="name")
	)
	usage = {}
	for rank, approver in enumerate(used):
		if approver in active:
			count, latest = usage.get(approver, (0, rank))
			usage[approver] = (count + 1, latest)
	return sorted(usage, key=lambda approver: (-usage[approver][0], usage[approver][1]))


def approver_for_user(user):
	usage = approver_usage(user)
	if usage:
		return usage[0]
	department = employee_department(user)
	if not department:
		return None
	approvers = frappe.get_all(
		"Payment Approver", filters={"department": department, "active": 1}, pluck="name", limit=2
	)
	if len(approvers) == 1:
		return approvers[0]


def grant_user_permission(approver, user):
	if frappe.db.exists("User Permission", {"allow": "Payment Approver", "for_value": approver, "user": user}):
		return
	add_user_permission(
		"Payment Approver", approver, user, ignore_permissions=True, applicable_for=RESTRICTED_DOCTYPE
	)
