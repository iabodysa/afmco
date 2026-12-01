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
        const is_late = (doc) => frappe.datetime.get_diff(doc.resumption_date, frm.doc.to_date) > 1;
        const dialog = new frappe.ui.Dialog({
            title: __('Rejoin After Leave', null, 'Leave Application'),
            fields: [
                {
                    fieldname: 'resumption_date', fieldtype: 'Date', label: __('Resumption Date'),
                    reqd: 1, default: frappe.datetime.get_today()
                },
                {
                    fieldname: 'late_treatment', fieldtype: 'Select', label: __('Late Days Treatment'),
                    options: [
                        { label: '', value: '' },
                        { label: __('Absent'), value: 'Absent' },
                        { label: __('Leave Without Pay'), value: 'Leave Without Pay' }
                    ],
                    depends_on: is_late, mandatory_depends_on: is_late
                }
            ],
            primary_action_label: __('Save'),
            primary_action: (values) => frappe.call({
                method: 'afmco.people_and_payroll.api.leave_resumption.create',
                args: { leave_application: frm.doc.name, ...values },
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
        dialog.show();
    }
});