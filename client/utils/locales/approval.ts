export const approval = {
  en: {
    // ── Page header ──────────────────────────────────────────────────────────
    'approvalCenter.title': 'Approval Center',
    'approvalCenter.subtitle': 'All workflow records requiring approvals.',
    'approvalCenter.searchPlaceholder': 'Search by type, creator, status',

    // ── Tabs ─────────────────────────────────────────────────────────────────
    'approvalCenter.tab.tasks': 'My Tasks',
    'approvalCenter.tab.myApplications': 'My Applications',
    'approvalCenter.tab.history': 'History',
    'approvalCenter.tab.handled': 'Handled',
    'approvalCenter.tab.definitions': 'Flow Definitions',

    // ── Empty states ─────────────────────────────────────────────────────────
    'approvalCenter.empty': 'No workflow records found.',
    'approvalCenter.emptyHistory': 'No history records found.',
    'approvalCenter.emptyHandled': 'No participated workflows.',
    'approvalCenter.emptyMyApplications': 'No pending applications.',

    // ── Table columns ─────────────────────────────────────────────────────────
    'approvalCenter.column.workflowType': 'Workflow Type',
    'approvalCenter.column.description': 'Description',
    'approvalCenter.column.createdDate': 'Created Date',
    'approvalCenter.column.lastUpdated': 'Last Updated',
    'approvalCenter.column.pendingDate': 'Pending Date',
    'approvalCenter.column.creator': 'Creator',
    'approvalCenter.column.status': 'Status',
    'approvalCenter.amountAnnotation': 'Amount',
    'approvalCenter.download.pdf': 'PDF',
    'approvalCenter.download.success': 'PDF downloaded',
    'approvalCenter.download.failed': 'Failed to download PDF',
    'approvalCenter.download.invalidId': 'Missing report id',

    // ── Status labels ─────────────────────────────────────────────────────────
    'approvalCenter.status.pending': 'Pending',
    'approvalCenter.status.approved': 'Approved',
    'approvalCenter.status.rejected': 'Rejected',
    'approvalCenter.status.cancelled': 'Cancelled',
    'approvalCenter.status.withdraw': 'Withdrawn',
    'approvalCenter.status.running': 'In Progress',
    'approvalCenter.status.completed': 'Completed',

    // ── Workflow type labels ──────────────────────────────────────────────────
    'approvalCenter.workflowType.leave': 'Leave',
    'approvalCenter.workflowType.payment': 'Payment',
    'approvalCenter.workflowType.expense': 'Expense',
    'approvalCenter.workflowType.sick': 'Sick Leave',

    // ── Client entry labels ───────────────────────────────────────────────────
    'approvalCenter.clientEntry.leave_form': 'Leave Form',
    'approvalCenter.clientEntry.expense_form': 'Expense Form',
    'approvalCenter.clientEntry.payment_form': 'Payment Form',
    'approvalCenter.clientEntry.loan_advance_form': 'Loan Advance Form',

    // ── Drawer – header ───────────────────────────────────────────────────────
    'approvalCenter.drawer.title': 'Workflow Detail',
    'approvalCenter.drawer.stepsHeading': 'Approval Progress',

    // ── Drawer – sections ─────────────────────────────────────────────────────
    'approvalCenter.drawer.section.summary': 'Summary',
    'approvalCenter.drawer.section.detail': 'Approval Content',
    'approvalCenter.drawer.section.auditLog': 'Approval Audit Log',

    // ── Drawer – workflow nodes ───────────────────────────────────────────────
    'approvalCenter.drawer.node.submitted': 'Submitted',
    'approvalCenter.drawer.node.review': 'Review',
    'approvalCenter.drawer.node.final': 'Final',

    // ── Drawer – expense fields ───────────────────────────────────────────────
    'approvalCenter.drawer.expense.title': 'Title',
    'approvalCenter.drawer.expense.totalAmount': 'Total Amount',
    'approvalCenter.drawer.expense.approvalStage': 'Approval Stage',
    'approvalCenter.drawer.expense.description': 'Description',
    'approvalCenter.drawer.expense.rejectionReason': 'Rejection Reason',

    // ── Drawer – leave fields ─────────────────────────────────────────────────
    'approvalCenter.drawer.leave.leaveType': 'Leave Type',
    'approvalCenter.drawer.leave.appliedDays': 'Applied Days',
    'approvalCenter.drawer.leave.startDate': 'Start Date',
    'approvalCenter.drawer.leave.endDate': 'End Date',
    'approvalCenter.drawer.leave.reason': 'Reason',
    'approvalCenter.drawer.leave.reviewer': 'Reviewer',
    'approvalCenter.drawer.leave.reviewComment': 'Review Comment',

    // ── Drawer – generic payment fields (not entity-specific) ─────────────────
    'approvalCenter.drawer.payment.item': 'Payment Item',
    'approvalCenter.drawer.payment.type': 'Payment Type',
    'approvalCenter.drawer.payment.quantity': 'Quantity',
    'approvalCenter.drawer.payment.amount': 'Amount',
    'approvalCenter.drawer.payment.description': 'Description',
    'approvalCenter.drawer.payment.notes': 'Notes',

    // ── Audit log ─────────────────────────────────────────────────────────────
    'approvalCenter.audit.entry': 'Entry',

    // ── Toast messages ────────────────────────────────────────────────────────
    'approvalCenter.action.applied': 'Action applied',
    'approvalCenter.action.failed': 'Failed',

    // ── Flow definitions tab – heading & meta ─────────────────────────────────
    'approvalCenter.definitions.heading': 'Flow Definitions',
    'approvalCenter.definitions.subtitle':
      'Visual BPM workflow definitions with versioning and validation.',
    'approvalCenter.definitions.drawerSubtitle': 'Approval flow definition',
    'approvalCenter.definitions.empty': 'No flow definitions yet',
    'approvalCenter.definitions.emptyHint': 'Create your first BPM flow definition to get started.',
    'approvalCenter.definitions.loadFailed': 'Failed to load flow definitions',
    'approvalCenter.definitions.versionsLoadFailed': 'Failed to load versions',
    'approvalCenter.definitions.detail': 'Detail',
    'approvalCenter.definitions.versions': 'History',
    'approvalCenter.definitions.modulesLoadFailed': 'Failed to load workflow modules',
    'approvalCenter.definitions.modulesEmpty': 'No approval workflow modules available.',
    'approvalCenter.definitions.moduleField': 'Module',
    'approvalCenter.definitions.modulePlaceholder': 'Select module',
    'approvalCenter.definitions.tab.flow': 'Flow',
    'approvalCenter.definitions.tab.versions': 'Version history',
    'approvalCenter.definitions.statusPublished': 'Published',
    'approvalCenter.definitions.statusDraft': 'Draft',

    // ── Flow definitions tab – main table columns ─────────────────────────────
    'approvalCenter.definitions.column.name': 'Name',
    'approvalCenter.definitions.column.flowKey': 'Flow Key',
    'approvalCenter.definitions.column.module': 'Module',
    'approvalCenter.definitions.column.description': 'Description',
    'approvalCenter.definitions.column.status': 'Status',
    'approvalCenter.definitions.column.domain': 'Domain',
    'approvalCenter.definitions.column.version': 'Version',
    'approvalCenter.definitions.column.publishedBy': 'Published By',
    'approvalCenter.definitions.column.updated': 'Updated',

    // ── Flow definitions tab – versions drawer ────────────────────────────────
    'approvalCenter.definitions.versionsSubtitle': 'Read-only list of saved versions',
    'approvalCenter.definitions.versionsEmpty': 'No versions found.',
    'approvalCenter.definitions.versionsYes': 'Yes',
    'approvalCenter.definitions.versionsNo': 'No',

    // ── Flow definitions tab – versions table columns ─────────────────────────
    'approvalCenter.definitions.versionsCol.version': 'Version',
    'approvalCenter.definitions.versionsCol.active': 'Active',
    'approvalCenter.definitions.versionsCol.created': 'Created',
    'approvalCenter.definitions.versionsCol.publishedBy': 'Published By',
    'approvalCenter.definitions.versionsCol.updated': 'Updated',

    // ── Flow definitions tab – step diff ──────────────────────────────────────
    'approvalCenter.definitions.stepsDiffTitle': 'Compare Step JSON',
    'approvalCenter.definitions.stepsDiffLeft': 'Left Version',
    'approvalCenter.definitions.stepsDiffRight': 'Right Version',
    'approvalCenter.definitions.stepsDiffTable': 'Line-by-line (same line number)',

    // ── Flow definitions tab – domain labels ──────────────────────────────────
    'approvalCenter.definitions.domain.leave': 'Leave',
    'approvalCenter.definitions.domain.sick_leave': 'Sick Leave',
    'approvalCenter.definitions.domain.expense': 'Expense',
    'approvalCenter.definitions.domain.payment': 'Payment',
    'approvalCenter.definitions.domain.loan_advance': 'Loan Advance',
    'approvalCenter.definitions.module.expense_claim': 'Expense Claim',
    'approvalCenter.definitions.module.expense_report': 'Expense Claim',
    'approvalCenter.definitions.module.employee_loan_advance': 'Employee Loan Advance',
    'approvalCenter.definitions.module.leave_request': 'Leave Request',
    'approvalCenter.definitions.module.sick_leave_request': 'Sick Leave Request',

    // ── Flow definitions tab – new definition buttons ───────────────────────────
    'approvalCenter.definitions.newFlowDefinition': 'New Flow Definition',
    'approvalCenter.definitions.newBpmDefinition': 'New BPM Flow',
    'approvalCenter.definitions.designInBpm': 'Design in BPM Editor',
    'approvalCenter.definitions.editDrawerTitle': 'Edit Approval Flow',
    'approvalCenter.definitions.deleted': 'Flow definition deleted.',
    'approvalCenter.definitions.deleteFailed': 'Failed to delete flow definition',
    'approvalCenter.definitions.deleteTitle': 'Delete Flow Definition',
    'approvalCenter.definitions.deleteConfirm': 'Delete this flow definition? This action cannot be undone.',
    'approvalCenter.definitions.column.createdBy': 'Created By',

    // ── BPM Designer – page ─────────────────────────────────────────────────────
    'bpmDesigner.newTitle': 'New Flow Definition',
    'bpmDesigner.subtitle': 'BPM Designer',
    'bpmDesigner.flowKeyRequired': 'Flow key is required',
    'bpmDesigner.created': 'Definition created',
    'bpmDesigner.saved': 'Changes saved',
    'bpmDesigner.fixErrorsBeforePublish': 'Fix validation errors before publishing',
    'bpmDesigner.published': 'Version published successfully',
    'bpmDesigner.unsavedChangesConfirm': 'You have unsaved changes. Are you sure you want to leave?',
    'bpmDesigner.delete': 'Delete',
    'bpmDesigner.deleteConfirm': 'Are you sure you want to delete this definition? This action cannot be undone.',
    'bpmDesigner.deleted': 'Definition deleted successfully',
    'bpmDesigner.deleteFailed': 'Failed to delete definition',
    'bpmDesigner.versions': 'Versions',
    'bpmDesigner.simulate': 'Simulate',
    'bpmDesigner.publish': 'Publish',
    'bpmDesigner.properties': 'Properties',
    'bpmDesigner.validation': 'Validation',
    'bpmDesigner.simulation': 'Simulation',

    // ── BPM Designer – node palette ─────────────────────────────────────────────
    'bpmDesigner.palette.title': 'Node Types',
    'bpmDesigner.palette.control': 'Control Flow',
    'bpmDesigner.palette.tasks': 'Tasks',
    'bpmDesigner.palette.gateways': 'Gateways',
    'bpmDesigner.palette.events': 'Events',
    'bpmDesigner.palette.hint': 'Drag nodes to the canvas to add them to your flow.',
    'bpmDesigner.node.start': 'Start',
    'bpmDesigner.node.end': 'End',
    'bpmDesigner.node.userTask': 'User Task',
    'bpmDesigner.node.roleTask': 'Role Task',
    'bpmDesigner.node.supervisorTask': 'Supervisor Chain',
    'bpmDesigner.node.delegateTask': 'Delegate',
    'bpmDesigner.node.exclusiveGateway': 'Exclusive (XOR)',
    'bpmDesigner.node.parallelGateway': 'Parallel (AND)',
    'bpmDesigner.node.inclusiveGateway': 'Inclusive (OR)',
    'bpmDesigner.node.timerEvent': 'Timer',
    'bpmDesigner.node.escalationEvent': 'Escalation',
    'bpmDesigner.node.reworkLoop': 'Rework Loop',

    // ── BPM Designer – canvas ───────────────────────────────────────────────────
    'bpmDesigner.canvas.empty': 'Start building your flow',
    'bpmDesigner.canvas.emptyHint': 'Drag nodes from the palette on the left',
    'bpmDesigner.canvas.connecting': 'Click target node to connect, ESC to cancel',

    // ── BPM Designer – properties panel ─────────────────────────────────────────
    'bpmDesigner.properties.flowTitle': 'Flow Properties',
    'bpmDesigner.properties.flowKey': 'Flow Key',
    'bpmDesigner.properties.name': 'Name',
    'bpmDesigner.properties.namePlaceholder': 'Flow display name',
    'bpmDesigner.properties.description': 'Description',
    'bpmDesigner.properties.descriptionPlaceholder': 'Optional description',
    'bpmDesigner.properties.hint': 'Select a node or edge to edit its properties.',
    'bpmDesigner.properties.nodeTitle': 'Node Properties',
    'bpmDesigner.properties.nodeId': 'Node ID',
    'bpmDesigner.properties.nodeType': 'Type',
    'bpmDesigner.properties.nodeLabel': 'Label',
    'bpmDesigner.properties.assigneeUserId': 'Assignee Users',
    'bpmDesigner.properties.assigneeRole': 'Assignee Role',
    'bpmDesigner.properties.selectAssignees': 'Select assignees...',
    'bpmDesigner.properties.selectRole': 'Select a role...',
    'bpmDesigner.properties.module': 'Module',
    'bpmDesigner.properties.selectModule': 'Select module...',
    'bpmDesigner.properties.moduleHint': 'The module this flow definition applies to',
    'bpmDesigner.properties.alreadyInUse': '(already in use)',
    'bpmDesigner.properties.maxDepth': 'Max Chain Depth',
    'bpmDesigner.properties.joinBehavior': 'Join Behavior',
    'bpmDesigner.properties.waitAll': 'Wait for All',
    'bpmDesigner.properties.waitOne': 'Wait for One',
    'bpmDesigner.properties.waitN': 'Wait for N',
    'bpmDesigner.properties.timerType': 'Timer Type',
    'bpmDesigner.properties.duration': 'Duration',
    'bpmDesigner.properties.date': 'Date',
    'bpmDesigner.properties.durationMs': 'Duration (ms)',
    'bpmDesigner.properties.resultStatus': 'Result Status',
    'bpmDesigner.properties.approved': 'Approved',
    'bpmDesigner.properties.rejected': 'Rejected',
    'bpmDesigner.properties.cancelled': 'Cancelled',
    'bpmDesigner.properties.edgeTitle': 'Edge Properties',
    'bpmDesigner.properties.edgeId': 'Edge ID',
    'bpmDesigner.properties.edgeType': 'Type',
    'bpmDesigner.properties.edgeLabel': 'Label',
    'bpmDesigner.properties.sequence': 'Sequence',
    'bpmDesigner.properties.conditional': 'Conditional',
    'bpmDesigner.properties.default': 'Default',

    // ── BPM Designer – validation panel ─────────────────────────────────────────
    'bpmDesigner.validation.noData': 'No validation data yet',
    'bpmDesigner.validation.noDataHint': 'Add nodes to your flow to see validation',
    'bpmDesigner.validation.valid': 'Flow definition is valid',
    'bpmDesigner.validation.invalid': 'Flow definition has errors',
    'bpmDesigner.validation.errors': 'Errors',
    'bpmDesigner.validation.warnings': 'Warnings',
    'bpmDesigner.validation.allClear': 'All checks passed',

    // ── BPM Designer – simulation panel ─────────────────────────────────────────
    'bpmDesigner.simulation.noData': 'No simulation run yet',
    'bpmDesigner.simulation.noDataHint': 'Click the Simulate button to preview execution path',
    'bpmDesigner.simulation.run': 'Run Simulation',
    'bpmDesigner.simulation.success': 'Simulation reached end node',
    'bpmDesigner.simulation.failed': 'Simulation did not reach end',
    'bpmDesigner.simulation.nodes': 'Nodes',
    'bpmDesigner.simulation.edges': 'Edges',
    'bpmDesigner.simulation.steps': 'Steps',
    'bpmDesigner.simulation.path': 'Execution Path',
    'bpmDesigner.simulation.runAgain': 'Run Again',

    // ── BPM Designer – version history drawer ───────────────────────────────────
    'bpmDesigner.versions.title': 'Version History',
    'bpmDesigner.versions.loadConfirm': 'Load this version? Unsaved changes will be replaced.',
    'bpmDesigner.versions.empty': 'No published versions yet',
    'bpmDesigner.versions.emptyHint': 'Save and publish your flow to create versions',
    'bpmDesigner.versions.active': 'Active',
    'bpmDesigner.versions.publishedBy': 'Published by',
    'bpmDesigner.versions.created': 'Created',
    'bpmDesigner.versions.load': 'Load',
  },

  zh: {
    // ── Page header ──────────────────────────────────────────────────────────
    'approvalCenter.title': '审批中心',
    'approvalCenter.subtitle': '所有需要审批的工作流程记录。',
    'approvalCenter.searchPlaceholder': '按类型、发起人、状态搜索',

    // ── Tabs ─────────────────────────────────────────────────────────────────
    'approvalCenter.tab.tasks': '待办',
    'approvalCenter.tab.myApplications': '我的申请',
    'approvalCenter.tab.history': '历史',
    'approvalCenter.tab.handled': '已处理',
    'approvalCenter.tab.definitions': '流程定义',

    // ── Empty states ─────────────────────────────────────────────────────────
    'approvalCenter.empty': '未找到工作流程记录。',
    'approvalCenter.emptyHistory': '未找到历史记录。',
    'approvalCenter.emptyHandled': '暂无已处理的工作流。',
    'approvalCenter.emptyMyApplications': '暂无申请记录。',

    // ── Table columns ─────────────────────────────────────────────────────────
    'approvalCenter.column.workflowType': '类型',
    'approvalCenter.column.description': '描述',
    'approvalCenter.column.createdDate': '创建时间',
    'approvalCenter.column.lastUpdated': '最后更新',
    'approvalCenter.column.pendingDate': '待审时间',
    'approvalCenter.column.creator': '发起人',
    'approvalCenter.column.status': '状态',
    'approvalCenter.amountAnnotation': '金额',
    'approvalCenter.download.pdf': 'PDF',
    'approvalCenter.download.success': 'PDF 下载成功',
    'approvalCenter.download.failed': 'PDF 下载失败',
    'approvalCenter.download.invalidId': '缺少报销单ID',

    // ── Status labels ─────────────────────────────────────────────────────────
    'approvalCenter.status.pending': '待审批',
    'approvalCenter.status.approved': '已通过',
    'approvalCenter.status.rejected': '已拒绝',
    'approvalCenter.status.cancelled': '已取消',
    'approvalCenter.status.withdraw': '已撤回',
    'approvalCenter.status.running': '审批中',
    'approvalCenter.status.completed': '已完成',

    // ── Workflow type labels ──────────────────────────────────────────────────
    'approvalCenter.workflowType.leave': '请假',
    'approvalCenter.workflowType.payment': '付款',
    'approvalCenter.workflowType.expense': '报销',
    'approvalCenter.workflowType.sick': '病假',

    // ── Client entry labels ───────────────────────────────────────────────────
    'approvalCenter.clientEntry.leave_form': '请假申请',
    'approvalCenter.clientEntry.expense_form': '报销申请',
    'approvalCenter.clientEntry.payment_form': '付款申请',
    'approvalCenter.clientEntry.loan_advance_form': '借款申请',

    // ── Drawer – header ───────────────────────────────────────────────────────
    'approvalCenter.drawer.title': '工作流详情',
    'approvalCenter.drawer.stepsHeading': '审批进度',

    // ── Drawer – sections ─────────────────────────────────────────────────────
    'approvalCenter.drawer.section.summary': '基本信息',
    'approvalCenter.drawer.section.detail': '审批内容',
    'approvalCenter.drawer.section.auditLog': '审批记录',

    // ── Drawer – workflow nodes ───────────────────────────────────────────────
    'approvalCenter.drawer.node.submitted': '已提交',
    'approvalCenter.drawer.node.review': '审核',
    'approvalCenter.drawer.node.final': '终审',

    // ── Drawer – expense fields ───────────────────────────────────────────────
    'approvalCenter.drawer.expense.title': '标题',
    'approvalCenter.drawer.expense.totalAmount': '总金额',
    'approvalCenter.drawer.expense.approvalStage': '审批阶段',
    'approvalCenter.drawer.expense.description': '备注',
    'approvalCenter.drawer.expense.rejectionReason': '拒绝原因',

    // ── Drawer – leave fields ─────────────────────────────────────────────────
    'approvalCenter.drawer.leave.leaveType': '假期类型',
    'approvalCenter.drawer.leave.appliedDays': '申请天数',
    'approvalCenter.drawer.leave.startDate': '开始日期',
    'approvalCenter.drawer.leave.endDate': '结束日期',
    'approvalCenter.drawer.leave.reason': '原因',
    'approvalCenter.drawer.leave.reviewer': '审批人',
    'approvalCenter.drawer.leave.reviewComment': '审批意见',

    // ── Drawer – generic payment fields (not entity-specific) ─────────────────
    'approvalCenter.drawer.payment.item': '付款项目',
    'approvalCenter.drawer.payment.type': '付款类型',
    'approvalCenter.drawer.payment.quantity': '数量',
    'approvalCenter.drawer.payment.amount': '金额',
    'approvalCenter.drawer.payment.description': '说明',
    'approvalCenter.drawer.payment.notes': '备注',

    // ── Audit log ─────────────────────────────────────────────────────────────
    'approvalCenter.audit.entry': '来源入口',

    // ── Toast messages ────────────────────────────────────────────────────────
    'approvalCenter.action.applied': '操作成功',
    'approvalCenter.action.failed': '操作失败',

    // ── Flow definitions tab – heading & meta ─────────────────────────────────
    'approvalCenter.definitions.heading': '流程定义',
    'approvalCenter.definitions.subtitle': '可视化 BPM 工作流定义，支持版本控制与验证。',
    'approvalCenter.definitions.drawerSubtitle': '审批流程定义',
    'approvalCenter.definitions.empty': '暂无流程定义',
    'approvalCenter.definitions.emptyHint': '创建您的第一个 BPM 流程定义以开始使用。',
    'approvalCenter.definitions.loadFailed': '加载流程定义失败',
    'approvalCenter.definitions.versionsLoadFailed': '加载版本列表失败',
    'approvalCenter.definitions.detail': '详情',
    'approvalCenter.definitions.versions': '版本历史',
    'approvalCenter.definitions.modulesLoadFailed': '加载流程模块失败',
    'approvalCenter.definitions.modulesEmpty': '暂无可用审批流程模块。',
    'approvalCenter.definitions.moduleField': '模块',
    'approvalCenter.definitions.modulePlaceholder': '请选择模块',
    'approvalCenter.definitions.tab.flow': '流程',
    'approvalCenter.definitions.tab.versions': '版本历史',
    'approvalCenter.definitions.statusPublished': '已发布',
    'approvalCenter.definitions.statusDraft': '草稿',

    // ── Flow definitions tab – main table columns ─────────────────────────────
    'approvalCenter.definitions.column.name': '名称',
    'approvalCenter.definitions.column.flowKey': '流程标识',
    'approvalCenter.definitions.column.module': '模块',
    'approvalCenter.definitions.column.description': '描述',
    'approvalCenter.definitions.column.status': '状态',
    'approvalCenter.definitions.column.domain': '所属模块',
    'approvalCenter.definitions.column.version': '版本',
    'approvalCenter.definitions.column.publishedBy': '发布人',
    'approvalCenter.definitions.column.updated': '更新时间',

    // ── Flow definitions tab – versions drawer ────────────────────────────────
    'approvalCenter.definitions.versionsSubtitle': '已保存版本（只读）',
    'approvalCenter.definitions.versionsEmpty': '暂无版本记录。',
    'approvalCenter.definitions.versionsYes': '是',
    'approvalCenter.definitions.versionsNo': '否',

    // ── Flow definitions tab – versions table columns ─────────────────────────
    'approvalCenter.definitions.versionsCol.version': '版本号',
    'approvalCenter.definitions.versionsCol.active': '当前激活',
    'approvalCenter.definitions.versionsCol.created': '创建时间',
    'approvalCenter.definitions.versionsCol.publishedBy': '发布人',
    'approvalCenter.definitions.versionsCol.updated': '更新时间',

    // ── Flow definitions tab – step diff ──────────────────────────────────────
    'approvalCenter.definitions.stepsDiffTitle': '对比步骤配置',
    'approvalCenter.definitions.stepsDiffLeft': '左侧版本',
    'approvalCenter.definitions.stepsDiffRight': '右侧版本',
    'approvalCenter.definitions.stepsDiffTable': '逐行对比（相同行号）',

    // ── Flow definitions tab – domain labels ──────────────────────────────────
    'approvalCenter.definitions.domain.leave': '请假',
    'approvalCenter.definitions.domain.sick_leave': '病假',
    'approvalCenter.definitions.domain.expense': '报销',
    'approvalCenter.definitions.domain.payment': '付款',
    'approvalCenter.definitions.domain.loan_advance': '借款',
    'approvalCenter.definitions.module.expense_claim': '报销申请',
    'approvalCenter.definitions.module.expense_report': '报销申请',
    'approvalCenter.definitions.module.employee_loan_advance': '借款申请',
    'approvalCenter.definitions.module.leave_request': '请假申请',
    'approvalCenter.definitions.module.sick_leave_request': '病假申请',

    // ── Flow definitions tab – new definition buttons ───────────────────────────
    'approvalCenter.definitions.newFlowDefinition': '新建流程定义',
    'approvalCenter.definitions.newBpmDefinition': '新建 BPM 流程',
    'approvalCenter.definitions.designInBpm': '在 BPM 编辑器中设计',
    'approvalCenter.definitions.editDrawerTitle': '编辑审批流程',
    'approvalCenter.definitions.deleted': '流程定义已删除。',
    'approvalCenter.definitions.deleteFailed': '删除流程定义失败',
    'approvalCenter.definitions.deleteTitle': '删除流程定义',
    'approvalCenter.definitions.deleteConfirm': '确定删除此流程定义？此操作无法撤销。',
    'approvalCenter.definitions.column.createdBy': '创建人',

    // ── BPM Designer – page ─────────────────────────────────────────────────────
    'bpmDesigner.newTitle': '新建流程定义',
    'bpmDesigner.subtitle': 'BPM 设计器',
    'bpmDesigner.flowKeyRequired': '流程标识不能为空',
    'bpmDesigner.created': '流程定义已创建',
    'bpmDesigner.saved': '更改已保存',
    'bpmDesigner.fixErrorsBeforePublish': '请先修复验证错误再发布',
    'bpmDesigner.published': '版本发布成功',
    'bpmDesigner.unsavedChangesConfirm': '有未保存的更改，确定要离开吗？',
    'bpmDesigner.delete': '删除',
    'bpmDesigner.deleteConfirm': '确定删除此流程定义吗？此操作无法撤销。',
    'bpmDesigner.deleted': '流程定义已删除',
    'bpmDesigner.deleteFailed': '删除流程定义失败',
    'bpmDesigner.versions': '版本',
    'bpmDesigner.simulate': '模拟',
    'bpmDesigner.publish': '发布',
    'bpmDesigner.properties': '属性',
    'bpmDesigner.validation': '验证',
    'bpmDesigner.simulation': '模拟',

    // ── BPM Designer – node palette ─────────────────────────────────────────────
    'bpmDesigner.palette.title': '节点类型',
    'bpmDesigner.palette.control': '控制流',
    'bpmDesigner.palette.tasks': '任务',
    'bpmDesigner.palette.gateways': '网关',
    'bpmDesigner.palette.events': '事件',
    'bpmDesigner.palette.hint': '拖拽节点到画布以添加到流程中。',
    'bpmDesigner.node.start': '开始',
    'bpmDesigner.node.end': '结束',
    'bpmDesigner.node.userTask': '用户任务',
    'bpmDesigner.node.roleTask': '角色任务',
    'bpmDesigner.node.supervisorTask': '上级链',
    'bpmDesigner.node.delegateTask': '委托',
    'bpmDesigner.node.exclusiveGateway': '排他网关 (XOR)',
    'bpmDesigner.node.parallelGateway': '并行网关 (AND)',
    'bpmDesigner.node.inclusiveGateway': '包含网关 (OR)',
    'bpmDesigner.node.timerEvent': '定时器',
    'bpmDesigner.node.escalationEvent': '升级',
    'bpmDesigner.node.reworkLoop': '返工循环',

    // ── BPM Designer – canvas ───────────────────────────────────────────────────
    'bpmDesigner.canvas.empty': '开始构建您的流程',
    'bpmDesigner.canvas.emptyHint': '从左侧面板拖拽节点到画布',
    'bpmDesigner.canvas.connecting': '点击目标节点完成连接，ESC 取消',

    // ── BPM Designer – properties panel ─────────────────────────────────────────
    'bpmDesigner.properties.flowTitle': '流程属性',
    'bpmDesigner.properties.flowKey': '流程标识',
    'bpmDesigner.properties.name': '名称',
    'bpmDesigner.properties.namePlaceholder': '流程显示名称',
    'bpmDesigner.properties.description': '描述',
    'bpmDesigner.properties.descriptionPlaceholder': '可选描述',
    'bpmDesigner.properties.hint': '选择节点或连线以编辑其属性。',
    'bpmDesigner.properties.nodeTitle': '节点属性',
    'bpmDesigner.properties.nodeId': '节点 ID',
    'bpmDesigner.properties.nodeType': '类型',
    'bpmDesigner.properties.nodeLabel': '标签',
    'bpmDesigner.properties.assigneeUserId': '指派用户',
    'bpmDesigner.properties.assigneeRole': '指派角色',
    'bpmDesigner.properties.selectAssignees': '选择指派人...',
    'bpmDesigner.properties.selectRole': '选择角色...',
    'bpmDesigner.properties.module': '模块',
    'bpmDesigner.properties.selectModule': '选择模块...',
    'bpmDesigner.properties.moduleHint': '此流程定义所属的模块',
    'bpmDesigner.properties.alreadyInUse': '(已被使用)',
    'bpmDesigner.properties.maxDepth': '最大链深度',
    'bpmDesigner.properties.joinBehavior': '汇合行为',
    'bpmDesigner.properties.waitAll': '等待全部',
    'bpmDesigner.properties.waitOne': '等待一个',
    'bpmDesigner.properties.waitN': '等待 N 个',
    'bpmDesigner.properties.timerType': '定时器类型',
    'bpmDesigner.properties.duration': '持续时间',
    'bpmDesigner.properties.date': '日期',
    'bpmDesigner.properties.durationMs': '持续时间 (毫秒)',
    'bpmDesigner.properties.resultStatus': '结果状态',
    'bpmDesigner.properties.approved': '已通过',
    'bpmDesigner.properties.rejected': '已拒绝',
    'bpmDesigner.properties.cancelled': '已取消',
    'bpmDesigner.properties.edgeTitle': '连线属性',
    'bpmDesigner.properties.edgeId': '连线 ID',
    'bpmDesigner.properties.edgeType': '类型',
    'bpmDesigner.properties.edgeLabel': '标签',
    'bpmDesigner.properties.sequence': '顺序',
    'bpmDesigner.properties.conditional': '条件',
    'bpmDesigner.properties.default': '默认',

    // ── BPM Designer – validation panel ─────────────────────────────────────────
    'bpmDesigner.validation.noData': '暂无验证数据',
    'bpmDesigner.validation.noDataHint': '添加节点以查看验证结果',
    'bpmDesigner.validation.valid': '流程定义有效',
    'bpmDesigner.validation.invalid': '流程定义存在错误',
    'bpmDesigner.validation.errors': '错误',
    'bpmDesigner.validation.warnings': '警告',
    'bpmDesigner.validation.allClear': '所有检查通过',

    // ── BPM Designer – simulation panel ─────────────────────────────────────────
    'bpmDesigner.simulation.noData': '尚未运行模拟',
    'bpmDesigner.simulation.noDataHint': '点击"模拟"按钮预览执行路径',
    'bpmDesigner.simulation.run': '运行模拟',
    'bpmDesigner.simulation.success': '模拟已到达结束节点',
    'bpmDesigner.simulation.failed': '模拟未到达结束节点',
    'bpmDesigner.simulation.nodes': '节点',
    'bpmDesigner.simulation.edges': '连线',
    'bpmDesigner.simulation.steps': '步骤',
    'bpmDesigner.simulation.path': '执行路径',
    'bpmDesigner.simulation.runAgain': '再次运行',

    // ── BPM Designer – version history drawer ───────────────────────────────────
    'bpmDesigner.versions.title': '版本历史',
    'bpmDesigner.versions.loadConfirm': '加载此版本？未保存的更改将被替换。',
    'bpmDesigner.versions.empty': '暂无已发布版本',
    'bpmDesigner.versions.emptyHint': '保存并发布流程以创建版本',
    'bpmDesigner.versions.active': '当前',
    'bpmDesigner.versions.publishedBy': '发布人',
    'bpmDesigner.versions.created': '已创建',
    'bpmDesigner.versions.load': '加载',
  },
};
