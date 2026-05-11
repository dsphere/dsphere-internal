const LANG_KEY = 'dsphere.extension.lang';
const FALLBACK = 'en';

const messages = {
    en: {
        // Header / modes
        'mode.general': 'General',
        'mode.internal': 'Internal',
        'mode.agent': 'Browser Agent',
        'mode.switch': 'Switch mode',
        'cli.online': 'Online',
        'cli.offline': 'Offline',
        'cli.running': 'Running',
        'cli.checking': 'Checking...',

        // More menu
        'menu.more': 'More options',
        'menu.signin': 'Sign In',
        'menu.permissions': 'Permissions',
        'menu.settings': 'Settings',
        'menu.cliGuide': 'CLI Guide',
        'menu.aiModels': 'AI Models',
        'menu.signout': 'Sign Out',
        'menu.language': 'Language',
        'profile.notSignedIn': 'Not Signed In',

        // Permission banner
        'perm.title': 'Permissions Required',
        'perm.desc': 'Allow DSphere to drive tabs and inject scripts on pages you automate.',
        'perm.grant': 'Grant',
        'perm.alreadyGranted': 'Browser permissions are already granted.',
        'perm.granted': 'Browser permissions granted successfully.',

        // Sign-in
        'signin.welcome': 'Welcome Back',
        'signin.oauth': 'Sign In with OAuth',
        'signin.or': 'or',
        'signin.emailPlaceholder': 'Enter email or username',
        'signin.continue': 'Continue',
        'signin.checkEmail': 'Check Your Email',
        'signin.codeSent': "We've sent you a passcode.",
        'signin.checkInbox': 'Please check your inbox at',
        'signin.verify': 'Verify & Sign In',
        'signin.back': 'Back to sign in',
        'signin.settingsHint': 'You can also configure your server in',
        'signin.settingsLink': 'Settings',
        'signin.sendingCode': 'Sending verification code...',
        'signin.codeSentOk': 'Code sent! Check your email.',
        'signin.sendCodeFail': 'Failed to send code. Check the email address.',
        'signin.enterEmail': 'Please enter your email address.',
        'signin.enterCode': 'Please enter the full code.',
        'signin.verifying': 'Verifying...',
        'signin.invalidCode': 'Invalid code. Please try again.',
        'signin.oauthFail': 'OAuth sign-in failed',
        'signin.tenantSelect.title': 'Select Tenant',
        'signin.tenantSelect.desc': 'Choose a tenant to continue OAuth sign-in.',
        'signin.tenantSelect.continue': 'Continue with Tenant',
        'signin.tenantSelect.cancel': 'Cancel',
        'signin.tenantSelect.required': 'Tenant selection is required to continue sign-in.',

        // Welcome
        'welcome.hello': 'Hello, {name}!',
        'welcome.helloDefault': 'Hello!',
        'welcome.subtitle': 'What would you like to automate?',

        // Agent welcome
        'agent.title': 'Browser Agent',
        'agent.desc': 'The agent can control your browser to perform tasks. Describe what you need and the CLI runner will execute it.',
        'agent.offlineTitle': 'CLI Runner Offline',
        'agent.offlineDesc': 'Browser Agent requires the DSphere CLI runner to be running on your machine.',
        'agent.step1': 'Install: <code>npm install -g dsphere-cli</code>',
        'agent.step2': 'Sign in: <code>dsphere login</code>',
        'agent.step3': 'Start: <code>dsphere start</code>',
        'agent.checkAgain': 'Check Again',
        'agent.checking': 'Checking...',

        // Internal welcome
        'internal.title': 'Internal Assistant',
        'internal.desc': 'Connected to DSphere AI with full application knowledge. Ask about tickets, projects, customers, and more.',

        // Input bar
        'input.placeholder.assistant': 'Ask the AI assistant anything...',
        'input.placeholder.internal': 'Ask about tickets, projects, customers...',
        'input.placeholder.automate': 'Enter CLI command (e.g. navigate "http://..." --target "...")',
        'input.placeholder.record': 'Describe the workflow to record...',
        'input.placeholder.crawl': 'Enter URL or describe what to crawl...',
        'input.placeholder.agent': 'Describe what you want the browser agent to do...',
        'input.modeLabel.agent': 'Browser Agent',
        'input.modeLabel.internal': 'Internal Assistant',
        'input.chip.automation': 'Automation',
        'input.chip.record': 'Record',
        'input.chip.crawl': 'Crawl',

        // Chat
        'chat.noResponse': 'No response from the assistant.',
        'chat.error': 'Error',
        'chat.sendFail': 'Failed to send message',
        'chat.responseFail': 'Failed to get response',
        'chat.noTrackingId': 'Message submitted but no tracking ID returned.',
        'task.stop': 'Stop',
        'task.targetPrefix': 'Stopping target: {target}',
        'task.target.automation': 'Automation',
        'task.target.record': 'Record',
        'task.target.crawl': 'Crawl',
        'task.stopRequested': 'Stop requested for the running task.',
        'task.stopFailed': 'Failed to request task stop.',

        // Recording panel
        'record.title': 'Record Workflow',
        'record.placeholder': 'Describe the task (e.g. Export customer list from Reports)',
        'record.start': 'Start',
        'record.stop': 'Stop',

        // Crawl panel
        'crawl.title': 'Crawl HTML',
        'crawl.upload': 'Upload CSV',
        'crawl.clear': 'Clear',
        'crawl.start': 'Start',
        'crawl.stop': 'Stop',

        // Settings
        'settings.back': 'Back',
        'settings.title': 'Connect to DSphere',
        'settings.serverUrl': 'Server URL',
        'settings.save': 'Save',
        'settings.workspace': 'Workspace',
        'settings.workspaceDesc': 'CLI runner-workspace path (auto-synced from Technical Center > DSphere CLI Configuration).',
        'settings.saveWorkspace': 'Save Workspace',
        'settings.syncServer': 'Sync from Server',

        // CLI Guide
        'cliGuide.title': 'DSphere CLI',
        'cliGuide.subtitle': 'Install and manage the DSphere desktop agent',
        'cliGuide.install': 'Install',
        'cliGuide.windows': 'Windows',
        'cliGuide.macLinux': 'macOS / Linux',
        'cliGuide.npm': 'npm',
        'cliGuide.installNote': 'Installs Node.js if needed, then installs dsphere-cli and runs setup.',
        'cliGuide.npmNote': 'Requires Node.js 20+ already installed.',
        'cliGuide.npmStep1': 'Install globally',
        'cliGuide.npmStep2': 'Set up dependencies',
        'cliGuide.npmStep3': 'Verify installation',
        'cliGuide.commands': 'Common Commands',
        'cliGuide.cmdSignin': 'Sign in to your account',
        'cliGuide.cmdStart': 'Start the desktop runner',
        'cliGuide.cmdStatus': 'Check runner status',
        'cliGuide.cmdStop': 'Stop the runner daemon',
        'cliGuide.cmdHelp': 'Show all commands',
        'cliGuide.prereq': 'Prerequisites',
        'cliGuide.prereqNode': '<strong>Node.js 20+</strong> (22 recommended)',
        'cliGuide.prereqPython': '<strong>Python 3</strong> (optional) — needed for computer-use agent features',

        // AI Config
        'aiConfig.title': 'AI Model Configuration',
        'aiConfig.subtitle': 'View active models and module assignments',
        'aiConfig.tabModels': 'Active Models',
        'aiConfig.tabAssignments': 'Model Assignment',
        'aiConfig.loading': 'Loading...',
    },

    'zh-CN': {
        // Header / modes
        'mode.general': '通用',
        'mode.internal': '内部',
        'mode.agent': '浏览器代理',
        'mode.switch': '切换模式',
        'cli.online': '在线',
        'cli.offline': '离线',
        'cli.running': '运行中',
        'cli.checking': '检查中...',

        // More menu
        'menu.more': '更多选项',
        'menu.signin': '登录',
        'menu.permissions': '权限',
        'menu.settings': '设置',
        'menu.cliGuide': 'CLI 指南',
        'menu.aiModels': 'AI 模型',
        'menu.signout': '退出登录',
        'menu.language': '语言',
        'profile.notSignedIn': '未登录',

        // Permission banner
        'perm.title': '需要权限',
        'perm.desc': '允许 DSphere 控制标签页并在自动化页面中注入脚本。',
        'perm.grant': '授权',
        'perm.alreadyGranted': '浏览器权限已授予。',
        'perm.granted': '浏览器权限授予成功。',

        // Sign-in
        'signin.welcome': '欢迎回来',
        'signin.oauth': 'OAuth 登录',
        'signin.or': '或',
        'signin.emailPlaceholder': '输入邮箱或用户名',
        'signin.continue': '继续',
        'signin.checkEmail': '查看邮箱',
        'signin.codeSent': '我们已向您发送了验证码。',
        'signin.checkInbox': '请查看您的收件箱',
        'signin.verify': '验证并登录',
        'signin.back': '返回登录',
        'signin.settingsHint': '您也可以在以下位置配置服务器',
        'signin.settingsLink': '设置',
        'signin.sendingCode': '正在发送验证码...',
        'signin.codeSentOk': '验证码已发送！请查看邮箱。',
        'signin.sendCodeFail': '发送验证码失败，请检查邮箱地址。',
        'signin.enterEmail': '请输入邮箱地址。',
        'signin.enterCode': '请输入完整的验证码。',
        'signin.verifying': '验证中...',
        'signin.invalidCode': '验证码无效，请重试。',
        'signin.oauthFail': 'OAuth 登录失败',
        'signin.tenantSelect.title': '选择租户',
        'signin.tenantSelect.desc': '请选择一个租户以继续 OAuth 登录。',
        'signin.tenantSelect.continue': '使用该租户继续',
        'signin.tenantSelect.cancel': '取消',
        'signin.tenantSelect.required': '需要先选择租户才能继续登录。',

        // Welcome
        'welcome.hello': '你好，{name}！',
        'welcome.helloDefault': '你好！',
        'welcome.subtitle': '你想自动化什么？',

        // Agent welcome
        'agent.title': '浏览器代理',
        'agent.desc': '代理可以控制您的浏览器执行任务。描述您的需求，CLI 运行器将执行它。',
        'agent.offlineTitle': 'CLI 运行器离线',
        'agent.offlineDesc': '浏览器代理需要 DSphere CLI 运行器在您的机器上运行。',
        'agent.step1': '安装：<code>npm install -g dsphere-cli</code>',
        'agent.step2': '登录：<code>dsphere login</code>',
        'agent.step3': '启动：<code>dsphere start</code>',
        'agent.checkAgain': '重新检查',
        'agent.checking': '检查中...',

        // Internal welcome
        'internal.title': '内部助手',
        'internal.desc': '已连接 DSphere AI，具备完整的应用知识。可询问工单、项目、客户等相关问题。',

        // Input bar
        'input.placeholder.assistant': '向 AI 助手提问...',
        'input.placeholder.internal': '询问工单、项目、客户相关问题...',
        'input.placeholder.automate': '输入 CLI 命令（如 navigate "http://..." --target "..."）',
        'input.placeholder.record': '描述要录制的工作流...',
        'input.placeholder.crawl': '输入 URL 或描述要抓取的内容...',
        'input.placeholder.agent': '描述您希望浏览器代理执行的操作...',
        'input.modeLabel.agent': '浏览器代理',
        'input.modeLabel.internal': '内部助手',
        'input.chip.automation': '自动化',
        'input.chip.record': '录制',
        'input.chip.crawl': '抓取',

        // Chat
        'chat.noResponse': '助手没有响应。',
        'chat.error': '错误',
        'chat.sendFail': '发送消息失败',
        'chat.responseFail': '获取响应失败',
        'chat.noTrackingId': '消息已提交但未返回跟踪 ID。',
        'task.stop': '停止',
        'task.targetPrefix': '当前停止目标：{target}',
        'task.target.automation': '自动化',
        'task.target.record': '录制',
        'task.target.crawl': '抓取',
        'task.stopRequested': '已请求停止当前任务。',
        'task.stopFailed': '请求停止任务失败。',

        // Recording panel
        'record.title': '录制工作流',
        'record.placeholder': '描述任务（如：从报表导出客户列表）',
        'record.start': '开始',
        'record.stop': '停止',

        // Crawl panel
        'crawl.title': '抓取 HTML',
        'crawl.upload': '上传 CSV',
        'crawl.clear': '清除',
        'crawl.start': '开始',
        'crawl.stop': '停止',

        // Settings
        'settings.back': '返回',
        'settings.title': '连接到 DSphere',
        'settings.serverUrl': '服务器地址',
        'settings.save': '保存',
        'settings.workspace': '工作区',
        'settings.workspaceDesc': 'CLI 运行器工作区路径（从技术中心 > DSphere CLI 配置自动同步）。',
        'settings.saveWorkspace': '保存工作区',
        'settings.syncServer': '从服务器同步',

        // CLI Guide
        'cliGuide.title': 'DSphere CLI',
        'cliGuide.subtitle': '安装和管理 DSphere 桌面代理',
        'cliGuide.install': '安装',
        'cliGuide.windows': 'Windows',
        'cliGuide.macLinux': 'macOS / Linux',
        'cliGuide.npm': 'npm',
        'cliGuide.installNote': '如有需要会自动安装 Node.js，然后安装 dsphere-cli 并运行设置。',
        'cliGuide.npmNote': '需要已安装 Node.js 20+。',
        'cliGuide.npmStep1': '全局安装',
        'cliGuide.npmStep2': '设置依赖',
        'cliGuide.npmStep3': '验证安装',
        'cliGuide.commands': '常用命令',
        'cliGuide.cmdSignin': '登录账户',
        'cliGuide.cmdStart': '启动桌面运行器',
        'cliGuide.cmdStatus': '检查运行器状态',
        'cliGuide.cmdStop': '停止运行器守护进程',
        'cliGuide.cmdHelp': '显示所有命令',
        'cliGuide.prereq': '前置要求',
        'cliGuide.prereqNode': '<strong>Node.js 20+</strong>（推荐 22）',
        'cliGuide.prereqPython': '<strong>Python 3</strong>（可选）— 计算机控制代理功能需要',

        // AI Config
        'aiConfig.title': 'AI 模型配置',
        'aiConfig.subtitle': '查看活跃模型和模块分配',
        'aiConfig.tabModels': '活跃模型',
        'aiConfig.tabAssignments': '模型分配',
        'aiConfig.loading': '加载中...',
    }
};

