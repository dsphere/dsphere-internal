
export const order = {
  en: {
    // Order List
    'orderList.title': 'Order Management',
    'orderList.searchPlaceholder': 'Search projects or companies...',
    'orderList.addOrder': 'Create Order',
    'orderList.noResults': 'No orders found.',

    // Dun Payment List
    'dunList.title': 'Dun Payment / Pending Collections',
    'dunList.outstanding': 'Outstanding',
    'dunList.collect': 'Update Payment',
    'dunList.noResults': 'Great job! No pending payments found.',

    // Payment Collection Drawer
    'payment.drawer.title': 'Update Payment Collection',
    'payment.drawer.project': 'Project',
    'payment.drawer.company': 'Company',
    'payment.drawer.total': 'Total Contract Value',
    'payment.drawer.outstanding': 'Outstanding Balance',
    'payment.drawer.received': 'Total Received Amount',
    'payment.drawer.progress': 'Payment Progress',
    'payment.drawer.save': 'Update Payment Record',

    // Actions
    'order.action.renew': 'Renew',
    'order.action.upgrade': 'Upgrade',
    'order.action.preview': 'Preview',
    'order.action.download': 'Download',

    // Order Creation
    'order.create.selectCustomer': 'Select a customer...',
    'order.create.requirementPlaceholder': 'Describe the order requirements...',
    'order.create.customerRequired': 'Please select a customer to create the order.',

    // Order Form
    'order.form.title.new': 'Create New Order',
    'order.form.title.edit': 'Edit Order',
    'order.form.company': 'Company',
    'order.form.project': 'Project Name',
    'order.form.requirement': 'Requirements',
    'order.form.startDate': 'Start Date',
    'order.form.endDate': 'End Date',
    'order.form.days': 'Duration (Days)',
    'order.form.payMode': 'Payment Mode',
    'order.form.payMode.annual': 'Annual',
    'order.form.payMode.onetime': 'One Time Payment',
    'order.form.payMode.installment': 'Installment',
    'order.form.deploymentType': 'Deployment',
    'order.form.deployment.saas': 'SaaS',
    'order.form.deployment.semisaas': 'Semi-SaaS',
    'order.form.deployment.onprem': 'On-Premises',
    'order.form.orderType': 'Order Type',
    'order.type.new': 'New',
    'order.type.renew': 'Renew',
    'order.type.upgrade': 'Upgrade',
    'order.form.features': 'Product Features',
    'order.form.features.empty': 'No features configured in System Settings.',
    'order.form.userCount': 'User Count',
    'order.form.totalPrice': 'Total Price',
    'order.form.unitPrice': 'Unit Price (Auto)',
    'order.form.agreedUnitPrice': 'Agreed Unit Price (Yearly)',
    'order.form.receivedPayment': 'Received Payment',
    'order.form.save': 'Save Order',
    'order.form.cancel': 'Cancel',
    'order.form.locked': 'Locked (Contract Uploaded)',

    // Steps
    'order.step.basic': 'Basic Info',
    'order.step.quotation': 'Quotation',
    'order.step.invoice': 'Payment',
    'order.step.files': 'Files',
    'order.step.mode': 'Mode',
    'order.step.documents': 'Documents',
    'order.btn.next': 'Next',
    'order.btn.back': 'Back',
    'order.error.required': 'Please fill in required fields (Company & Project Name)',
    'order.error.quoteRequired': 'A quote must be selected to create an order.',

    // Invoice & Payment Schedule
    'order.invoice.upload': 'Upload Invoice',
    'order.invoice.replace': 'Replace Invoice',
    'order.invoice.preview': 'Preview Invoice',
    'order.invoice.view': 'View',
    'order.invoice.title': 'Invoice Preview',
    'order.schedule.title': 'Payment Schedule',
    'order.schedule.date': 'Due Date',
    'order.schedule.amount': 'Amount',
    'order.schedule.add': 'Add Schedule',
    'order.schedule.scheduled': 'Scheduled',
    'order.schedule.remaining': 'Unscheduled',
    'order.schedule.complete': 'Schedule Complete',

    // Contract
    'order.contract.upload': 'Upload Contract',
    'order.contract.replace': 'Replace Contract',
    'order.contract.preview': 'Preview Contract',
    'order.contract.view': 'View',
    'order.contract.title': 'Contract Preview',

    // License
    'order.license.title': 'License',
    'order.license.upload': 'Upload License',
    'order.license.replace': 'Replace License',
    'order.license.view': 'View',
    'order.license.preview': 'Preview License',

    'order.delete.confirm.title': 'Delete Order',
    'order.delete.confirm.message': 'Are you sure you want to delete this order? This action cannot be undone.',

    // Documents
    'order.documents.add': 'Add Document',
    'order.documents.edit': 'Edit Document',
    'order.documents.description': 'Upload or link an order document. Uploaded files are AES-encrypted.',

    // Detail page
    'order.detail.totalOrderAmount': 'Total Order Amount',
    'order.detail.totalOrderValue': 'Total Order Value',
    'order.detail.includedFeatures': 'Included Features',
    'order.detail.recipient': 'To',
    'order.detail.items': 'Items',
    'order.detail.noQuote': '-',
    'order.detail.noPayments': 'No payments scheduled.',
    'order.detail.editMode': 'Edit Mode',
    'order.detail.editQuotation': 'Edit Quotation',
    'order.detail.editPayment': 'Edit Payment',

    // Notifications
    'order.notify.updateSuccess': 'Order updated successfully',
    'order.notify.updateFailed': 'Failed to save order',
    'order.notify.deleteSuccess': 'Order deleted successfully',
    'order.notify.deleteFailed': 'Failed to delete order',
    'order.notify.createSuccess': 'Order created successfully',
    'order.notify.createFailed': 'Failed to create order',

    // Status
    'order.status.inService': 'In Service',
    'order.status.expired': 'Expired',

    // Requirements
    'requirement.title': 'Customer Requirements',
    'requirement.empty': 'No customer requirements yet',
    'requirement.addFirst': 'Add First Requirement',
    'requirement.add': 'Add Requirement',
    'requirement.edit': 'Edit',
    'requirement.delete': 'Delete',
    'requirement.create': 'Create',
    'requirement.update': 'Update',
    'requirement.cancel': 'Cancel',
    'requirement.newRequirement': 'New Requirement',
    'requirement.editRequirement': 'Edit Requirement',

    // Requirement Form
    'requirement.form.title': 'Title',
    'requirement.form.title.required': 'Title is required',
    'requirement.form.title.placeholder': 'Enter requirement title',
    'requirement.form.productLines': 'Product Lines',
    'requirement.form.productLines.placeholder': 'Select product lines...',
    'requirement.form.customers': 'Related Customers',
    'requirement.form.relatedCustomers': 'Customers',
    'requirement.form.customers.placeholder': 'Select customers for this requirement...',
    'requirement.form.priority': 'Priority',
    'requirement.form.status': 'Status',
    'requirement.form.deliveryDate': 'Expected Delivery Date',
    'requirement.form.expectedDeliveryDate': 'Due Date',
    'requirement.form.deliveryDate.placeholder': 'Select expected delivery date',
    'requirement.form.description': 'Description',
    'requirement.form.source': 'Source',

    // Source Options
    'requirement.source.salesProject': 'Sales Project',
    'requirement.source.ticket': 'Ticket',
    'requirement.source.internal': 'Internal',

    // Requirement
    'requirement.requirementField': 'Requirement',
    'requirement.requirementField.placeholder': 'Select a requirement...',
    'requirement.requirementField.noRequirements': 'No requirements available - select a project first',

    // Priority
    'requirement.priority.high': 'High',
    'requirement.priority.medium': 'Medium',
    'requirement.priority.low': 'Low',

    // Status
    'requirement.status.pending': 'Pending',
    'requirement.status.inProgress': 'In Progress',
    'requirement.status.completed': 'Completed',
    'requirement.status.cancelled': 'Cancelled',

    // Delete Confirmation
    'requirement.delete.title': 'Delete Requirement',
    'requirement.delete.message': 'Are you sure you want to delete this requirement? This action cannot be undone.',

    // Display
    'requirement.due': 'Due',
    'requirement.createdBy': 'Created by',
    'requirement.productLineHint': 'Click to select/deselect multiple product lines',
    'requirement.project': 'Project',
    'requirement.salesProject': 'Sales Project',
    'requirement.ticket': 'Ticket Requirement',
    'requirement.ticketPlaceholder': 'Ticket linking coming soon...',

    // Filters
    'requirement.filter.priority': 'Priority',
    'requirement.filter.status': 'Status',
    'requirement.filter.allPriorities': 'All Priorities',
    'requirement.filter.allStatuses': 'All Statuses',

    // Search and Results
    'requirement.search': 'Search requirements...',
    'requirement.noResults': 'No requirements found matching your filters',
    'requirement.resultsFound': 'Found {count} requirements',
    'requirement.showing': 'Showing {count} requirements',
    'requirement.totalRequirements': 'Total: {total}',

    // Empty States
    'requirement.noRequirements': 'No requirements found',
    'requirement.tryAdjustingFilters': 'Try adjusting your filters',
    'requirement.tryAdjustingSearch': 'Try a different search term',
    'requirement.requirementsFromProjects': 'Requirements from sales projects will appear here',

    // Drawer and Actions
    'requirement.selectProject': 'Select project...',
    'requirement.selectProjects': 'Select projects...',
    'requirement.selectTickets': 'Select tickets...',
    'requirement.projectRequired': 'Project is required',
    'requirement.loadError': 'Failed to load requirement',
    'requirement.saveError': 'Failed to save requirement',
    'requirement.createSuccess': 'Requirement created successfully',
    'requirement.updateSuccess': 'Requirement updated successfully',

    // Table Headers
    'table.payment': 'Payment (Received/Total)',
    'table.deployment': 'Deployment',
    'table.dates': 'Duration',
    'table.userQuantity': 'User Quantity',
    'table.remainingDays': 'Remaining Days',

    // Order Drawer - Files
    'order.files.salesContract': 'Sales Contract',
    'order.files.invoice': 'Invoice',
    'order.files.license': 'License',
    'order.files.file': 'File',
    'order.files.decryptFailed': 'Failed to decrypt file. Please ensure you have the correct encryption key configured.',
    'order.files.loadContentFailed': 'Failed to load file content.',
    'order.files.decrypting': 'Decrypting file...',
    'order.files.decryptingPleaseWait': 'Please wait while we securely decrypt your file',
    'order.files.loadingContent': 'Loading file content...',
    'order.files.previewNotAvailable': 'Preview not available',
    'order.files.cannotPreview': 'This file type cannot be previewed in the browser',

    // Order Drawer - Contract
    'order.contract.quoteSelection': 'Quote Selection',
    'order.contract.selectQuote': 'Select Quote',
    'order.contract.selectQuotePlaceholder': 'Select a quote...',
    'order.contract.noQuotesForCustomer': 'No quotes found for this customer.',
    'order.contract.items': 'Items',
    'order.contract.toRecipient': 'To: {recipient}',
    'order.contract.validUntil': 'Valid Until: {date}',
    'order.contract.includedFeatures': 'Included Features',
    'order.contract.totalOrderAmount': 'Total Order Amount',

    // Order Drawer - Invoice
    'order.invoice.noPaymentsScheduled': 'No payments scheduled.',
    'order.invoice.selectDate': 'Select date',
    'order.invoice.totalOrderValue': 'Total Order Value:',
    'order.invoice.amountExceedsBalance': 'Amount exceeds remaining balance of ¥{balance}',

    // Order Drawer - Basic Info
    'order.basicInfo.selectCompany': 'Select Company...',
    'order.basicInfo.selectProject': 'Select Project...',
    'order.basicInfo.noActiveProjects': 'This customer has no active projects. Please create one in Sales Projects.',

    // Order Detail Readonly
    'order.detail.configuration': 'Configuration',
    'order.detail.agentLevel': '{agentLevel} Agent',
    'order.detail.toRecipient': 'To:',
    'order.detail.validUntil': 'Valid Until:',
    'order.detail.na': 'N/A',
    'order.detail.loadFailed': 'Failed to load',
    'order.detail.separator': '/',
    'order.detail.dateRange': '{start} to {end}',

    // Order Drawer
    'order.drawer.loadFailed': 'Failed to load drawer data',
    'order.drawer.saving': 'Saving...',

    // Order Documents
    'order.documents.type.Quote': 'Quote',
    'order.documents.type.Invoice': 'Invoice',
    'order.documents.type.Contract': 'Contract',
    'order.documents.type.License': 'License',
    'order.documents.type.Other': 'Other',
    'order.documents.openUrl': 'Open URL',
    'order.documents.totalSize': 'Total size',
    'order.documents.document': 'document',
    'order.documents.documents': 'documents',
    'order.documents.decryptFailedDownload': 'Failed to decrypt file for download',
    'order.documents.decryptFailedPreview': 'Failed to decrypt file for preview',
    'order.documents.na': 'N/A',
    'order.documents.preview': 'Preview',
    'order.documents.remove': 'Remove',
    'order.documents.noUploadedFiles': 'No uploaded files yet',
    'order.documents.uploadedFile': 'Uploaded File',
    'order.documents.uploadedFiles': 'Uploaded Files',
    'order.documents.dragDropText': 'Drag and drop files here, or click to select',
    'order.documents.encryptingUploading': 'Encrypting and uploading file...',
  },
  zh: {
    // Order List
    'orderList.title': '订单管理',
    'orderList.searchPlaceholder': '搜索项目或公司...',
    'orderList.addOrder': '新建订单',
    'orderList.noResults': '未找到订单。',

    // Dun Payment List
    'dunList.title': '催款管理 / 待收款项',
    'dunList.outstanding': '待收金额',
    'dunList.collect': '更新收款',
    'dunList.noResults': '太棒了！没有待收款项。',

    // Payment Collection Drawer
    'payment.drawer.title': '更新收款记录',
    'payment.drawer.project': '项目名称',
    'payment.drawer.company': '客户公司',
    'payment.drawer.total': '合同总额',
    'payment.drawer.outstanding': '剩余待收',
    'payment.drawer.received': '累计已收金额',
    'payment.drawer.progress': '回款进度',
    'payment.drawer.save': '更新记录',

    // Actions
    'order.action.renew': '续费',
    'order.action.upgrade': '升级',
    'order.action.preview': '预览',
    'order.action.download': '下载',

    // Order Creation
    'order.create.selectCustomer': '选择客户...',
    'order.create.requirementPlaceholder': '描述订单需求...',
    'order.create.customerRequired': '请选择客户以创建订单。',

    // Order Form
    'order.form.title.new': '新建订单',
    'order.form.title.edit': '编辑订单',
    'order.form.company': '公司',
    'order.form.project': '项目名称',
    'order.form.requirement': '需求描述',
    'order.form.startDate': '开始日期',
    'order.form.endDate': '结束日期',
    'order.form.days': '时长 (天)',
    'order.form.payMode': '付款方式',
    'order.form.payMode.annual': '年度订阅',
    'order.form.payMode.onetime': '一次性付款',
    'order.form.payMode.installment': '分期付款',
    'order.form.deploymentType': '部署方式',
    'order.form.deployment.saas': 'SaaS',
    'order.form.deployment.semisaas': '半托管',
    'order.form.deployment.onprem': '本地部署',
    'order.form.orderType': '订单类型',
    'order.type.new': '新购',
    'order.type.renew': '续费',
    'order.type.upgrade': '升级',
    'order.form.features': '产品功能',
    'order.form.features.empty': '系统设置中未配置产品功能模块。',
    'order.form.userCount': '用户数量',
    'order.form.totalPrice': '总价',
    'order.form.unitPrice': '单价 (自动计算)',
    'order.form.agreedUnitPrice': '协议单价 (年)',
    'order.form.receivedPayment': '实收金额',
    'order.form.save': '保存订单',
    'order.form.cancel': '取消',
    'order.form.locked': '已锁定 (合同已上传)',

    // Steps
    'order.step.basic': '基本信息',
    'order.step.quotation': '报价单',
    'order.step.invoice': '付款信息',
    'order.step.files': '文件归档',
    'order.step.mode': '配置模式',
    'order.step.documents': '文档',
    'order.btn.next': '下一步',
    'order.btn.back': '上一步',
    'order.error.required': '请填写必填项（公司和项目名称）',
    'order.error.quoteRequired': '创建订单必须选择报价单。',

    // Invoice & Schedule
    'order.invoice.upload': '上传发票',
    'order.invoice.replace': '替换发票',
    'order.invoice.preview': '预览发票',
    'order.invoice.view': '查看',
    'order.invoice.title': '发票预览',
    'order.schedule.title': '付款计划',
    'order.schedule.date': '应付日期',
    'order.schedule.amount': '金额',
    'order.schedule.add': '添加计划',
    'order.schedule.scheduled': '已规划',
    'order.schedule.remaining': '未规划',
    'order.schedule.complete': '规划完成',

    // Contract
    'order.contract.upload': '上传合同',
    'order.contract.replace': '替换合同',
    'order.contract.preview': '预览合同',
    'order.contract.view': '查看',
    'order.contract.title': '合同预览',

    // License
    'order.license.title': '授权文件',
    'order.license.upload': '上传授权',
    'order.license.replace': '替换授权',
    'order.license.view': '查看',
    'order.license.preview': '预览授权',

    'order.delete.confirm.title': '删除订单',
    'order.delete.confirm.message': '您确定要删除此订单吗？此操作无法撤消。',

    // Documents
    'order.documents.add': '添加文档',
    'order.documents.edit': '编辑文档',
    'order.documents.description': '上传或关联订单文档。上传的文件将通过AES加密保护。',

    // Detail page
    'order.detail.totalOrderAmount': '订单总金额',
    'order.detail.totalOrderValue': '合同总价',
    'order.detail.includedFeatures': '包含功能',
    'order.detail.recipient': '客户',
    'order.detail.items': '项目',
    'order.detail.noQuote': '-',
    'order.detail.noPayments': '暂无付款计划。',
    'order.detail.editMode': '编辑配置',
    'order.detail.editQuotation': '编辑报价',
    'order.detail.editPayment': '编辑付款',

    // Notifications
    'order.notify.updateSuccess': '订单更新成功',
    'order.notify.updateFailed': '保存订单失败',
    'order.notify.deleteSuccess': '订单删除成功',
    'order.notify.deleteFailed': '删除订单失败',
    'order.notify.createSuccess': '订单创建成功',
    'order.notify.createFailed': '创建订单失败',

    // Status
    'order.status.inService': '服务中',
    'order.status.expired': '已过期',

    // Requirements
    'requirement.title': '客户需求',
    'requirement.empty': '暂无客户需求',
    'requirement.addFirst': '添加首个需求',
    'requirement.add': '添加需求',
    'requirement.edit': '编辑',
    'requirement.delete': '删除',
    'requirement.create': '创建',
    'requirement.update': '更新',
    'requirement.cancel': '取消',
    'requirement.newRequirement': '新建需求',
    'requirement.editRequirement': '编辑需求',

    // Requirement Form
    'requirement.form.title': '标题',
    'requirement.form.title.required': '标题为必填项',
    'requirement.form.title.placeholder': '输入需求标题',
    'requirement.form.productLines': '产品线',
    'requirement.form.productLines.placeholder': '选择产品线...',
    'requirement.form.customers': '关联客户',
    'requirement.form.relatedCustomers': '客户',
    'requirement.form.customers.placeholder': '选择此需求的关联客户...',
    'requirement.form.priority': '优先级',
    'requirement.form.status': '状态',
    'requirement.form.deliveryDate': '预期交付日期',
    'requirement.form.expectedDeliveryDate': '截止日期',
    'requirement.form.deliveryDate.placeholder': '选择预期交付日期',
    'requirement.form.description': '描述',
    'requirement.form.source': '来源',

    // Source Options
    'requirement.source.salesProject': '销售项目',
    'requirement.source.ticket': '工单',
    'requirement.source.internal': '内部',

    // Requirement
    'requirement.requirementField': '需求',
    'requirement.requirementField.placeholder': '选择需求...',
    'requirement.requirementField.noRequirements': '无可用需求 - 请先选择项目',

    // Priority
    'requirement.priority.high': '高',
    'requirement.priority.medium': '中',
    'requirement.priority.low': '低',

    // Status
    'requirement.status.pending': '待处理',
    'requirement.status.inProgress': '进行中',
    'requirement.status.completed': '已完成',
    'requirement.status.cancelled': '已取消',

    // Delete Confirmation
    'requirement.delete.title': '删除需求',
    'requirement.delete.message': '您确定要删除此需求吗？此操作无法撤消。',

    // Display
    'requirement.due': '截止',
    'requirement.createdBy': '创建人',
    'requirement.productLineHint': '点击选择/取消选择多个产品线',
    'requirement.project': '项目',
    'requirement.salesProject': '销售项目',
    'requirement.ticket': '工单需求',
    'requirement.ticketPlaceholder': '工单关联功能即将推出...',

    // Filters
    'requirement.filter.priority': '优先级',
    'requirement.filter.status': '状态',
    'requirement.filter.allPriorities': '全部优先级',
    'requirement.filter.allStatuses': '全部状态',

    // Search and Results
    'requirement.search': '搜索需求...',
    'requirement.noResults': '未找到匹配筛选条件的需求',
    'requirement.resultsFound': '找到 {count} 个需求',
    'requirement.showing': '显示 {count} 个需求',
    'requirement.totalRequirements': '总计：{total}',

    // Empty States
    'requirement.noRequirements': '未找到需求',
    'requirement.tryAdjustingFilters': '尝试调整您的筛选条件',
    'requirement.tryAdjustingSearch': '尝试使用不同的搜索词',
    'requirement.requirementsFromProjects': '来自销售项目的需求将显示在这里',

    // Drawer and Actions
    'requirement.selectProject': '选择项目...',
    'requirement.selectProjects': '选择项目...',
    'requirement.selectTickets': '选择工单...',
    'requirement.projectRequired': '项目为必填项',
    'requirement.loadError': '加载需求失败',
    'requirement.saveError': '保存需求失败',
    'requirement.createSuccess': '需求创建成功',
    'requirement.updateSuccess': '需求更新成功',

    // Table Headers
    'table.payment': '回款 (实收/总价)',
    'table.deployment': '部署',
    'table.dates': '服务期限',
    'table.userQuantity': '用户数量',
    'table.remainingDays': '剩余天数',

    // Order Drawer - Files
    'order.files.salesContract': '销售合同',
    'order.files.invoice': '发票',
    'order.files.license': '许可证',
    'order.files.file': '文件',
    'order.files.decryptFailed': '文件解密失败，请确认您配置了正确的加密密钥。',
    'order.files.loadContentFailed': '加载文件内容失败。',
    'order.files.decrypting': '正在解密文件...',
    'order.files.decryptingPleaseWait': '正在安全解密您的文件，请稍候',
    'order.files.loadingContent': '正在加载文件内容...',
    'order.files.previewNotAvailable': '预览不可用',
    'order.files.cannotPreview': '此文件类型无法在浏览器中预览',

    // Order Drawer - Contract
    'order.contract.quoteSelection': '选择报价单',
    'order.contract.selectQuote': '选择报价',
    'order.contract.selectQuotePlaceholder': '请选择报价单...',
    'order.contract.noQuotesForCustomer': '该客户没有报价单。',
    'order.contract.items': '项目明细',
    'order.contract.toRecipient': '收件人：{recipient}',
    'order.contract.validUntil': '有效期至：{date}',
    'order.contract.includedFeatures': '包含功能',
    'order.contract.totalOrderAmount': '订单总额',

    // Order Drawer - Invoice
    'order.invoice.noPaymentsScheduled': '暂无付款计划。',
    'order.invoice.selectDate': '选择日期',
    'order.invoice.totalOrderValue': '订单总价值：',
    'order.invoice.amountExceedsBalance': '金额超出剩余余额 ¥{balance}',

    // Order Drawer - Basic Info
    'order.basicInfo.selectCompany': '选择公司...',
    'order.basicInfo.selectProject': '选择项目...',
    'order.basicInfo.noActiveProjects': '该客户没有活跃项目。请在销售项目中创建一个。',

    // Order Detail Readonly
    'order.detail.configuration': '配置',
    'order.detail.agentLevel': '{agentLevel} 代理商',
    'order.detail.toRecipient': '收件人：',
    'order.detail.validUntil': '有效期至：',
    'order.detail.na': 'N/A',
    'order.detail.loadFailed': '加载失败',
    'order.detail.separator': '/',
    'order.detail.dateRange': '{start} 至 {end}',

    // Order Drawer
    'order.drawer.loadFailed': '加载抽屉数据失败',
    'order.drawer.saving': '保存中...',

    // Order Documents
    'order.documents.type.Quote': '报价',
    'order.documents.type.Invoice': '发票',
    'order.documents.type.Contract': '合同',
    'order.documents.type.License': '授权',
    'order.documents.type.Other': '其他',
    'order.documents.openUrl': '打开链接',
    'order.documents.totalSize': '总大小',
    'order.documents.document': '文档',
    'order.documents.documents': '文档',
    'order.documents.decryptFailedDownload': '文件解密失败，无法下载',
    'order.documents.decryptFailedPreview': '文件解密失败，无法预览',
    'order.documents.na': 'N/A',
    'order.documents.preview': '预览',
    'order.documents.remove': '删除',
    'order.documents.noUploadedFiles': '暂无上传文件',
    'order.documents.uploadedFile': '已上传文件',
    'order.documents.uploadedFiles': '已上传文件',
    'order.documents.dragDropText': '拖放文件到此处，或点击选择',
    'order.documents.encryptingUploading': '正在加密并上传文件...',
  },
};
