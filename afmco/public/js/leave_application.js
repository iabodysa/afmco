{% include "afmco/public/js/leave_application_dashboard.html" %}

frappe.ui.form.on('Leave Application', {
    setup: function(frm) {
        $(frm.wrapper).on('attachments_change', () => frm.events.toggle_signed_form_reminder(frm));
    },
    leave_type: function(frm) {
        frm.events.toggle_signed_form_reminder(frm);
        frm.events.show_leave_rules(frm);
    },
    make_dashboard: function(frm) {
        frm.events.show_leave_rules(frm);
    },
    leave_rules: function() {
        return [
            {
                title: __('Annual Leave'),
                answer: __('21 days with pay every year, rising to 30 days after five continuous years. Needs a leave balance.'),
                leave_types: ['Paid Annual Leave - 21 days', 'Annual Leave - 30 days with pay', 'Paid Annual Leave']
            },
            {
                title: __('Unpaid Leave'),
                answer: __('With company approval. Deducted from your annual balance first, then taken without pay.'),
                leave_types: ['Leave Without Pay', 'Unpaid Annual Leave']
            },
            {
                title: __('Sick Leave with Full Pay'),
                answer: __('The first 30 sick days in a year, with a medical report.'),
                leave_types: ['Sick Leave']
            },
            {
                title: __('Sick Leave with Three-Quarter Pay'),
                answer: __('The next 60 sick days.'),
                leave_types: ['Sick Leave - 60 days with 3/4 pay after 30 days']
            },
            {
                title: __('Unpaid Sick Leave'),
                answer: __('The 30 sick days after that.'),
                leave_types: ['Sick Leave - 30 days without pay after 90 days']
            },
            {
                title: __('Hajj Leave'),
                answer: __('10 to 15 days with pay including Eid al-Adha, once in your service, after two continuous years.'),
                leave_types: ['Hajj Leave']
            },
            {
                title: __('Marriage Leave'),
                answer: __('5 days with pay when you marry.'),
                leave_types: ['Marriage Leave']
            },
            {
                title: __('Newborn Leave'),
                answer: __('3 days with pay within 7 days of the birth.'),
                leave_types: ['Paternity Leave']
            },
            {
                title: __('Bereavement Leave (Spouse, Ascendants and Descendants)'),
                answer: __('5 days with pay on the death of a spouse, a parent, a grandparent, a child or a grandchild.'),
                leave_types: ['Bereavement Leave for First-Degree Relatives']
            },
            {
                title: __('Sibling Bereavement Leave'),
                answer: __('3 days with pay.'),
                leave_types: ['Bereavement Leave - Sibling']
            },
            {
                title: __('Iddah Leave'),
                answer: __("Four months and ten days with pay from the date of the husband's death."),
                leave_types: ['Iddah Leave - Muslim Widow']
            },
            {
                title: __('Widowhood Leave for Non-Muslim Women'),
                answer: __("15 days with pay from the date of the husband's death."),
                leave_types: ['Bereavement Leave - Non-Muslim Widow']
            },
            {
                title: __('Exam Leave'),
                answer: __('With pay for the exam days if the company approved your studies, and without pay for a repeated year.'),
                leave_types: ['Exam Leave']
            }
        ];
    },
    show_leave_rules: function(frm) {
        frm.dashboard.parent.find('.leave-rules').remove();
        if (frm.doc.docstatus !== 0) return;
        const cards = frm.events.leave_rules().map(({ title, answer, leave_types }) => {
            const picked = leave_types.includes(frm.doc.leave_type);
            return `<details class="border rounded-lg px-3 py-2 mb-2 ${picked ? 'border-outline-gray-4 bg-surface-gray-2' : 'border-outline-gray-1'}"${picked ? ' open' : ''}>
                <summary class="cursor-pointer text-base ${picked ? 'font-weight-bold text-ink-gray-9' : 'text-ink-gray-8'}">${title}</summary>
                <p class="text-p-base text-ink-gray-7 mt-2 mb-0">${answer}</p>
            </details>`;
        });
        const half = Math.ceil(cards.length / 2);
        const column = (part) => `<div class="col-lg-6">${part.join('')}</div>`;
        const section = $(frm.dashboard.add_section(
            `<div class="row">${column(cards.slice(0, half))}${column(cards.slice(half))}</div>
            <p class="text-sm text-ink-gray-6 mb-0">${__('The company may ask for supporting documents.')}</p>`,
            __('Leave Rules'),
            'leave-rules'
        )).closest('.leave-rules');
        const allocated = frm.dashboard.parent.find('.form-dashboard-section.custom').first();
        if (allocated.length) section.insertBefore(allocated);
        frm.dashboard.show();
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
