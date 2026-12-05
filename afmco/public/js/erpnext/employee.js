frappe.ui.form.on('Employee', {
    setup: function(frm) {
        new MutationObserver(() => merge_action_groups(frm))
            .observe(frm.page.inner_toolbar[0], { childList: true, subtree: true });
    },
    refresh: function(frm) {
        frm.page.add_menu_item(__('Download Employee Card'), function() {
            create_card_image(frm);
        });
        if (!frm.is_new() && frappe.model.can_create('Leave Allocation')) {
            frm.add_custom_button(__('Add Compensatory Leave'), () => add_compensatory_leave(frm), __('Actions'));
        }
        if (frm.doc.__onload && frm.doc.__onload.can_edit_freelancer_bank) {
            frm.add_custom_button(__('Edit Bank Details'), () => edit_freelancer_bank(frm), __('Actions'));
        }
        if (frm.doc.__onload && frm.doc.__onload.payment_hold) {
            frm.dashboard.add_indicator(__('Salary Payment Hold'), 'orange');
        }
    }
});

function edit_freelancer_bank(frm) {
    frappe.prompt(
        [
            { fieldname: 'iban', fieldtype: 'Data', label: __('IBAN'), reqd: 1, default: frm.doc.bank_ac_no },
            { fieldname: 'iban_holder_name', fieldtype: 'Data', label: __('Account Holder Name'), default: frm.doc.iban_holder_name }
        ],
        ({ iban, iban_holder_name }) => frappe.xcall('afmco.people_and_payroll.api.freelancer_bank.update_freelancer_bank', { employee: frm.doc.name, iban, iban_holder_name })
            .then(() => frm.reload_doc()),
        __('Edit Bank Details'),
        __('Save')
    );
}

function merge_action_groups(frm) {
    const dropped = [__('Shift'), __('Shift Schedule')];
    [__('Create Assignments'), __('Create')].forEach((group) => {
        frm.page.get_inner_group_button(group).find('.dropdown-menu > a').each((_, item) => {
            const label = decodeURIComponent(item.dataset.label);
            const $item = $(item).detach();
            frm.remove_custom_button(label, group);
            if (!dropped.includes(label)) {
                frm.add_custom_button(label, () => $item.trigger('click'), __('Actions'));
            }
        });
    });
}

function add_compensatory_leave(frm) {
    const dialog = new frappe.ui.Dialog({
        title: __('Add Compensatory Leave'),
        fields: [
            { fieldtype: 'Float', fieldname: 'days', label: __('Days'), reqd: 1, precision: 1 },
            { fieldtype: 'Small Text', fieldname: 'reason', label: __('Reason'), reqd: 1 },
        ],
        primary_action_label: __('Add'),
        primary_action: (values) => {
            frappe.call({
                method: 'afmco.people_and_payroll.api.compensatory_leave.add_compensatory_leave',
                args: { employee: frm.doc.name, days: values.days, reason: values.reason },
                freeze: true,
            }).then((r) => {
                dialog.hide();
                frappe.show_alert({ message: r.message, indicator: 'green' });
                frm.reload_doc();
            });
        },
    });
    dialog.show();
}

function employee_card_id(frm) {
    return frm.doc.employee_number || frm.doc.name;
}

function create_card_image(frm) {
    let canvas = document.createElement('canvas');
    let ctx = canvas.getContext('2d');

    canvas.width = 420;
    canvas.height = 660;

    ctx.fillStyle = '#F8F5EE';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    drawGeometricPattern(ctx);

    ctx.fillStyle = '#ffffff';
    roundedRect(ctx, 30, 30, 360, 600, 20);
    ctx.fill();

    ctx.fillStyle = '#ffffff';
    roundedRect(ctx, 30, 30, 360, 120, [20, 20, 0, 0]);
    ctx.fill();

    ctx.fillStyle = '#00844E';
    ctx.fillRect(30, 140, 360, 10);

    let logoImg = new Image();
    logoImg.crossOrigin = 'anonymous';
    logoImg.onload = function() {
        ctx.drawImage(logoImg, 160, 55, 100, 50);
        continueCardCreation();
    };
    logoImg.onerror = function() {
        ctx.fillStyle = '#072B1A';
        ctx.font = 'bold 24px Arial';
        ctx.textAlign = 'center';
        ctx.fillText('COMPANY', 210, 85);
        continueCardCreation();
    };
    logoImg.src = frappe.urllib.get_full_url('/assets/afmco/images/afmco-logo.png');

    function continueCardCreation() {
        let employeeImg = new Image();
        employeeImg.crossOrigin = 'anonymous';
        employeeImg.onload = function() {
            drawModernLayout(ctx, employeeImg, frm);
            saveCanvasAsAttachment(canvas, frm);
        };
        employeeImg.onerror = function() {
            drawModernLayout(ctx, null, frm);
            saveCanvasAsAttachment(canvas, frm);
        };
        employeeImg.src = frm.doc.image || frappe.urllib.get_full_url('/files/avatar.jpg');
    }
}

