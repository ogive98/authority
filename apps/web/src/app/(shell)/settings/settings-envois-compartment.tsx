"use client";

import { AInput } from "@/components/a";
import { PrefsToggleRow } from "@/components/settings/prefs-toggle-row";

type SalubriteProps = {
  outlookFrom: string;
  setOutlookFrom: (value: string) => void;
  waPrefix: string;
  setWaPrefix: (value: string) => void;
};

/** Envois — expéditeurs Salubrité (Outlook / WhatsApp). */
export function SettingsEnvoisSalubritePanel({
  outlookFrom,
  setOutlookFrom,
  waPrefix,
  setWaPrefix,
}: SalubriteProps) {
  return (
    <div className="space-y-4 a-underlay rounded-md p-4">
      <h2 className="text-[length:var(--a-text-sm)] font-medium text-a-accent">
        Salubrité
      </h2>
      <div className="space-y-1">
        <label
          htmlFor="salubrita-outlook-from"
          className="text-[length:var(--a-text-sm)] text-a-fg-muted"
        >
          Outlook — expéditeur (from)
        </label>
        <AInput
          id="salubrita-outlook-from"
          type="email"
          value={outlookFrom}
          onChange={(e) => setOutlookFrom(e.target.value)}
          placeholder="ex. qualite@entreprise.tn"
        />
      </div>
      <div className="space-y-1">
        <label
          htmlFor="salubrita-wa-prefix"
          className="text-[length:var(--a-text-sm)] text-a-fg-muted"
        >
          WhatsApp — préfixe pays
        </label>
        <AInput
          id="salubrita-wa-prefix"
          value={waPrefix}
          onChange={(e) => setWaPrefix(e.target.value)}
          placeholder="ex. 216"
          className="a-mono"
        />
      </div>
    </div>
  );
}

type InvitationsProps = {
  inviteTtl: string;
  setInviteTtl: (value: string) => void;
  inviteMinPwd: string;
  setInviteMinPwd: (value: string) => void;
  inviteAutoSend: boolean;
  setInviteAutoSend: (value: boolean) => void;
  inviteSubject: string;
  setInviteSubject: (value: string) => void;
  inviteBodyText: string;
  setInviteBodyText: (value: string) => void;
  inviteBodyHtml: string;
  setInviteBodyHtml: (value: string) => void;
  inviteWebOrigin: string;
  setInviteWebOrigin: (value: string) => void;
};

/** Envois — paramètres d’invitation (TTL, MDP, e-mail, origine web). */
export function SettingsEnvoisInvitationsPanel({
  inviteTtl,
  setInviteTtl,
  inviteMinPwd,
  setInviteMinPwd,
  inviteAutoSend,
  setInviteAutoSend,
  inviteSubject,
  setInviteSubject,
  inviteBodyText,
  setInviteBodyText,
  inviteBodyHtml,
  setInviteBodyHtml,
  inviteWebOrigin,
  setInviteWebOrigin,
}: InvitationsProps) {
  return (
    <div className="space-y-4 a-underlay rounded-md p-4">
      <h2 className="text-[length:var(--a-text-sm)] font-medium text-a-accent">
        Invitations
      </h2>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1">
          <label
            htmlFor="invite-ttl"
            className="text-[length:var(--a-text-sm)] text-a-fg-muted"
          >
            Durée du lien (jours)
          </label>
          <AInput
            id="invite-ttl"
            type="number"
            min={1}
            value={inviteTtl}
            onChange={(e) => setInviteTtl(e.target.value)}
            className="a-mono"
          />
        </div>
        <div className="space-y-1">
          <label
            htmlFor="invite-min-pwd"
            className="text-[length:var(--a-text-sm)] text-a-fg-muted"
          >
            MDP min. (caractères)
          </label>
          <AInput
            id="invite-min-pwd"
            type="number"
            min={6}
            value={inviteMinPwd}
            onChange={(e) => setInviteMinPwd(e.target.value)}
            className="a-mono"
          />
        </div>
      </div>
      <PrefsToggleRow
        title="Envoi SMTP automatique"
        description="Si SMTP configuré — sinon Copier / Outlook."
        checked={inviteAutoSend}
        onCheckedChange={setInviteAutoSend}
      />
      <div className="space-y-1">
        <label
          htmlFor="invite-web-origin"
          className="text-[length:var(--a-text-sm)] text-a-fg-muted"
        >
          URL publique (liens invite)
        </label>
        <AInput
          id="invite-web-origin"
          value={inviteWebOrigin}
          onChange={(e) => setInviteWebOrigin(e.target.value)}
          placeholder="vide = AUTHORITY_WEB_ORIGIN / localhost:3000"
          className="a-mono"
        />
      </div>
      <div className="space-y-1">
        <label
          htmlFor="invite-subject"
          className="text-[length:var(--a-text-sm)] text-a-fg-muted"
        >
          Objet e-mail
        </label>
        <AInput
          id="invite-subject"
          value={inviteSubject}
          onChange={(e) => setInviteSubject(e.target.value)}
        />
      </div>
      <div className="space-y-1">
        <label
          htmlFor="invite-body-text"
          className="text-[length:var(--a-text-sm)] text-a-fg-muted"
        >
          Corps texte
        </label>
        <textarea
          id="invite-body-text"
          value={inviteBodyText}
          onChange={(e) => setInviteBodyText(e.target.value)}
          rows={6}
          className="w-full rounded-[10px] bg-a-surface-3 px-3 py-2 text-[length:var(--a-text-sm)] text-a-fg outline-none ring-a-accent focus:ring-2"
        />
      </div>
      <div className="space-y-1">
        <label
          htmlFor="invite-body-html"
          className="text-[length:var(--a-text-sm)] text-a-fg-muted"
        >
          Corps HTML
        </label>
        <textarea
          id="invite-body-html"
          value={inviteBodyHtml}
          onChange={(e) => setInviteBodyHtml(e.target.value)}
          rows={5}
          className="a-mono w-full rounded-[10px] bg-a-surface-3 px-3 py-2 text-[12px] text-a-fg outline-none ring-a-accent focus:ring-2"
        />
      </div>
    </div>
  );
}

