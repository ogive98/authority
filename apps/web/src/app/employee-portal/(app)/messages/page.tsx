"use client";

import { PortalConversation } from "@/components/portal/portal-conversation";
import { EMPLOYEE_PORTAL_API } from "@/lib/employee-portal";

export default function EmployeePortalMessagesPage() {
  return (
    <PortalConversation
      kicker="Portail employé"
      title="Messages"
      description="Échangez avec votre responsable"
      ownKind="EMPLOYEE"
      getUrl={EMPLOYEE_PORTAL_API.messaging}
      sendUrl={EMPLOYEE_PORTAL_API.messagingMessages}
      uploadUrl={EMPLOYEE_PORTAL_API.messagingAttachments}
      attachmentUrlBase={EMPLOYEE_PORTAL_API.messagingMessages}
      readUrl={EMPLOYEE_PORTAL_API.messagingRead}
    />
  );
}
