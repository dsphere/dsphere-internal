import { sendEmail } from '../../emailService.js';
import { HR_ROLE_NAMES, dedupeByEmail, getHrmLink, parseRoleIds, prisma } from './hrm.notifications.shared.js';

const buildEmployeeCongratsEmail = (employeeName) => {
    const safeName = employeeName || 'there';
    const hrmLink = getHrmLink();
    return `
      <div style="font-family: Arial, sans-serif; line-height: 1.6;">
        <h2>Welcome to DSphere, ${safeName}!</h2>
        <p>Congratulations on your onboarding. Your employee profile has been created successfully.</p>
        <p>欢迎加入 DSphere！您的员工档案已创建成功。</p>
        <p><a href="${hrmLink}">Open HR Module / 打开 HR 模块</a></p>
      </div>
    `;
};

const buildStakeholderNoticeEmail = (payload) => {
    const employeeName = payload.userName || '-';
    const employeeEmail = payload.userEmail || '-';
    const employeeNo = payload.employeeNo || '-';
    const joinDate = payload.joinDate || '-';
    const managerName = payload.lineManagerName || '-';
    const hrmLink = getHrmLink();
    return `
      <div style="font-family: Arial, sans-serif; line-height: 1.6;">
        <h3>New Employee Onboarding Created</h3>
        <p>A new employee has been created in HRM.</p>
        <ul>
          <li><strong>Name:</strong> ${employeeName}</li>
          <li><strong>Email:</strong> ${employeeEmail}</li>
          <li><strong>Employee No:</strong> ${employeeNo}</li>
          <li><strong>Join Date:</strong> ${joinDate}</li>
          <li><strong>Direct Manager:</strong> ${managerName}</li>
        </ul>
        <p>新员工入职档案已创建，请关注后续入职流程。</p>
        <p><a href="${hrmLink}">Open HR Module / 打开 HR 模块</a></p>
      </div>
    `;
};

export const notifyOnEmployeeOnboardingCreated = async (payload) => {
    try {
        const employeeUserId = Number(payload?.userId || 0);
        if (!employeeUserId) return;

        const employee = await prisma.users.findUnique({
            where: { id: employeeUserId },
            select: { id: true, name: true, email: true }
        });
        if (!employee?.email) return;

        await sendEmail(
            employee.email,
            '[DSphere] Welcome Onboard / 入职欢迎',
            buildEmployeeCongratsEmail(employee.name)
        );

        const [allUsers, roles] = await Promise.all([
            prisma.users.findMany({
                select: { id: true, name: true, email: true, role_ids: true }
            }),
            prisma.roles.findMany({
                where: { name: { in: Array.from(HR_ROLE_NAMES) } },
                select: { id: true, name: true }
            })
        ]);
        const hrRoleIds = new Set(roles.map((role) => Number(role.id)).filter((id) => Number.isFinite(id)));
        const directManagerId = Number(payload?.lineManagerUserId || 0);

        const recipients = allUsers.filter((user) => {
            if (!user?.email) return false;
            if (Number(user.id) === employeeUserId) return false;
            if (directManagerId > 0 && Number(user.id) === directManagerId) return true;
            const userRoleIds = parseRoleIds(user.role_ids);
            return userRoleIds.some((roleId) => hrRoleIds.has(roleId));
        });

        const uniqueRecipients = dedupeByEmail(recipients);
        if (uniqueRecipients.length === 0) return;

        const html = buildStakeholderNoticeEmail({
            ...payload,
            userName: payload?.userName || employee.name,
            userEmail: payload?.userEmail || employee.email
        });
        for (const recipient of uniqueRecipients) {
            await sendEmail(
                recipient.email,
                `[DSphere] New Employee Onboarding - ${payload?.userName || employee.name || 'Employee'}`,
                html
            );
        }
    } catch (error) {
        console.error('Failed to send HRM onboarding notifications:', error);
    }
};
