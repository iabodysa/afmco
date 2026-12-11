# Copyright (c) 2026, AFMCO and contributors
# For license information, please see license.txt

HIDDEN_LOAN_CONNECTIONS = (
	"Loan Application",
	"Loan Interest Accrual",
	"Loan Security",
	"Loan Security Type",
	"Loan Security Price",
	"Loan Security Assignment",
	"Loan Security Deposit",
	"Loan Security Release",
	"Loan Security Shortfall",
	"Process Loan Security Shortfall",
	"Loan Write Off",
	"Loan Refund",
	"Loan Adjustment",
	"Loan Balance Adjustment",
	"Loan Transfer",
	"Loan Partner",
	"Loan Classification",
	"Loan NPA Log",
	"Dunning Rule",
	"Collection Case",
	"Collection Case Log",
	"Loan Document Type",
	"Loan Purpose",
	"Loan Lead",
	"Sanctioned Loan Amount",
	"Loan Freeze Log",
	"Loan Limit Change Log",
	"Loan Accrual Repost",
	"Loan Repayment Repost",
	"Bulk Repayment Log",
	"Process Loan Accounting",
	"Process Loan Restructure Limit",
	"Process Loan Statement of Accounts",
	"Lending Telemetry Milestone",
	"Loan Installment Skip Request",
	"Sales Invoice",
)


def hide_connections(data):
	transactions = []
	for group in data.get("transactions") or []:
		items = [item for item in group.get("items", []) if item not in HIDDEN_LOAN_CONNECTIONS]
		if items:
			transactions.append({**group, "items": items})
	data["transactions"] = transactions
	return data
