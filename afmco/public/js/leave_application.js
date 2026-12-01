frappe.ui.form.on('Leave Application', {
    setup: function(frm) {
        $(frm.wrapper).on('attachments_change', () => frm.events.toggle_signed_form_reminder(frm));
    },
    leave_type: function(frm) {
        frm.events.toggle_signed_form_reminder(frm);
    },
    toggle_signed_form_reminder: async function(frm) {
        const is_lwp = frm.doc.leave_type && !frm.get_docinfo().attachments?.length
            && (await frappe.db.get_value('Leave Type', frm.doc.leave_type, 'is_lwp')).message?.is_lwp;
        frm.$signed_form_reminder?.remove();
        frm.$signed_form_reminder = is_lwp
            ? frm.dashboard.set_headline_alert(__('Attach the leave form signed by the employee.', null, 'Leave Application'), 'orange', true)
            : null;
    },
    refresh: function(frm) {
        frm.events.toggle_signed_form_reminder(frm);
        if (frm.doc.docstatus == 1 && frm.doc.status === 'Approved' && !frm.doc.date_of_rejoing
            && frappe.user.has_role(['HR User', 'HR Manager'])) {
            frm.add_custom_button(__('Rejoin After Leave', null, 'Leave Application'),
                () => frm.events.rejoin_after_leave(frm)).addClass('btn-success');
        }
    },
    rejoin_after_leave: function(frm) {
        const shown = (fieldname, fieldtype, label, value) =>
            ({ fieldname, fieldtype, label, read_only: 1, default: value });
        const result_fields = ['days_late', 'working_days_late', 'days_early'];
        const dialog = new frappe.ui.Dialog({
            title: __('Rejoin After Leave', null, 'Leave Application'),
            fields: [
                shown('leave_application', 'Data', __('Leave Application'), frm.doc.name),
                shown('leave_type', 'Data', __('Leave Type'), frm.doc.leave_type),
                shown('approved_days', 'Float', __('Approved Days'), frm.doc.total_leave_days),
                { fieldtype: 'Column Break' },
                shown('from_date', 'Date', __('From Date'), frm.doc.from_date),
                shown('to_date', 'Date', __('To Date'), frm.doc.to_date),
                shown('planned_return_date', 'Date', __('Planned Return Date')),
                { fieldtype: 'Section Break' },
                {
                    fieldname: 'resumption_date', fieldtype: 'Date', label: __('Resumption Date'),
                    reqd: 1, default: frappe.datetime.get_today(), change: () => show_days()
                },
                shown('return_type', 'Data', __('Return Type')),
                { fieldtype: 'Column Break' },
                shown('days_taken', 'Int', __('Days Taken')),
                { ...shown('days_late', 'Int', __('Days Late')), hidden: 1 },
                { ...shown('working_days_late', 'Int', __('Working Days Late')), hidden: 1 },
                { ...shown('days_early', 'Int', __('Days Early')), hidden: 1 }
            ],
            primary_action_label: __('Save'),
            primary_action: ({ resumption_date }) => frappe.call({
                method: 'afmco.people_and_payroll.api.leave_resumption.create',
                args: { leave_application: frm.doc.name, resumption_date },
                freeze: true
            }).then(({ message }) => {
                dialog.hide();
                frappe.show_alert({
                    message: __('Leave Resumption {0} saved', [frappe.utils.get_form_link('Leave Resumption', message, true)]),
                    indicator: 'green'
                });
                frm.reload_doc();
            })
        });
        const show_days = () => {
            const resumption_date = dialog.get_value('resumption_date');
            if (!resumption_date) return;
            frappe.call({
                method: 'afmco.people_and_payroll.api.leave_resumption.preview',
                args: { leave_application: frm.doc.name, resumption_date }
            }).then(({ message }) => {
                dialog.set_values({ ...message, return_type: __(message.return_type) });
                result_fields.forEach((fieldname) => dialog.set_df_property(fieldname, 'hidden', !message[fieldname]));
            });
        };
        dialog.show();
        show_days();
    }
});
