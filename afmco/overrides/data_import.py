# Copyright (c) 2026, AFMCO and contributors
# For license information, please see license.txt

from datetime import date, datetime

PARSED_CELL_TYPES = {"Date": date, "Datetime": datetime}


class AfmcoDataImport:
	def get_importer(self):
		importer = super().get_importer()
		date_columns = [
			(column.index, PARSED_CELL_TYPES[column.df.fieldtype])
			for column in importer.import_file.columns
			if column.df and column.df.fieldtype in PARSED_CELL_TYPES
		]
		for row in importer.import_file.data:
			for index, parsed_type in date_columns:
				if index < len(row.data):
					value = row.data[index]
					if value is not None and not isinstance(value, str | parsed_type):
						row.data[index] = str(value)
		return importer
