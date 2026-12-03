frappe.listview_settings['Employee'] = {
    get_indicator: function(doc) {
        if (doc.iqama_expired == 1 && doc.status === 'Active') {
            return [__('Active'), 'orange', 'iqama_expired,=,1'];
        }
        return null;
    }
};