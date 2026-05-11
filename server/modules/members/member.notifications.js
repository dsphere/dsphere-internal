import { sendEmail } from '../../emailService.js';
import { getWelcomeTemplate } from '../../templates/email.js';

export const notifyNewMember = async (member) => {
  if (!member || !member.email) return;

  const html = getWelcomeTemplate(member);
  const subject = `欢迎加入 DSphere，${member.name}！`;

  console.log(`Sending Welcome notification to: ${member.email}`);

  await sendEmail(member.email, subject, html);
};
