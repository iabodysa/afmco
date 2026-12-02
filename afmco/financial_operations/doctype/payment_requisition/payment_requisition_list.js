frappe.listview_settings['Payment Requisition'] = {
    add_fields: ["if_it__urgent"],

    onload: function(listview) {
        // Add button using official Frappe Page API
        let btn = listview.page.add_inner_button(__('Show Archive'), function() {
            frappe.call({
                method: "toggle_archive_view",
                freeze: true,
                freeze_message: __("Updating List..."),
                callback: function(r) {
                    if (r.message) {
                        let is_shown = r.message.show_archive;

                        // Toggle button text and standard Frappe UI classes
                        btn.text(is_shown ? __('Hide Archive') : __('Show Archive'));
                        btn.toggleClass('btn-warning', is_shown);
                        btn.toggleClass('btn-default', !is_shown);

                        // Official Frappe alert toast
                        frappe.show_alert({
                            message: is_shown ? __("Archived records displayed") : __("Archived records hidden"),
                            indicator: is_shown ? "green" : "orange"
                        });

                        // Standard Frappe ListView reset and refresh
                        listview.start = 0;
                        listview.refresh();
                    }
                }
            });
        });

        // Set default style class
        btn.addClass('btn-default');

        if (frappe.user.has_role('Accountant')) {
            listview.page.add_inner_button(__('Export All Requisitions to Excel'), function() {
                open_url_post('/api/method/frappe.core.doctype.data_export.exporter.export_data', {
                    doctype: 'Payment Requisition',
                    with_data: 1,
                    all_doctypes: 0,
                    file_type: 'Excel',
                    export_without_column_meta: true,
                    filters: '{}'
                });
            });
        }
    },

    formatters: {
        if_it__urgent(value) {
            return value ? `<span class="indicator-pill red">${__('Urgent')}</span>` : '';
        },
        remark(value, df) {
            const text = frappe.utils.escape_html(
                (value || '')
                    .replace(/[-—–_=](?:[ \t]*[-—–_=]){2,}/g, ' ')
                    .split('\n')
                    .map((line) => line.replace(/\s+/g, ' ').trim())
                    .filter(Boolean)
                    .join('\n')
            );
            return `<span class="ellipsis" title="${__(df.label)}: ${text}"><span class="ellipsis">${text}</span></span>`;
        }
    }
};
