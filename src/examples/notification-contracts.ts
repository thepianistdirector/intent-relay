import type { OperationContract } from "../contracts/types.js";

/**
 * External webhook notification example (IR-Q01): posting to a Slack channel
 * webhook is an irreversible external effect — the message leaves our control
 * the moment the provider accepts it, so the contract refuses compensation
 * and demands a human operator for reconciliation.
 */
export const POST_SLACK_NOTIFICATION_CONTRACT: OperationContract = {
  id: "notification.post_slack",
  version: "1.0.0",
  service: "notifications",
  description: "Post an external Slack notification message to a channel through its webhook endpoint.",
  requiredPermissions: ["slack:notify:send"],
  requiredPreconditions: ["webhookEndpoint", "messageDigest"],
  reversibility: "irreversible",
  idempotency: "none",
  phases: {
    read: {
      supported: true,
      description: "Inspect the outbound notification log for a matching message by channel and timestamp.",
    },
    prepare: {
      supported: true,
      description:
        "Render the final channel, recipient mention list, and message body for explicit human approval.",
    },
    commit: {
      supported: true,
      description: "POST the rendered message to the external Slack webhook endpoint.",
    },
    reconcile: {
      supported: false,
      strategy: "manual_operator_check",
      description:
        "The external chat provider cannot guarantee delivery state on a connection drop; an operator must inspect the channel history for the message.",
    },
    compensate: {
      supported: false,
      description: "An externally delivered chat message cannot be unsent or rolled back.",
    },
  },
  recoveryGuidance:
    "Never label as rolled back. If sent in error or the outcome is uncertain, pause for human operator review and post an explicit follow-up correction message to the same channel if needed.",
};

export const NOTIFICATION_CONTRACTS: readonly OperationContract[] = [
  POST_SLACK_NOTIFICATION_CONTRACT,
];
