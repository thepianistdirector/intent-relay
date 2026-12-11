# Review a supplier request

A buyer approved ten units for North Supply. The agent returns with eleven. Which part of the request still has permission to run?

## Try the decision locally

After [setup](../README.md#try-the-approval-check), run this from the repository root.

```bash
npm test -- tests/contracts.test.ts -t "validates a bound approval"
```

Open [the fixture](../tests/contracts.test.ts) and find `changedQuantity`. Change only its 11 to 10 in your working copy. Run the same command again. The assertion expecting rejection now fails because the request matches the approval. Put 11 back and rerun. The test should pass. This exercise changes a test input only.

The [approval code](../src/contracts/validation.ts) checks required fields, permissions and time. A SHA-256 digest covers the proposed action and selected contract fields. Object key order is immaterial. Keep the original approval in trusted storage. Rechecking a supplied version string alone cannot tell you whether the warehouse changed.

## Read the proposed run

The following is a design example for the runner. Start with 50 units. Read WH-AR-1, reserve 10 of SKU-42 using key H42 and ask the draft service for D42 against the confirmed hold. The intended balance is 40. The supplier receives nothing. Reject a request for `supplier:notify:send` because it exceeds this scope.

| Observation | Evidence to record | Decision |
| --- | --- | --- |
| v8 replaces v7 before the hold | Expected v7, observed v8, zero writes | Refresh the preview and ask again. |
| Hold request never left | Transport confirms no submission | Recheck approval and stock before sending. |
| Hold reply lost after send | H42 is ambiguous until lookup | If found, record that receipt and reuse the hold. If unknown, pause. |
| Duplicate delivery | Same provider key, payload and receipt | Expect one active hold and 40 available. A local ID alone proves nothing. |
| Draft refused | Confirmed hold, definitive draft rejection | Release H42 once and verify 50 available. Record any failed release. |
| Draft reply lost | D42 could already exist | Resolve D42 before releasing stock. Escalate if evidence is missing. |
| Buyer cancels a confirmed draft | D42 exists and references H42 | Void D42, keep its history, then release H42. |
| Separate approved email already sent | Delivery evidence and recipient | Leave it recorded as sent. Ask a person to decide on a correction. |

A useful audit entry names the reviewer, approval digest, action, destination, permission, state, provider evidence and next step. Keep unanswered calls visible. [Follow the demo milestones](../ROADMAP.md) to see which checks still need implementation.
