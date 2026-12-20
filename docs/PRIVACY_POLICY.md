# Privacy Policy (Template)

> This is a template for the Yanzhen CLI node. It must be reviewed by qualified counsel and adapted to the actual operating entity and jurisdiction before production use.

## 1. Information we collect

- **Device environment**: operating system type and version, architecture, persistence capability, CLI version.
- **Node registration**: node id, node type, public URL, authorization status, config hash, online status.
- **Aggregate runtime data**: total requests, requests per minute, error count, action results, resource usage summary.
- **Consent records**: agreement version, confirmation time, text hash, CLI version.

We do not intentionally collect visitor personal data: no visitor IP, user agent, account, browsing content, cookie or identity identifier. Nodes process aggregate request features and serve static responses.

## 2. How information is used

Information is used for node registration, authorization checks, status display, troubleshooting, evidence preparation and security auditing. It is not used for advertising, profiling, cross-site tracking or resale.

## 3. Storage and retention

Consent records, registration data and aggregate status are retained for a reasonable period after a node leaves, for security audit and dispute handling; the final period must be stated in the production text.

Local logs rotate daily by default and can be cleared by the operator. Tunnel credentials and node tokens are stored locally in encrypted or access-restricted form, not uploaded to the Worker and not written to logs.

## 4. Sharing and third parties

To expose the node publicly, you may use Cloudflare Tunnel, frp, ngrok or similar services. Those providers process connection information under their own policies.

We do not provide node personal data to third parties except as required by law, to protect rights, or with your explicit consent. For joint incident reporting, evidence is provided only after your explicit consent and after redaction and review.

## 5. Security

We use HTTPS, HMAC verification, allowlists, key rotation and least privilege. No system can guarantee absolute security. If a data breach occurs, we will notify as required by applicable law and platform rules.

## 6. Your rights

You may request access to, correction of, export of or deletion of your node information; you may withdraw consent and stop the node. Withdrawal does not affect processing already lawfully performed; deletion may make continued node service impossible.

## 7. Children

The node service is not directed to children below the age required by local law. Do not run a node if you lack the capacity to consent.

## 8. Changes

Material changes will be announced in the repository and, where risk terms change, will require re-confirmation in the CLI.
