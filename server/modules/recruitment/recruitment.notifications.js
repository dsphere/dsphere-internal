import prisma from '../../utils/prisma.js';
import { sendEmail } from '../../emailService.js';
import { getInterviewAssignmentTemplate } from '../../templates/email.js';
import { notifyInterviewAssignment as createSystemNotification } from '../notifications/notification.service.js';

export const notifyInterviewAssignment = async (interview, interviewerIds) => {
  if (!interviewerIds || interviewerIds.length === 0) return;

  try {
    // Fetch interviewer details including preferred language
    const interviewers = await prisma.users.findMany({
      where: { id: { in: interviewerIds } },
      select: { id: true, name: true, email: true, preferred_language: true }
    });

    if (interviewers.length === 0) return;

    console.log(`Sending interview assignment notifications to ${interviewers.length} interviewer(s)`);

    // Send email and system notification to each interviewer
    for (const interviewer of interviewers) {
      if (!interviewer.email) continue;

      const userLanguage = interviewer.preferred_language || 'zh';
      const isZh = userLanguage === 'zh';

      // Send email
      const html = getInterviewAssignmentTemplate(interview, interviewer);
      const subject = isZh
        ? `[DSphere] 面试任务分配 - ${interview.candidateName}`
        : `[DSphere] Interview Assignment - ${interview.candidateName}`;

      await sendEmail(interviewer.email, subject, html);
      console.log(`Sent interview assignment email to: ${interviewer.email}`);

      // Create system notification
      await createSystemNotification(
        interviewer.id,
        interview.id,
        interview.candidateName,
        interview.interviewDate,
        interview.interviewTime,
        interview.type,
        userLanguage
      );
      console.log(`Created system notification for user: ${interviewer.id}`);
    }
  } catch (error) {
    console.error('Error sending interview assignment notifications:', error);
    throw error;
  }
};