type SmtpProps = {
  smtpHost: string;
  setSmtpHost: (value: string) => void;
  smtpPort: string;
  setSmtpPort: (value: string) => void;
  smtpSecure: boolean;
  setSmtpSecure: (value: boolean) => void;
  smtpUser: string;
  setSmtpUser: (value: string) => void;
  smtpPass: string;
  setSmtpPass: (value: string) => void;
  smtpPassSet: boolean;
  smtpFrom: string;
  setSmtpFrom: (value: string) => void;
};

/** Envois — SMTP société (invitations). */
export function SettingsEnvoisSmtpPanel({
  smtpHost,
  setSmtpHost,
  smtpPort,
  setSmtpPort,
  smtpSecure,
  setSmtpSecure,
  smtpUser,
  setSmtpUser,
  smtpPass,
  setSmtpPass,
  smtpPassSet,
  smtpFrom,
  setSmtpFrom,
}: SmtpProps) {
  return (
    <div className="space-y-4 a-underlay rounded-md p-4">
      <h2 className="text-[length:var(--a-text-sm)] font-medium text-a-accent">
        SMTP société
      </h2>
      <p className="text-[length:var(--a-text-xs)] text-a-fg-subtle">
        Hôte vide → fallback variables d’environnement SMTP_* du
        serveur.
      </p>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1 sm:col-span-2">
          <label
            htmlFor="smtp-host"
            className="text-[length:var(--a-text-sm)] text-a-fg-muted"
          >
            Hôte
          </label>
          <AInput
            id="smtp-host"
            value={smtpHost}
            onChange={(e) => setSmtpHost(e.target.value)}
            placeholder="smtp.exemple.tn"
            className="a-mono"
          />
        </div>
        <div className="space-y-1">
          <label
            htmlFor="smtp-port"
            className="text-[length:var(--a-text-sm)] text-a-fg-muted"
          >
            Port
          </label>
          <AInput
            id="smtp-port"
            type="number"
            value={smtpPort}
            onChange={(e) => setSmtpPort(e.target.value)}
            className="a-mono"
          />
        </div>
        <PrefsToggleRow
          title="Secure (port 465)"
          description="Active TLS implicite SMTP (identity.smtp.secure)."
          checked={smtpSecure}
          onCheckedChange={setSmtpSecure}
        />
        <div className="space-y-1">
          <label
            htmlFor="smtp-user"
            className="text-[length:var(--a-text-sm)] text-a-fg-muted"
          >
            Utilisateur
          </label>
          <AInput
            id="smtp-user"
            value={smtpUser}
            onChange={(e) => setSmtpUser(e.target.value)}
            className="a-mono"
            autoComplete="off"
          />
        </div>
        <div className="space-y-1">
          <label
            htmlFor="smtp-pass"
            className="text-[length:var(--a-text-sm)] text-a-fg-muted"
          >
            Mot de passe
          </label>
          <AInput
            id="smtp-pass"
            type="password"
            value={smtpPass}
            onChange={(e) => setSmtpPass(e.target.value)}
            autoComplete="new-password"
            placeholder={
              smtpPassSet
                ? "•••• enregistré — laisser vide pour conserver"
                : "saisir le mot de passe SMTP"
            }
          />
        </div>
        <div className="space-y-1 sm:col-span-2">
          <label
            htmlFor="smtp-from"
            className="text-[length:var(--a-text-sm)] text-a-fg-muted"
          >
            From
          </label>
          <AInput
            id="smtp-from"
            value={smtpFrom}
            onChange={(e) => setSmtpFrom(e.target.value)}
            placeholder="AUTHORITY &lt;noreply@entreprise.tn&gt;"
          />
        </div>
      </div>
      <p className="text-[length:var(--a-text-xs)] text-a-fg-subtle">
        « Tester l’envoi » utilise la config enregistrée
        (Enregistrer d’abord) et envoie un message à votre compte
        admin.
      </p>
    </div>
  );
}
