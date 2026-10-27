# Production secrets and rotation

Production values are provisioned in the approved secret manager and exposed to the deployment workflow as GitHub Actions repository or environment secrets. Do not place values in source, Compose files, workflow literals, logs, or documentation. The workflow fails with the missing variable names only.

## Required names

Configure the deployment secrets `DATABASE_URL`, `SUPERADMIN_DATABASE_URL`, `POSTGRES_PASSWORD`, `SUPERADMIN_POSTGRES_PASSWORD`, `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY`, `JWT_SECRET`, `INTERNAL_SERVICE_SECRET`, `ENCRYPTION_KEY`, `EC2_HOST`, `EC2_USERNAME`, `EC2_SSH_KEY`, `EMAIL_HOST`, `EMAIL_USER`, `EMAIL_PASS`, `EMAIL_FROM`, `RAZORPAY_KEY_ID`, `RAZORPAY_KEY_SECRET`, and `RAZORPAY_WEBHOOK_SECRET`. Configure carrier and notification credentials when those integrations are enabled: `DHL_API_KEY`, `DHL_API_SECRET`, `FEDEX_API_KEY`, `SKYNET_EMAIL`, `SKYNET_PASSWORD`, `ARAMEX_USERNAME`, `ARAMEX_PASSWORD`, `ARAMEX_ACCOUNT_NUMBER`, `ARAMEX_ACCOUNT_PIN`, `UPS_CLIENT_ID`, `UPS_CLIENT_SECRET`, `SHIPROCKET_EMAIL`, `SHIPROCKET_PASSWORD`, `ATLANTIC_USERNAME`, `ATLANTIC_PASSWORD`, `ATLANTIC_CUSTOMER_CODE`, `ATLANTIC_API_BASE_URL`, `CARRIER_WEBHOOK_SECRETS`, `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_WHATSAPP_FROM`, `TWOFACTOR_API_KEY`, `MSG91_API_KEY`, and `MSG91_TEMPLATE_BOOKING`. The public Maps key is `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY`; restrict it by API and allowed referrers in its provider console.

Compose requires the two database passwords and both database URLs in the deployment environment. Keep passwords aligned with their respective database URLs. The Maps build key is also required by the production frontend build and must be restricted at the provider. These and all other production secrets must be injected by the deployment environment.

## Safe rotation procedure

1. Identify the issuing provider and every dependent service. Create a replacement credential while the old one remains valid, where the provider supports overlap.
2. Store the replacement in the approved secret manager and update the matching GitHub Actions secret. Never paste it into a command, ticket, or log.
3. Deploy and verify each dependent integration with a non-sensitive health check or provider authentication check. Rotate shared JWT and internal-service secrets across both backends in the same deployment window; expect existing sessions signed with the old JWT key to require reauthentication. For `ENCRYPTION_KEY`, follow the application data re-encryption/migration plan before changing it because stored integration credentials may otherwise become unreadable.
4. Revoke the old credential at its issuer only after all dependents use the replacement. Verify rejection using the provider's credential validation facility or a controlled authentication attempt that does not print credentials. Record completion and affected services without recording values.
5. If a value was committed, assume it is compromised and rotate it even after removing it from the current tree. Do not rewrite shared Git history without explicit coordination by repository owners. The CI history scan will report historical findings (redacted); address them by rotation and coordinated history cleanup only if owners approve.

Local dummy fixtures live in `.env.example` files and are explicitly marked local-only. Never use those files as production configuration.