function drawGeometricPattern(ctx) {
    ctx.strokeStyle = '#dddddd';
    ctx.lineWidth = 1;
    ctx.globalAlpha = 0.3;

    for(let y = 0; y < 660; y += 60) {
        for(let x = 0; x < 420; x += 52) {
            let offsetX = (y / 60) % 2 === 0 ? 0 : 26;
            drawHexagon(ctx, x + offsetX, y, 25);
        }
    }
    ctx.globalAlpha = 1;
}

function drawHexagon(ctx, x, y, size) {
    ctx.beginPath();
    for(let i = 0; i < 6; i++) {
        let angle = (Math.PI / 3) * i;
        let px = x + size * Math.cos(angle);
        let py = y + size * Math.sin(angle);
        if(i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.stroke();
}

function drawModernLayout(ctx, img, frm) {
    let photoX = 210;
    let photoY = 250;
    let photoRadius = 80;

    ctx.fillStyle = '#00844E';
    ctx.beginPath();
    ctx.arc(photoX, photoY, photoRadius + 5, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(photoX, photoY, photoRadius + 2, 0, Math.PI * 2);
    ctx.fill();

    if (img) {
        ctx.save();
        ctx.beginPath();
        ctx.arc(photoX, photoY, photoRadius, 0, Math.PI * 2);
        ctx.clip();
        ctx.drawImage(img, photoX - photoRadius, photoY - photoRadius, photoRadius * 2, photoRadius * 2);
        ctx.restore();
    } else {
        ctx.fillStyle = '#dddddd';
        ctx.beginPath();
        ctx.arc(photoX, photoY, photoRadius, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#072B1A';
        ctx.font = '16px Arial';
        ctx.textAlign = 'center';
        ctx.fillText('Photo', photoX, photoY + 5);
    }

    ctx.fillStyle = '#072B1A';
    ctx.font = 'bold 28px Arial';
    ctx.textAlign = 'center';
    let name = frm.doc.employee_name || 'Employee Name';
    ctx.fillText(name.toUpperCase(), 210, 370);

    ctx.font = '20px Arial';
    ctx.fillStyle = '#00844E';
    ctx.fillText(frm.doc.designation || 'Position', 210, 400);

    ctx.strokeStyle = '#dddddd';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(60, 430);
    ctx.lineTo(360, 430);
    ctx.stroke();

    drawInfoCard(ctx, 60, 460, 'ID NUMBER', employee_card_id(frm), '#072B1A');

    ctx.fillStyle = '#072B1A';
    roundedRect(ctx, 30, 560, 360, 70, [0, 0, 20, 20]);
    ctx.fill();

    ctx.fillStyle = '#60d297';
    ctx.font = '12px Arial';
    ctx.textAlign = 'center';
    ctx.fillText('This card is property of the company', 210, 590);
    ctx.fillText('Please return if found', 210, 610);
}

function drawInfoCard(ctx, x, y, label, value, color) {
    ctx.fillStyle = '#000000';
    ctx.font = '12px Arial';
    ctx.textAlign = 'left';
    ctx.fillText(label, x, y);

    ctx.fillStyle = '#dddddd';
    roundedRect(ctx, x, y + 10, 300, 50, 8);
    ctx.fill();

    ctx.fillStyle = '#072B1A';
    ctx.font = 'bold 24px Arial';
    ctx.textAlign = 'center';
    ctx.fillText(value || 'N/A', 210, y + 40);
}

function drawQRPattern(ctx, x, y, size) {
    ctx.fillStyle = '#000000';
    let cellSize = size / 7;
    for(let i = 0; i < 7; i++) {
        for(let j = 0; j < 7; j++) {
            if(Math.random() > 0.5 || (i < 2 && j < 2) || (i > 4 && j < 2) || (i < 2 && j > 4)) {
                ctx.fillRect(x + i * cellSize, y + j * cellSize, cellSize - 1, cellSize - 1);
            }
        }
    }
}

function roundedRect(ctx, x, y, width, height, radius) {
    if (typeof radius === 'number') {
        radius = [radius, radius, radius, radius];
    }
    ctx.beginPath();
    ctx.moveTo(x + radius[0], y);
    ctx.lineTo(x + width - radius[1], y);
    ctx.quadraticCurveTo(x + width, y, x + width, y + radius[1]);
    ctx.lineTo(x + width, y + height - radius[2]);
    ctx.quadraticCurveTo(x + width, y + height, x + width - radius[2], y + height);
    ctx.lineTo(x + radius[3], y + height);
    ctx.quadraticCurveTo(x, y + height, x, y + height - radius[3]);
    ctx.lineTo(x, y + radius[0]);
    ctx.quadraticCurveTo(x, y, x + radius[0], y);
    ctx.closePath();
}

function saveCanvasAsAttachment(canvas, frm) {
    canvas.toBlob(function(blob) {
        let filename = `employee_id_card_${employee_card_id(frm)}_${new Date().getTime()}.png`;

        let formData = new FormData();
        formData.append('file', blob, filename);
        formData.append('doctype', frm.doc.doctype);
        formData.append('docname', frm.doc.name);
        formData.append('is_private', 1);

        let xhr = new XMLHttpRequest();
        xhr.open('POST', '/api/method/frappe.handler.upload_file');
        xhr.setRequestHeader('X-Frappe-CSRF-Token', frappe.csrf_token);

        xhr.onload = function() {
            if (xhr.status === 200) {
                let response = JSON.parse(xhr.responseText);
                if (response.message) {
                    frappe.msgprint(__('Employee card saved to attachments successfully'));
                    frm.reload_doc();
                }
            } else {
                frappe.msgprint(__('Error occurred while saving the card'));
            }
        };

        xhr.onerror = function() {
            frappe.msgprint(__('Error occurred while saving the card'));
        };

        xhr.send(formData);
    }, 'image/png');
}


frappe.ui.form.on('Employee', {
    refresh: function(frm) {
        if (frm.doc.status === 'Active') {
            addOpeningLeaveAllocationButton(frm);
        }

        if (frappe.user.has_role('General Manager')) {
            addEmployeeDuesButton(frm);
        }

        handleIqamaExpiredStatus(frm);
        displayIqamaExpiredAlert(frm);
    }
});


function addOpeningLeaveAllocationButton(frm) {
    frm.page.add_menu_item(__('Create Opening Leave Allocation'), function() {
        const dialog = new frappe.ui.Dialog({
            title: __('Create Opening Leave Allocation'),
            size: 'extra-large',
            fields: [{
                fieldname: 'allocations',
                fieldtype: 'Table',
                label: __('Leave Allocations'),
                reqd: 1,
                in_place_edit: true,
                data: [{
                    from_date: frm.doc.date_of_joining,
                    to_date: frappe.datetime.add_days(frappe.datetime.add_months(frm.doc.date_of_joining, 12), -1)
                }],
                fields: [
                    { fieldname: 'leave_type', fieldtype: 'Link', options: 'Leave Type', label: __('Leave Type'), in_list_view: 1, reqd: 1 },
                    { fieldname: 'from_date', fieldtype: 'Date', label: __('From Date'), in_list_view: 1, reqd: 1 },
                    { fieldname: 'to_date', fieldtype: 'Date', label: __('To Date'), in_list_view: 1, reqd: 1 },
                    { fieldname: 'new_leaves_allocated', fieldtype: 'Float', label: __('New Leaves Allocated'), in_list_view: 1, reqd: 1 },
                    { fieldname: 'carry_forward', fieldtype: 'Check', label: __('Carry Forward'), in_list_view: 1, default: 0 }
                ]
            }],
            primary_action_label: __('Create'),
            primary_action(values) {
                frappe.call({
                    method: 'afmco.people_and_payroll.api.opening_leave_allocation.create_opening_leave_allocations',
                    args: { employee: frm.doc.name, allocations: values.allocations },
                    freeze: true
                }).then(({ message: created }) => {
                    dialog.hide();
                    frappe.show_alert({ message: __('Leave Allocations created: {0}', [created.join(', ')]), indicator: 'green' });
                    frm.reload_doc();
                });
            }
        });
        dialog.show();
    });
}


function addEmployeeDuesButton(frm) {
    frm.page.add_menu_item(__('View Employee Dues', null, 'Employee'), async function() {
        const { message: dues } = await frappe.call({
            method: 'afmco.people_and_payroll.api.employee_dues.get_employee_dues',
            args: { employee: frm.doc.name }
        });
        showEmployeeDuesDialog(frm.doc, Math.round(dues.advance_balance), Math.round(dues.monthly_salary));
    });
}

function showEmployeeDuesDialog(employee, balance, netPay) {
    const escape = frappe.utils.escape_html;
    const rows = [
        [__('Employee Number', null, 'Employee'), employee.employee_number],
        [__('Employee Name', null, 'Employee'), employee.employee_name],
        [__('Nationality', null, 'Employee'), employee.nationality],
        [__('Designation', null, 'Employee'), employee.designation],
        [__('Monthly Salary', null, 'Employee'), __('{0} Saudi Riyals', [netPay], 'Employee')],
        [__('Iqama Status', null, 'Employee'), employee.iqama_expiration_date]
    ].map(([label, value]) => `<tr><th>${escape(label)}</th><td>${escape(value == null ? '' : String(value))}</td></tr>`);

    const debt = balance > 0
        ? `<div class="alert alert-warning"><strong>${escape(__('Important Notice', null, 'Employee'))}</strong>
           <div>${escape(__('The employee has an outstanding debt of {0} Saudi Riyals.', [balance], 'Employee'))}</div></div>`
        : '';

    const dialog = new frappe.ui.Dialog({
        title: __('Salary Certificate', null, 'Employee'),
        fields: [{ fieldname: 'certificate', fieldtype: 'HTML' }]
    });
    dialog.fields_dict.certificate.$wrapper.html(`
        <p>${escape(__('We, {0}, certify that the employee whose details are shown below works for us:', [employee.company], 'Employee'))}</p>
        <table class="table table-bordered">${rows.join('')}</table>
        <p class="text-muted">${escape(__("This certificate was issued at the employee's request without any liability on the company.", null, 'Employee'))}</p>
        ${debt}
    `);
    dialog.show();
}

function handleIqamaExpiredStatus(frm) {

    if (frm.doc.iqama_expired && frm.doc.status === 'Active') {
        frm.set_df_property('status', 'description', 'Expired Iqama');
        frm.set_df_property('status', 'field_style', 'color: red;');
    }
}

function displayIqamaExpiredAlert(frm) {
    if (!frm.doc.iqama_expired) return;

    let sidebar = $('ul.list-unstyled.sidebar-menu.text-muted');
    let alert_title = __('Iqama Expired', null, 'Employee');
    let alert_message = __('Please take the necessary steps to renew the Iqama to ensure compliance with residency and labor regulations.', null, 'Employee');

    if (!sidebar.find('.alert-expired-iqama').length) {
        const alert_element = createIqamaExpiredAlert(alert_title, alert_message);
        sidebar.append(alert_element);
    }
}

function createIqamaExpiredAlert(title, message) {
    return $(`
        <li class="alert-expired-iqama" style="margin-top: 15px;">
            <div style="background: linear-gradient(135deg, #fff3cd 0%, #ffeaa7 100%);
                        border: 1px solid #ffeeba;
                        border-radius: 8px;
                        padding: 16px;
                        box-shadow: 0 2px 6px rgba(255, 193, 7, 0.15);
                        cursor: pointer;
                        transition: all 0.3s ease;"
                 onmouseover="this.style.transform='translateY(-2px)'; this.style.boxShadow='0 4px 12px rgba(255, 193, 7, 0.25)'"
                 onmouseout="this.style.transform='translateY(0)'; this.style.boxShadow='0 2px 6px rgba(255, 193, 7, 0.15)'">
                <div style="display: flex;
                           align-items: start;
                           gap: 12px;">
                    <i class="fa fa-exclamation-triangle"
                       style="color: #f39c12;
                              font-size: 20px;
                              margin-top: 2px;"></i>
                    <div>
                        <strong style="font-size: 15px;
                                      color: #856404;
                                      display: block;
                                      margin-bottom: 6px;">
                            ${title}
                        </strong>
                        <p style="margin: 0;
                                 font-size: 13px;
                                 color: #6c5a0b;
                                 line-height: 1.5;">
                            ${message}
                        </p>
                    </div>
                </div>
            </div>
        </li>
    `);
}