let currentLang = FALLBACK;

export const t = (key, params) => {
    const str = messages[currentLang]?.[key] ?? messages[FALLBACK]?.[key] ?? key;
    if (!params) return str;
    return str.replace(/\{(\w+)\}/g, (_, k) => (params[k] !== undefined ? params[k] : `{${k}}`));
};

export const getLang = () => currentLang;

export const setLang = async (lang) => {
    if (!messages[lang]) lang = FALLBACK;
    currentLang = lang;
    try {
        await chrome.storage.local.set({ [LANG_KEY]: lang });
    } catch { /* storage write failed, continue with in-memory */ }
    applyLang();
};

export const loadLang = async () => {
    try {
        const data = await chrome.storage.local.get(LANG_KEY);
        const saved = data?.[LANG_KEY];
        if (saved && messages[saved]) currentLang = saved;
    } catch { /* use fallback */ }
    applyLang();
};

export const applyLang = () => {
    document.querySelectorAll('[data-i18n]').forEach(el => {
        const key = el.getAttribute('data-i18n');
        const val = t(key);
        if (el.hasAttribute('data-i18n-html')) {
            el.innerHTML = val;
        } else {
            el.textContent = val;
        }
    });
    document.querySelectorAll('[data-i18n-placeholder]').forEach(el => {
        el.placeholder = t(el.getAttribute('data-i18n-placeholder'));
    });
    document.querySelectorAll('[data-i18n-title]').forEach(el => {
        el.title = t(el.getAttribute('data-i18n-title'));
    });
    document.querySelectorAll('[data-i18n-aria]').forEach(el => {
        el.setAttribute('aria-label', t(el.getAttribute('data-i18n-aria')));
    });
    document.documentElement.lang = currentLang === 'zh-CN' ? 'zh-CN' : 'en';
};

export const SUPPORTED_LANGS = [
    { code: 'en', label: 'English' },
    { code: 'zh-CN', label: '简体中文' }
];
