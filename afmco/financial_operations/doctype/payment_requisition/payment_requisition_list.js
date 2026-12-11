frappe.listview_settings['Payment Requisition'] = {
    add_fields: ["if_it__urgent"],

    onload: function(listview) {
        const set_sort = listview.sort_selector.set_value.bind(listview.sort_selector);
        listview.sort_selector.set_value = (sort_by, sort_order) => {
            if (sort_by === 'status_field') {
                sort_by = listview.meta.sort_field || 'modified';
                listview.sort_by = sort_by;
            }
            set_sort(sort_by, sort_order);
        };
        const on_sort_change = listview.on_sort_change.bind(listview);
        listview.on_sort_change = (sort_by, sort_order) => {
            on_sort_change(listview.sort_selector.sort_by, sort_order);
        };
        if ([listview.sort_by, listview.sort_selector.sort_by].includes('status_field')) {
            listview.sort_selector.set_value('status_field', listview.sort_order);
        }
        let btn = listview.page.add_inner_button(__('Show Archive'), function() {
            frappe.call({
                method: "toggle_archive_view",
                freeze: true,
                freeze_message: __("Updating List..."),
                callback: function(r) {
                    if (r.message) {
                        let is_shown = r.message.show_archive;

                        btn.text(is_shown ? __('Hide Archive') : __('Show Archive'));
                        btn.toggleClass('btn-warning', is_shown);
                        btn.toggleClass('btn-default', !is_shown);

                        frappe.show_alert({
                            message: is_shown ? __("Archived records displayed") : __("Archived records hidden"),
                            indicator: is_shown ? "green" : "orange"
                        });

                        listview.start = 0;
                        listview.refresh();
                    }
                }
            });
        });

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
