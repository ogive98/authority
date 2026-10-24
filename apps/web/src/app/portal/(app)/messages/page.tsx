"use client";

import { PortalConversation } from "@/components/portal/portal-conversation";
import { PORTAL_API } from "@/lib/customer-portal";

export default function PortalMessagesPage() {
  return (
    <PortalConversation
      kicker="Customer Portal"
      title="Messages"
      description="Échangez avec votre interlocuteur AUTHORITY"
      ownKind="CUSTOMER"
      getUrl={PORTAL_API.messaging}
      sendUrl={PORTAL_API.messagingMessages}
      uploadUrl={PORTAL_API.messagingAttachments}
      attachmentUrlBase={PORTAL_API.messagingMessages}
      readUrl={PORTAL_API.messagingRead}
    />
  );
}
