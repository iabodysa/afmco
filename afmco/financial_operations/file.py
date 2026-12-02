# Copyright (c) 2026, AFMCO and contributors
# For license information, please see license.txt

from afmco.financial_operations.report_export import shorten_file_name

PAYMENT_REQUISITION = "Payment Requisition"


class AfmcoFile:
	def before_insert(self):
		if self.attached_to_doctype == PAYMENT_REQUISITION and not self.file_url:
			self.is_private = 1
		super().before_insert()
		shorten_file_name(self)

	def validate(self):
		previous = self.get_doc_before_save()
		if (
			self.attached_to_doctype == PAYMENT_REQUISITION
			and previous
			and previous.is_private
			and not self.is_private
		):
			self.is_private = 1
		super().validate()
